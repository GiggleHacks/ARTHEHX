package db

import "testing"

func TestAutoApproveApprovesNewScopeWrites(t *testing.T) {
	d, err := Open(scratchDSN(t, "auto_approve_scope"))
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()

	task, err := d.CreateTaskWithOptions("auto approve scope", "goal", TaskCreateOptions{})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = d.DeleteTask(task.ID) })
	as := d.Assets()

	// Off: the normal agent/auto paths leave rows pending for the operator.
	if err := as.AddAutoScope(task.ID, "subdomain", "off.example.test", "", ""); err != nil {
		t.Fatal(err)
	}
	if _, err := as.AddAgentScope(task.ID, "subdomain", "agent-off.example.test", "agent", "agent"); err != nil {
		t.Fatal(err)
	}
	pending, err := as.PendingScopeRows(task.ID)
	if err != nil || len(pending) != 2 {
		t.Fatalf("pending before God mode = %+v, %v; want 2 rows", pending, err)
	}

	if err := d.SetBool(settingAutoApproveAll, true); err != nil {
		t.Fatal(err)
	}
	// On: new auto and agent rows are stored as operator-approved egress rows
	// immediately, with the normal manual provenance so the sandbox and gate
	// both honor them.
	if err := as.AddAutoScope(task.ID, "subdomain", "auto-on.example.test", "", ""); err != nil {
		t.Fatal(err)
	}
	if ts, err := as.AddAgentScope(task.ID, "subdomain", "agent-on.example.test", "agent", "agent"); err != nil {
		t.Fatal(err)
	} else if !ts.ApprovedByOperator || ts.Source != "manual" {
		t.Fatalf("auto-approved AddAgentScope = %+v, want approved manual", ts)
	}
	if err := as.AddAutoScope(task.ID, "ip", "", "", "203.0.113.77"); err != nil {
		t.Fatal(err)
	}
	if ts, err := as.AddAgentScope(task.ID, "ip", "203.0.113.78", "agent", "agent"); err != nil {
		t.Fatal(err)
	} else if !ts.ApprovedByOperator || ts.Source != "manual" {
		t.Fatalf("auto-approved AddAgentScope ip = %+v, want approved manual", ts)
	}

	rows, err := as.ListTaskScope(task.ID)
	if err != nil {
		t.Fatal(err)
	}
	approved := map[string]TaskScope{}
	for _, r := range rows {
		approved[r.Kind+"|"+r.Domain+"|"+r.Net] = r
	}
	for _, key := range []string{
		"subdomain|auto-on.example.test|",
		"subdomain|agent-on.example.test|",
		"ip||203.0.113.77/32",
		"ip||203.0.113.78/32",
	} {
		row, ok := approved[key]
		if !ok || !row.ApprovedByOperator || row.Source != "manual" || row.Expanded {
			t.Fatalf("row %q = %+v (found=%v), want approved manual unexpanded", key, row, ok)
		}
	}

	if pending, err := as.PendingScopeRows(task.ID); err != nil || len(pending) != 2 {
		t.Fatalf("pending after God mode = %+v, %v; want only the two pre-existing rows", pending, err)
	}
	grants, err := d.TaskEgressGrants(task.ID)
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]bool{
		"domain:auto-on.example.test":  true,
		"domain:agent-on.example.test": true,
		"cidr:203.0.113.77/32":         true,
		"cidr:203.0.113.78/32":         true,
	}
	for _, g := range grants {
		delete(want, g.Kind+":"+g.Value)
	}
	if len(want) != 0 {
		t.Fatalf("TaskEgressGrants missing %v; got %+v", want, grants)
	}
}
