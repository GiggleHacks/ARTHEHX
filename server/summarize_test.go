package server

import (
	"context"
	"encoding/json"
	"iter"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Autumn-27/norma/llm"
)

type summarizeStubProvider struct {
	got     llm.CompletionRequest
	reply   string
	failErr error
}

func (p *summarizeStubProvider) Stream(context.Context, llm.CompletionRequest) iter.Seq2[llm.StreamEvent, error] {
	return func(func(llm.StreamEvent, error) bool) {}
}

func (p *summarizeStubProvider) Complete(
	_ context.Context,
	req llm.CompletionRequest,
) (llm.Message, string, llm.Usage, error) {
	p.got = req
	if p.failErr != nil {
		return llm.Message{}, "", llm.Usage{}, p.failErr
	}
	return llm.Message{Role: llm.RoleAssistant, Content: []llm.ContentBlock{llm.TextBlock(p.reply)}}, "stop", llm.Usage{}, nil
}

func TestSummarizeRawDataSendsPromptAndReturnsSummary(t *testing.T) {
	p := &summarizeStubProvider{reply: "- ✅ Plain English summary"}
	s := &Server{llmProv: p}
	raw := `{"id":"118","type":"finding","payload":"credentialed CORS"}`
	req := httptest.NewRequest(http.MethodPost, "/api/summarize", strings.NewReader(`{"data":`+summarizeTestJSON(raw)+`}`))
	rec := httptest.NewRecorder()

	s.summarizeRawData(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
	var got struct {
		Summary string `json:"summary"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	if got.Summary != p.reply {
		t.Fatalf("summary=%q want %q", got.Summary, p.reply)
	}
	if len(p.got.Messages) != 1 {
		t.Fatalf("messages=%d want 1", len(p.got.Messages))
	}
	text := p.got.Messages[0].Text()
	if !strings.Contains(text, summarizePrompt) || !strings.Contains(text, raw) {
		t.Fatalf("prompt missing instruction or raw data: %q", text)
	}
	if len(p.got.Tools) != 0 {
		t.Fatalf("tools=%d want none (sub-agent is one-shot)", len(p.got.Tools))
	}
}

func TestSummarizeRawDataValidatesInputAndProvider(t *testing.T) {
	s := &Server{llmProv: &summarizeStubProvider{reply: "ok"}}
	rec := httptest.NewRecorder()
	s.summarizeRawData(rec, httptest.NewRequest(http.MethodPost, "/api/summarize", strings.NewReader(`{}`)))
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("empty data status=%d want 400", rec.Code)
	}

	s = &Server{}
	rec = httptest.NewRecorder()
	s.summarizeRawData(rec, httptest.NewRequest(http.MethodPost, "/api/summarize", strings.NewReader(`{"data":"x"}`)))
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("no provider status=%d want 503", rec.Code)
	}
}

func summarizeTestJSON(v any) string {
	b, err := json.Marshal(v)
	if err != nil {
		panic(err)
	}
	return string(b)
}
