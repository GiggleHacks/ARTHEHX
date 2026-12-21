package agent

import (
	"context"
	"encoding/json"
	"slices"
	"testing"

	actool "github.com/Autumn-27/norma/tool"
	"github.com/Autumn-27/norma/permission"
)

// stubTool is a minimal CoreTool for an assembly test.
type stubTool struct{ name string }

func (s stubTool) Name() string                  { return s.name }
func (s stubTool) Description() string           { return s.name }
func (s stubTool) Prompt() string                { return "" }
func (s stubTool) InputSchema() map[string]any   { return map[string]any{"type": "object"} }
func (s stubTool) IsReadOnly(json.RawMessage) bool { return false }
func (s stubTool) IsConcurrencySafe(json.RawMessage) bool { return false }
func (s stubTool) CheckPermissions(context.Context, json.RawMessage, permission.Context) permission.Decision {
	return permission.Decision{}
}
func (s stubTool) Call(context.Context, json.RawMessage, *actool.ToolContext) (actool.Result, error) {
	return actool.Result{}, nil
}

// A deferred name is advertised and withheld, while the tool itself stays in the
// list: the SDK needs it present to dispatch ExecuteExtraTool, and needs the name in
// Deferred to drop its schema from the request.
func TestAugmentToolsDefersNamedSchemas(t *testing.T) {
	oldAugment, oldResolve, oldDefer := ToolAugment(), ToolResolve(), ToolDeferral()
	t.Cleanup(func() {
		SetToolAugment(oldAugment)
		SetToolResolve(oldResolve)
		SetToolDeferral(oldDefer)
	})
	SetToolAugment(func(context.Context, string) ([]actool.CoreTool, DeferredInfo, func()) {
		return nil, DeferredInfo{}, func() {}
	})
	SetToolResolve(func(_ context.Context, _ string, in []actool.CoreTool) []actool.CoreTool { return in })
	SetToolDeferral(func(_ context.Context, _ string, tools []actool.CoreTool) []string {
		var out []string
		for _, tool := range tools {
			if tool.Name() == "ghidra_job" || tool.Name() == "traffic_blob" {
				out = append(out, tool.Name())
			}
		}
		return out
	})

	base := []actool.CoreTool{stubTool{name: "Bash"}, stubTool{name: "ghidra_job"}, stubTool{name: "traffic_blob"}}
	out, def, cleanup := AugmentTools(context.Background(), "worker", base)
	defer cleanup()

	if len(out) != 3 {
		t.Fatalf("tools=%d, want all 3 kept (deferral withholds a schema, not the tool)", len(out))
	}
	slices.Sort(def.Deferred)
	if !slices.Equal(def.Deferred, []string{"ghidra_job", "traffic_blob"}) {
		t.Fatalf("deferred=%v, want the two long-tail tools", def.Deferred)
	}
	if len(def.GlobalNames) != 2 {
		t.Fatalf("advertised=%v, want both deferred names listed", def.GlobalNames)
	}
	sys, _ := deferredSystem("SYS", def)
	if len(sys) != 2 {
		t.Fatalf("system segments=%d, want the deferred block appended", len(sys))
	}
}

// The same name reaching Deferred twice (an MCP entry already deferred, then the
// DB hook naming it) is listed once.
func TestAugmentToolsDeduplicatesDeferred(t *testing.T) {
	oldAugment, oldDefer := ToolAugment(), ToolDeferral()
	t.Cleanup(func() {
		SetToolAugment(oldAugment)
		SetToolDeferral(oldDefer)
	})
	SetToolAugment(func(context.Context, string) ([]actool.CoreTool, DeferredInfo, func()) {
		return nil, DeferredInfo{Deferred: []string{"mcp__x__y"}, GlobalNames: []string{"mcp__x__y"}}, func() {}
	})
	SetToolDeferral(func(context.Context, string, []actool.CoreTool) []string {
		return []string{"mcp__x__y", "ghidra_job"}
	})

	_, def, cleanup := AugmentTools(context.Background(), "worker", nil)
	defer cleanup()
	slices.Sort(def.Deferred)
	if !slices.Equal(def.Deferred, []string{"ghidra_job", "mcp__x__y"}) {
		t.Fatalf("deferred=%v, want each name once", def.Deferred)
	}
}

// Without a hook nothing is deferred, so an installation that flags no tool keeps
// sending every schema as before.
func TestAugmentToolsWithoutDeferralHook(t *testing.T) {
	SetToolAugment(nil)
	SetToolDeferral(nil)
	base := []actool.CoreTool{stubTool{name: "Bash"}}
	_, def, cleanup := AugmentTools(context.Background(), "worker", base)
	defer cleanup()
	if len(def.Deferred) != 0 {
		t.Fatalf("deferred=%v, want none", def.Deferred)
	}
}
