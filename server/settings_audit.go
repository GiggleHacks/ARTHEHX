package server

import (
	"fmt"
	"net/http"
	"sort"
	"strings"
	"time"

	"github.com/Autumn-27/artex/agent"
	"github.com/Autumn-27/artex/db"
)

// Settings that look fine but silently make every turn slow are the expensive
// kind of mistake: a reasoning model left at its default effort, no output cap, no
// prompt cache, a single provider with nothing to fail over to. The console
// surfaces them instead of letting the operator discover them as a hang.
//
// The model catalog fetched by the profile sheet is remembered here so a warning
// can name a retired model and its replacement without contacting the provider.

const modelCatalogTTL = 30 * time.Minute

type modelDeprecation struct {
	RemovesAt   string `json:"removes_at,omitempty"`
	Replacement string `json:"replacement,omitempty"`
}

type modelReasoning struct {
	Options []string `json:"options,omitempty"`
	Default string   `json:"default,omitempty"`
}

type modelCatalog struct {
	fetchedAt  time.Time
	deprecated map[string]modelDeprecation
	reasoning  map[string]modelReasoning
}

// catalogKey names a provider route the way the sheet fetched it.
func catalogKey(format, baseURL string) string {
	return format + "|" + strings.TrimRight(strings.TrimSpace(baseURL), "/")
}

func (s *Server) rememberModelCatalog(format, baseURL string, catalog modelCatalog) {
	catalog.fetchedAt = time.Now()
	s.modelCapsMu.Lock()
	defer s.modelCapsMu.Unlock()
	if s.modelCaps == nil {
		s.modelCaps = map[string]modelCatalog{}
	}
	s.modelCaps[catalogKey(format, baseURL)] = catalog
}

func (s *Server) modelCatalogFor(p *db.LLMProfile) (modelCatalog, bool) {
	s.modelCapsMu.Lock()
	defer s.modelCapsMu.Unlock()
	c, ok := s.modelCaps[catalogKey(p.Format, p.BaseURL)]
	if !ok {
		return modelCatalog{}, false
	}
	if time.Since(c.fetchedAt) > modelCatalogTTL {
		return modelCatalog{}, false
	}
	return c, true
}

// configIssue is one finding of the settings audit. severity is "warn" (costs
// time or money) or "info" (worth knowing).
type configIssue struct {
	Severity  string `json:"severity"`
	Code      string `json:"code"`
	ProfileID int64  `json:"profile_id,omitempty"`
	Message   string `json:"message"`
	Fix       string `json:"fix,omitempty"` // optional profile field/value to apply
}

// profileIssues audits one profile against what is known about its model.
func (s *Server) profileIssues(p *db.LLMProfile) []configIssue {
	var out []configIssue
	add := func(severity, code, msg string) {
		out = append(out, configIssue{Severity: severity, Code: code, ProfileID: p.ID, Message: msg})
	}
	reasoning, hasCaps := modelReasoning{}, false
	if c, ok := s.modelCatalogFor(p); ok {
		if d, gone := c.deprecated[p.Model]; gone {
			msg := "Model " + p.Model + " is deprecated"
			if d.RemovesAt != "" {
				msg += " and is removed on " + d.RemovesAt
			}
			if d.Replacement != "" {
				msg += "; switch to " + d.Replacement
			}
			add("warn", "model_deprecated", msg)
		}
		reasoning, hasCaps = c.reasoning[p.Model]
	}
	effort := strings.TrimSpace(p.ReasoningEffort)
	if hasCaps {
		def := reasoning.Default
		if def == "" {
			def = "the model default"
		}
		switch {
		case effort == "":
			add("warn", "reasoning_default",
				fmt.Sprintf("Reasoning effort is unset, so %s is used (%s); a long think shows nothing in the chat until the turn ends", p.Model, def))
		case !containsString(reasoning.Options, effort):
			add("warn", "reasoning_unsupported",
				fmt.Sprintf("Reasoning effort %q is not offered by %s (options: %s)", effort, p.Model, strings.Join(reasoning.Options, ", ")))
		}
		if p.MaxTokens == 0 {
			add("warn", "no_output_cap",
				"No output cap: reasoning tokens count as output, so a hard question can think for minutes before answering")
		}
	}
	if p.PromptCacheKeyMode == "off" {
		add("info", "prompt_cache_off",
			"Prompt caching is off: every request re-reads the whole tool list and system prompt, adding seconds to each turn")
	}
	if p.ContextWindowK > 0 && p.MaxTokens > p.ContextWindowK*1000 {
		add("info", "max_tokens_over_window",
			fmt.Sprintf("Output cap (%d) exceeds the %dk context window", p.MaxTokens, p.ContextWindowK))
	}
	return out
}

func containsString(list []string, want string) bool {
	for _, v := range list {
		if v == want {
			return true
		}
	}
	return false
}

// settingsIssues is the whole audit: profile rules, pool depth, and the two stall
// timeouts a chat falls back on.
func (s *Server) settingsIssues() []configIssue {
	var out []configIssue
	pg := s.m.pg
	if pg == nil {
		return out
	}
	profiles, err := pg.ListProfiles()
	if err != nil {
		return out
	}
	for _, p := range profiles {
		out = append(out, s.profileIssues(p)...)
	}
	inPool := 0
	for _, p := range profiles {
		if !p.PoolExclude {
			inPool++
		}
	}
	switch {
	case len(profiles) == 0:
		out = append(out, configIssue{Severity: "warn", Code: "no_profile", Message: "No LLM profile is configured; nothing can run"})
	case inPool < 2:
		out = append(out, configIssue{Severity: "info", Code: "no_failover",
			Message: "Only one usable profile: a provider stall or outage has nothing to fail over to"})
	}
	if h := agent.LLMResponseHeaderTimeout(); h > 90*time.Second {
		out = append(out, configIssue{Severity: "info", Code: "header_timeout_long",
			Message: fmt.Sprintf("ARTEX_LLM_RESPONSE_HEADER_TIMEOUT is %s: a silent endpoint is not reported for that long", h)})
	}
	if t := agent.LLMStreamIdleTimeout(); t > 2*time.Minute {
		out = append(out, configIssue{Severity: "info", Code: "stream_idle_long",
			Message: fmt.Sprintf("ARTEX_LLM_STREAM_IDLE_TIMEOUT is %s: a stalled stream keeps the chat waiting that long", t)})
	}
	sort.SliceStable(out, func(i, j int) bool { return severityRank(out[i].Severity) < severityRank(out[j].Severity) })
	return out
}

func severityRank(s string) int {
	if s == "warn" {
		return 0
	}
	return 1
}

// pgLLMHealth reports the current settings audit. The chat page and the LLM page
// both read it, so a wrong setting shows up where it is made and where it is paid.
func (s *Server) pgLLMHealth(w http.ResponseWriter, r *http.Request) {
	issues := s.settingsIssues()
	warn := 0
	for _, i := range issues {
		if i.Severity == "warn" {
			warn++
		}
	}
	writeJSON(w, 200, map[string]any{"issues": issues, "warnings": warn})
}
