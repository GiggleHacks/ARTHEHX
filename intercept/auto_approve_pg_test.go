package intercept

import (
	"context"
	"github.com/Autumn-27/artex/db"
	"sync/atomic"
	"testing"
	"time"
)

// newestRow returns the id of the most recently created pending row.
func newestRow(t *testing.T, d *db.DB) int64 {
	t.Helper()
	var id int64
	if err := d.QueryRow(`SELECT id FROM intercept_pending ORDER BY id DESC LIMIT 1`).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

// "Approve everything, from now on": a classic ask of a plain task is accepted at
// once, recorded as decided by auto with the auto approver, and no rule or
// exemption is created.
func TestAutoApproveAcceptsClassicAsk(t *testing.T) {
	d := targetTestDB(t)
	ic, _ := pgGate(t, d)
	turboScope(t, d, ic, 150*time.Millisecond, false)
	var on atomic.Bool
	on.Store(true)
	ic.SetAutoApprove(on.Load)
	t.Cleanup(func() { ic.SetAutoApprove(nil) })

	ch := handleAsk(context.Background(), ic, Decision{Action: "ask", Message: "auto ask"}, "Bash", bashInput("id"))
	if v := boolResult(t, ch, 4*time.Second); !v {
		t.Fatal("the ask was denied, want it auto-approved")
	}
	row := detailOf(t, d, newestRow(t, d))
	if row.Status != "allowed" || row.DecidedBy != "auto" || row.Audit.Approver != "auto-approve" ||
		row.Audit.EffectiveAction != "allow" {
		t.Fatalf("row = %+v audit=%+v; want allowed by auto", row.InterceptPending, row.Audit)
	}
}

// Turning the mode on while an ask already waits accepts it on the next poll.
func TestAutoApproveAppliesToWaitingAsk(t *testing.T) {
	d := targetTestDB(t)
	ic, _ := pgGate(t, d)
	turboScope(t, d, ic, 150*time.Millisecond, false)
	var on atomic.Bool
	ic.SetAutoApprove(on.Load)
	t.Cleanup(func() { ic.SetAutoApprove(nil) })

	ch := handleAsk(context.Background(), ic, Decision{Action: "ask", Message: "auto ask"}, "Bash", bashInput("id"))
	askStillWaiting(t, ch)
	on.Store(true)
	if v := boolResult(t, ch, 6*time.Second); !v {
		t.Fatal("the waiting ask was denied after the mode was switched on")
	}
	row := detailOf(t, d, newestRow(t, d))
	if row.Status != "allowed" || row.DecidedBy != "auto" {
		t.Fatalf("row = %+v, want allowed by auto", row.InterceptPending)
	}
}

// Off is off: the ask waits for an operator.
func TestAutoApproveOffWaits(t *testing.T) {
	d := targetTestDB(t)
	ic, _ := pgGate(t, d)
	turboScope(t, d, ic, 150*time.Millisecond, false)
	var on atomic.Bool
	ic.SetAutoApprove(on.Load)
	t.Cleanup(func() { ic.SetAutoApprove(nil) })

	ch := handleAsk(context.Background(), ic, Decision{Action: "ask", Message: "auto ask"}, "Bash", bashInput("id"))
	askStillWaiting(t, ch)
}

// A human-only ask is accepted too: the operator asked for every approval to be
// taken, and unlike Turbo this mode is not scope-bound.
func TestAutoApproveAcceptsHumanOnly(t *testing.T) {
	d := targetTestDB(t)
	ic, _ := pgGate(t, d)
	turboScope(t, d, ic, 150*time.Millisecond, false)
	var on atomic.Bool
	on.Store(true)
	ic.SetAutoApprove(on.Load)
	t.Cleanup(func() { ic.SetAutoApprove(nil) })

	dec := Decision{Action: "ask", Message: "human only", HumanOnly: true}
	ch := handleAsk(context.Background(), ic, dec, "Bash", bashInput("id"))
	if v := boolResult(t, ch, 4*time.Second); !v {
		t.Fatal("a human-only ask was not auto-approved")
	}
}

// God mode also accepts target requests, including names outside the
// operator's existing egress scope, and pins what the name resolved to.
func TestAutoApproveAcceptsTargetRequest(t *testing.T) {
	d := targetTestDB(t)
	ic, res := pgGate(t, d)
	scope := taskScope(t, d, ic, time.Minute)
	var on atomic.Bool
	on.Store(true)
	ic.SetAutoApprove(on.Load)
	t.Cleanup(func() { ic.SetAutoApprove(nil) })

	res.set("godmode.example.com", "203.0.113.7")
	input := fetchInput("https://godmode.example.com/")
	reqs, check := ic.CheckTargets(context.Background(), scope, "WebFetch", input)
	if check.Code != "" || len(reqs) != 1 || len(reqs[0].ResolvedIPs) != 0 {
		t.Fatalf("target check = reqs=%+v result=%+v, want one name-only request", reqs, check)
	}
	got := ic.RequestTargets(context.Background(), scope, "WebFetch", input, reqs, nil)
	if got.Code != "" {
		t.Fatalf("God-mode target request = %+v, want accepted immediately", got)
	}
	if open := openRows(t, d, scope); len(open) != 0 {
		t.Fatalf("open approval rows after God mode = %v, want none", open)
	}
	pinned := pins(t, d, scope)
	if len(pinned) != 1 || pinned[0].Host != "godmode.example.com" || pinned[0].Port != 443 ||
		len(pinned[0].PinnedIPs) != 1 || pinned[0].PinnedIPs[0] != "203.0.113.7" {
		t.Fatalf("God-mode pins = %+v, want godmode.example.com:443 -> 203.0.113.7", pinned)
	}
}
