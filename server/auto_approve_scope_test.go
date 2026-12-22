package server

import (
	"strconv"
	"testing"

	"github.com/Autumn-27/artex/db"
)

// Turning on God mode ("approve everything, from now on") clears scope
// approvals already waiting, new scope writes are approved immediately, and
// the global scope alert never sees a pending row while it stays on.
func TestAutoApproveCoversScopeApprovals(t *testing.T) {
	g := newGateServer(t)
	wasOn := g.m.pg.GetBool(settingAutoApprove, false)
	t.Cleanup(func() { _ = g.m.pg.SetBool(settingAutoApprove, wasOn) })
	if code, body := g.do(t, "PUT", "/api/settings", `{"auto_approve":false}`); code != 200 {
		t.Fatalf("reset auto_approve: %d %v", code, body)
	}

	task := g.newTask(t, db.TaskCreateOptions{})
	taskID, _ := strconv.ParseInt(task.ID, 10, 64)
	as := g.m.pg.Assets()
	if err := as.AddAutoScope(taskID, "subdomain", "pre-auto.example.test", "", ""); err != nil {
		t.Fatal(err)
	}
	if _, err := as.AddAgentScope(taskID, "subdomain", "pre-agent.example.test", "agent", "agent"); err != nil {
		t.Fatal(err)
	}
	if pending, err := as.PendingScopeRows(taskID); err != nil || len(pending) != 2 {
		t.Fatalf("pending before switch = %+v, %v; want 2", pending, err)
	}

	if code, body := g.do(t, "PUT", "/api/settings", `{"auto_approve":true}`); code != 200 || body["auto_approve"] != true {
		t.Fatalf("enable God mode: %d %v", code, body)
	}
	if pending, err := as.PendingScopeRows(taskID); err != nil || len(pending) != 0 {
		t.Fatalf("pending after switch = %+v, %v; want none", pending, err)
	}

	if err := as.AddAutoScope(taskID, "subdomain", "post-auto.example.test", "", ""); err != nil {
		t.Fatal(err)
	}
	if ts, err := as.AddAgentScope(taskID, "subdomain", "post-agent.example.test", "agent", "agent"); err != nil {
		t.Fatal(err)
	} else if !ts.ApprovedByOperator || ts.Source != "manual" {
		t.Fatalf("new agent scope under God mode = %+v, want approved manual", ts)
	}
	if pending, err := as.PendingScopeRows(taskID); err != nil || len(pending) != 0 {
		t.Fatalf("pending after new writes = %+v, %v; want none", pending, err)
	}
	code, body := g.do(t, "GET", "/api/scope/pending", "")
	if code != 200 {
		t.Fatalf("scope pending list: %d %v", code, body)
	}
	if tasks, ok := body["tasks"].([]any); ok {
		for _, raw := range tasks {
			if row, ok := raw.(map[string]any); ok && row["task_id"] == float64(taskID) {
				t.Fatalf("task %d still appears in scope alert under God mode: %v", taskID, body)
			}
		}
	}

	if code, body := g.do(t, "PUT", "/api/settings", `{"auto_approve":false}`); code != 200 {
		t.Fatalf("disable God mode: %d %v", code, body)
	}
	if _, err := as.AddAgentScope(taskID, "subdomain", "off-again.example.test", "agent", "agent"); err != nil {
		t.Fatal(err)
	}
	if pending, err := as.PendingScopeRows(taskID); err != nil || len(pending) != 1 {
		t.Fatalf("pending after God mode off = %+v, %v; want 1", pending, err)
	}
}
