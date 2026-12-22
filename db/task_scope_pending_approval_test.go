package db

import "testing"

// TestApprovePendingRootDomainBelowApex covers the approval alert for an auto
// root_domain row whose host is below the registrable domain: approving the
// row must promote that row instead of normalizing to the already-approved apex
// and leaving the alert pending forever.
func TestApprovePendingRootDomainBelowApex(t *testing.T) {
	d, err := Open(scratchDSN(t, "root_domain_pending_approval"))
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()

	task, err := d.CreateTaskWithOptions("scope alert", "goal", TaskCreateOptions{})
	if err != nil {
		t.Fatal(err)
	}
	// The global alert only lists tasks an agent is actively working on.
	if _, err := d.Exec(`UPDATE tasks SET status='running' WHERE id=$1`, task.ID); err != nil {
		t.Fatal(err)
	}
	as := d.Assets()

	// The operator-declared apex, already approved, as at task creation.
	if _, err := as.AddOperatorScope(task.ID, "root_domain", "uol.com.br", "declared target"); err != nil {
		t.Fatalf("AddOperatorScope apex: %v", err)
	}
	// An asset recorded as root_domain at a label below the apex creates the
	// pending auto row the alert lists.
	if err := as.AddAutoScope(task.ID, "root_domain", "folha.uol.com.br", "", ""); err != nil {
		t.Fatalf("AddAutoScope: %v", err)
	}

	pending, err := as.PendingScopeTasks(3)
	if err != nil {
		t.Fatalf("PendingScopeTasks: %v", err)
	}
	if len(pending) != 1 || pending[0].TaskID != task.ID || pending[0].Count != 1 {
		t.Fatalf("pending before approval = %+v, want one task with one row", pending)
	}
	rows, err := as.PendingScopeRows(task.ID)
	if err != nil || len(rows) != 1 {
		t.Fatalf("PendingScopeRows = %+v, %v; want one row", rows, err)
	}

	// The alert endpoint drives AddOperatorScope with the pending row's kind
	// and value (server.taskScopeApprovePending).
	row := rows[0]
	if _, err := as.AddOperatorScope(task.ID, row.Kind, row.Domain, "approved from the approval alert"); err != nil {
		t.Fatalf("AddOperatorScope pending: %v", err)
	}

	pending, err = as.PendingScopeTasks(3)
	if err != nil {
		t.Fatalf("PendingScopeTasks after: %v", err)
	}
	if len(pending) != 0 {
		t.Fatalf("pending after approval = %+v, want none", pending)
	}
	all, err := as.ListTaskScope(task.ID)
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, r := range all {
		if r.Kind == "root_domain" && r.Domain == "folha.uol.com.br" {
			found = true
			if !r.ApprovedByOperator || r.Source != "manual" {
				t.Fatalf("promoted row = %+v, want approved manual", r)
			}
		}
		if r.Kind == "root_domain" && r.Domain == "uol.com.br" && (!r.ApprovedByOperator || r.Source != "manual") {
			t.Fatalf("apex row changed unexpectedly: %+v", r)
		}
	}
	if !found {
		t.Fatalf("root_domain folha.uol.com.br row missing after approval: %+v", all)
	}
}

// TestPendingScopeTasksSkipsInactiveTasks verifies the global alert does not
// keep reporting rows of finished or never-started tasks, and labels an
// unnamed task from its description instead of leaving the name blank.
func TestPendingScopeTasksSkipsInactiveTasks(t *testing.T) {
	d, err := Open(scratchDSN(t, "pending_scope_inactive"))
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()

	as := d.Assets()
	seed := func(status, name, description, host string) int64 {
		t.Helper()
		task, err := d.CreateTaskWithOptions(name, "goal", TaskCreateOptions{})
		if err != nil {
			t.Fatal(err)
		}
		if description != "" {
			if _, err := d.Exec(`UPDATE tasks SET description=$2 WHERE id=$1`, task.ID, description); err != nil {
				t.Fatal(err)
			}
		}
		if _, err := d.Exec(`UPDATE tasks SET status=$2 WHERE id=$1`, task.ID, status); err != nil {
			t.Fatal(err)
		}
		if err := as.AddAutoScope(task.ID, "subdomain", host, "", ""); err != nil {
			t.Fatal(err)
		}
		return task.ID
	}
	seed("done", "", "", "done.example.test")
	seed("paused", "paused", "", "paused.example.test")
	fresh := seed("created", "", "fresh objective", "fresh.example.test")
	live := seed("running", "", "article editing objective", "live.example.test")

	pending, err := as.PendingScopeTasks(3)
	if err != nil {
		t.Fatalf("PendingScopeTasks: %v", err)
	}
	if len(pending) != 2 || pending[0].TaskID != live || pending[1].TaskID != fresh {
		t.Fatalf("pending = %+v, want running task %d and created task %d (newest first)", pending, live, fresh)
	}
	if pending[0].Name != "article editing objective" || pending[1].Name != "fresh objective" {
		t.Fatalf("pending labels = %q, %q; want description fallback", pending[0].Name, pending[1].Name)
	}
}

// TestOperatorRootDomainWithoutPendingStillNarrowsToApex keeps the manual-add
// behavior: a fresh root_domain add with no matching pending row still stores
// the registrable domain.
func TestOperatorRootDomainWithoutPendingStillNarrowsToApex(t *testing.T) {
	d, err := Open(scratchDSN(t, "root_domain_manual_apex"))
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()

	task, err := d.CreateTaskWithOptions("manual root", "goal", TaskCreateOptions{})
	if err != nil {
		t.Fatal(err)
	}
	ts, err := d.Assets().AddOperatorScope(task.ID, "root_domain", "notas.uol.com.br", "operator")
	if err != nil {
		t.Fatalf("AddOperatorScope: %v", err)
	}
	if ts.Domain != "uol.com.br" {
		t.Fatalf("manual add stored domain %q, want uol.com.br", ts.Domain)
	}
}
