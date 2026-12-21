package server

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/Autumn-27/artex/db"
)

// A profile that is valid but slow must be reported, at the point the setting is
// chosen, instead of only being felt as a stalled chat.
func TestSettingsIssuesNameSlowSettings(t *testing.T) {
	s, _ := newRetestServer(t)
	p := &db.LLMProfile{
		Name:    "audit-test",
		Format:  "openai",
		Model:   "deepseek-v4-1-flash-1017-uncensored",
		BaseURL: "https://api.venice.ai/api/v1",
	}
	p.ReasoningEffort, p.MaxTokens, p.PromptCacheKeyMode = "", 0, "off"
	// What the provider catalog knows about the model backs both findings below.
	s.rememberModelCatalog(p.Format, p.BaseURL, modelCatalog{
		deprecated: map[string]modelDeprecation{p.Model: {RemovesAt: "2027-01-01", Replacement: "deepseek-v4-flash"}},
		reasoning:  map[string]modelReasoning{p.Model: {Options: []string{"none", "low", "high", "max"}, Default: "high"}},
	})

	issues := s.profileIssues(p)
	codes := map[string]bool{}
	for _, i := range issues {
		codes[i.Code] = true
	}
	for _, want := range []string{"model_deprecated", "reasoning_default", "no_output_cap", "prompt_cache_off"} {
		if !codes[want] {
			t.Fatalf("missing %q in %+v", want, issues)
		}
	}

	// A tuned profile goes quiet.
	p.ReasoningEffort, p.MaxTokens, p.PromptCacheKeyMode = "low", 32000, "session"
	p.Model = "deepseek-v4-flash"
	for _, i := range s.profileIssues(p) {
		if i.Severity == "warn" {
			t.Fatalf("unexpected warning on the tuned profile: %+v", i)
		}
	}
}

// An effort the model does not offer is a warning, not a silent fallback.
func TestSettingsIssuesRejectUnknownEffort(t *testing.T) {
	s, _ := newRetestServer(t)
	p := &db.LLMProfile{Name: "x", Format: "openai", Model: "m", BaseURL: "https://x/api/v1", ReasoningEffort: "xhigh"}
	s.rememberModelCatalog(p.Format, p.BaseURL, modelCatalog{
		reasoning: map[string]modelReasoning{p.Model: {Options: []string{"low", "high"}}},
	})
	found := false
	for _, i := range s.profileIssues(p) {
		if i.Code == "reasoning_unsupported" {
			found = true
		}
	}
	if !found {
		t.Fatal("xhigh is not offered by the model but was accepted silently")
	}
}

// One profile has nothing to fail over to; that is worth saying, not blocking.
func TestSettingsIssuesReportMissingFailover(t *testing.T) {
	s, _ := newRetestServer(t)
	// The package database is shared, so start from a known-empty profile table.
	if _, err := s.m.pg.Exec(`DELETE FROM llm_profiles`); err != nil {
		t.Fatal(err)
	}
	var codes []string
	for _, i := range s.settingsIssues() {
		codes = append(codes, i.Code)
	}
	if !containsString(codes, "no_profile") {
		t.Fatalf("an empty config must report no_profile, got %v", codes)
	}
	if err := s.m.pg.InitSecrets(t.TempDir()); err != nil {
		t.Fatal(err)
	}
	p := &db.LLMProfile{Name: "only-profile", Format: "openai", Model: "m", BaseURL: "https://x/api/v1"}
	id, err := s.m.pg.SaveProfile(p)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = s.m.pg.Exec(`DELETE FROM llm_profiles WHERE id=$1`, id) })
	codes = nil
	for _, i := range s.settingsIssues() {
		codes = append(codes, i.Code)
	}
	if !containsString(codes, "no_failover") {
		t.Fatalf("a single profile has nothing to fail over to, got %v", codes)
	}
}

// The health endpoint reports the count the sidebar badge shows.
func TestLLMHealthEndpoint(t *testing.T) {
	s, _ := newRetestServer(t)
	w := retestRequest(s.pgLLMHealth, http.MethodGet, 0, "")
	if w.Code != http.StatusOK {
		t.Fatalf("status=%d body=%s", w.Code, w.Body)
	}
	var body struct {
		Issues []struct {
			Code string `json:"code"`
		} `json:"issues"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if len(body.Issues) == 0 {
		t.Fatal("expected the audit to report something on an unconfigured instance")
	}
}

// "The activity records are kept" has to point at a file the operator can open.
func TestExportConversationMarkdown(t *testing.T) {
	s, _ := newRetestServer(t)
	conv, err := s.m.pg.CreateConversation("auto", "export test", nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = s.m.pg.Exec(`DELETE FROM conversations WHERE id=$1`, conv.ID) })
	for _, a := range []db.Activity{
		{Worker: "auto", Kind: "user", Summary: "hello", Detail: "hello"},
		{Worker: "auto", Kind: "result", Summary: "done", Detail: "the final answer"},
	} {
		if _, err := s.m.pg.AppendConvActivity(conv.ID, a); err != nil {
			t.Fatal(err)
		}
	}
	w := retestRequest(s.pgExportConversation, http.MethodGet, conv.ID, "")
	if w.Code != http.StatusOK {
		t.Fatalf("status=%d body=%s", w.Code, w.Body)
	}
	body := w.Body.String()
	if !strings.Contains(body, "# export test") || !strings.Contains(body, "the final answer") {
		t.Fatalf("export body=%q", body)
	}
	if cd := w.Header().Get("Content-Disposition"); !strings.Contains(cd, "attachment") {
		t.Fatalf("content-disposition=%q", cd)
	}
}
