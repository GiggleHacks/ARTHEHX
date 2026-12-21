package agent

import (
	"context"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Autumn-27/artex/db"
	"github.com/Autumn-27/norma/agentcore"

	"github.com/Autumn-27/norma/llm"
)

// recordingSink collects the live fragments the capture loop publishes.
type recordingSink struct {
	mu    sync.Mutex
	kinds []string
	text  strings.Builder
}

func (s *recordingSink) sink(kind, delta string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.kinds = append(s.kinds, kind)
	s.text.WriteString(delta)
}

func (s *recordingSink) snapshot() ([]string, string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]string(nil), s.kinds...), s.text.String()
}

// shortFlush speeds the partial-flush timer up for tests and restores it after.
func shortFlush(t *testing.T, d time.Duration) {
	t.Helper()
	old := partialFlushInterval
	partialFlushInterval = d
	t.Cleanup(func() { partialFlushInterval = old })
}

// Thinking is only buffered per model turn today, so the first (often longest)
// model call of a chat showed nothing at all until it finished. A thinking run
// must reach the trace while it is still streaming.
func TestCaptureRunFlushesThinkingMidStream(t *testing.T) {
	shortFlush(t, 10*time.Millisecond)
	release := make(chan struct{})
	provider := captureUsageProvider{stream: func(_ context.Context, yield func(llm.StreamEvent, error) bool) {
		if !yield(llm.StreamEvent{Type: llm.SEThinkingDelta, Text: "weighing the options"}, nil) {
			return
		}
		<-release // still inside the model call: nothing has been flushed yet
		if !yield(llm.StreamEvent{Type: llm.SETextDelta, Text: "answer"}, nil) {
			return
		}
		yield(llm.StreamEvent{Type: llm.SEMessageDelta, StopReason: "end_turn"}, nil)
	}}

	var mu sync.Mutex
	var activities []db.Activity
	flushed := make(chan struct{}, 1)
	done := make(chan struct{})
	go func() {
		defer close(done)
		_, _, _ = captureRun(context.Background(), agentcore.Options{Provider: provider, MaxTurns: 1}, "hello",
			func(a db.Activity) {
				mu.Lock()
				activities = append(activities, a)
				mu.Unlock()
				if a.Kind == "thinking" {
					select {
					case flushed <- struct{}{}:
					default:
					}
				}
			})
	}()

	select {
	case <-flushed:
	case <-time.After(2 * time.Second):
		t.Fatal("thinking was not flushed while the model call was still streaming")
	}
	close(release)
	<-done

	mu.Lock()
	defer mu.Unlock()
	var thinking, text, result int
	for _, a := range activities {
		switch a.Kind {
		case "thinking":
			thinking++
		case "text":
			text++
		case "result":
			result++
		}
	}
	if thinking == 0 {
		t.Fatal("no thinking record was persisted")
	}
	if result != 1 {
		t.Fatalf("result records=%d, want exactly 1 (%+v)", result, activities)
	}
	// The buffered tail equals the final answer, so the turn must not also emit a
	// separate text record for it.
	if text != 0 {
		t.Fatalf("text records=%d, want 0: the answer must live in the result only (%+v)", text, activities)
	}
}

// The live sink is what a watching chat renders before anything is persisted; both
// channels have to reach it, in order.
func TestCaptureRunPublishesDeltasToSink(t *testing.T) {
	provider := captureUsageProvider{stream: func(_ context.Context, yield func(llm.StreamEvent, error) bool) {
		if !yield(llm.StreamEvent{Type: llm.SEThinkingDelta, Text: "think "}, nil) {
			return
		}
		if !yield(llm.StreamEvent{Type: llm.SETextDelta, Text: "say "}, nil) {
			return
		}
		yield(llm.StreamEvent{Type: llm.SEMessageDelta, StopReason: "end_turn"}, nil)
	}}

	rec := &recordingSink{}
	ctx := WithLiveStream(context.Background(), rec.sink)
	if _, _, err := captureRun(ctx, agentcore.Options{Provider: provider, MaxTurns: 1}, "hello", nil); err != nil {
		t.Fatalf("captureRun: %v", err)
	}
	kinds, text := rec.snapshot()
	if got := strings.Join(kinds, ","); got != "thinking,text" {
		t.Fatalf("sink kinds=%q, want thinking,text", got)
	}
	if text != "think say " {
		t.Fatalf("sink text=%q, want %q", text, "think say ")
	}
}
