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
