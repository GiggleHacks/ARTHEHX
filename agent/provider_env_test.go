package agent

import (
	"testing"

	"github.com/Autumn-27/norma/llm"
)

// ARTEX_LLM_PROVIDER is matched regardless of case and surrounding spaces. A
// miss used to fall through to anthropic: "Ollama" then sent ANTHROPIC_API_KEY
// to the Ollama base URL.
func TestFromEnvProviderIsCaseInsensitive(t *testing.T) {
	t.Setenv("ANTHROPIC_API_KEY", "sk-ant-secret")
	t.Setenv("OPENAI_API_KEY", "sk-oai")
	t.Setenv("ARTEX_LLM_BASE_URL", "")
	t.Setenv("ARTEX_LLM_MODEL", "")
	for _, tc := range []struct {
		env  string
		want llm.Format
		key  string
	}{
		{"Ollama", FormatOllama, ""},
		{" OLLAMA ", FormatOllama, ""},
		{"OpenAI", llm.FormatOpenAI, "sk-oai"},
		{"OpenAI-Responses", llm.FormatOpenAIResponses, "sk-oai"},
		{"Anthropic", llm.FormatAnthropic, "sk-ant-secret"},
	} {
		t.Setenv("ARTEX_LLM_PROVIDER", tc.env)
		c, ok := FromEnv()
		if !ok {
			t.Fatalf("%q: FromEnv returned ok=false", tc.env)
		}
		if c.Format != tc.want || c.APIKey != tc.key {
			t.Fatalf("%q: format=%v key=%q, want format=%v key=%q", tc.env, c.Format, c.APIKey, tc.want, tc.key)
		}
	}
}

// The session header name comes from the environment so an endpoint that
// mandates one (opencode zen's Go gateway answers 400 MissingSessionID without
// x-opencode-session) can be configured without the UI.
func TestFromEnvSessionHeader(t *testing.T) {
	t.Setenv("ARTEX_LLM_PROVIDER", "openai")
	t.Setenv("OPENAI_API_KEY", "sk-zen")
	t.Setenv("ARTEX_LLM_BASE_URL", "https://opencode.ai/inference/go/openai/v1")
	t.Setenv("ARTEX_LLM_MODEL", "deepseek-v4.1-flash")
	t.Setenv("ARTEX_LLM_SESSION_HEADER", " x-opencode-session ")
	c, ok := FromEnv()
	if !ok || c.SessionHeaderKey != "x-opencode-session" {
		t.Fatalf("session header = %q (ok=%v), want trimmed x-opencode-session", c.SessionHeaderKey, ok)
	}
	policy, err := c.CachePolicy()
	if err != nil || policy.Platform != "opencode" || policy.SessionHeader != "x-opencode-session" {
		t.Fatalf("policy = %+v, err = %v", policy, err)
	}
	t.Setenv("ARTEX_LLM_SESSION_HEADER", "")
	c, ok = FromEnv()
	if !ok || c.SessionHeaderKey != "" {
		t.Fatalf("empty session header = %q", c.SessionHeaderKey)
	}
}

func TestBedrockGatewayEnvDoesNotInheritPublicProviderKey(t *testing.T) {
	t.Setenv("ARTEX_LLM_PROVIDER", "bedrock-gateway")
	t.Setenv("ARTEX_LLM_BASE_URL", "https://gateway.example.com/bedrock")
	t.Setenv("ARTEX_LLM_MODEL", "test.model")
	t.Setenv("ANTHROPIC_API_KEY", "unrelated-anthropic-key")
	t.Setenv("ARTEX_LLM_API_KEY", "")
	if _, ok := FromEnv(); ok {
		t.Fatal("gateway inherited an unrelated key")
	}
	t.Setenv("ARTEX_LLM_API_KEY", "synthetic-gateway-token")
	t.Setenv("ARTEX_LLM_CUSTOM_HEADERS", "X-Example-Route: demo")
	c, ok := FromEnv()
	if !ok || c.Format != FormatBedrockGateway || c.APIKey != "synthetic-gateway-token" || c.CustomHeaders != "X-Example-Route: demo" {
		t.Fatal("gateway environment was not resolved")
	}
}
