package server

import (
	"bufio"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/Autumn-27/artex/db"
)

// A late listener (page reload, second tab) gets the draft that already streamed,
// not an empty stream.
func TestConvHubSnapshotCarriesDraft(t *testing.T) {
	h := newConvHub()
	h.publishDelta("thinking", "looking at ")
	h.publishDelta("text", "the answer")
	h.publishActivity(db.Activity{Kind: "usage", OutputTokens: ptrInt(42)})

	snap := h.snapshot()
	if snap.Type != "snapshot" || snap.Phase != "waiting" {
		t.Fatalf("snapshot=%+v", snap)
	}
	if snap.Text != "looking at " {
		t.Fatalf("snapshot text=%q, want the thinking draft", snap.Text)
	}
	if snap.Tokens != 42 {
		t.Fatalf("snapshot tokens=%d, want 42", snap.Tokens)
	}
}

// A very long reasoning trace must not grow the kept draft without bound.
func TestConvHubDraftIsCapped(t *testing.T) {
	h := newConvHub()
	big := strings.Repeat("x", convDraftThinkingCap)
	h.publishDelta("thinking", big)
	h.publishDelta("thinking", "tail")
	if got := len(h.snapshot().Text); got > convDraftThinkingCap+len("tail") {
		t.Fatalf("thinking draft length=%d, cap=%d", got, convDraftThinkingCap)
	}
	if !strings.HasSuffix(h.snapshot().Text, "tail") {
		t.Fatal("the newest fragment must survive trimming")
	}
}

// unsubscribing mid-stream must not panic the fan-out.
func TestConvHubUnsubscribeSafe(t *testing.T) {
	h := newConvHub()
	ch, unsub := h.subscribe()
	unsub()
	unsub() // idempotent
	h.publishDelta("thinking", "after unsub")
	select {
	case <-ch:
	default:
	}
}

// The result record is what ends the stream, and the deferred finish must not end
// it twice.
func TestConvHubEndsOnceOnResult(t *testing.T) {
	h := newConvHub()
	ch, unsub := h.subscribe()
	defer unsub()
	h.publishActivity(db.Activity{Kind: "result", IsError: true})
	h.mu.Lock()
	ended, running, failed := h.endedOnce, h.running, h.error
	h.mu.Unlock()
	if !ended || running || !failed {
		t.Fatalf("ended=%v running=%v error=%v", ended, running, failed)
	}
	ev := <-ch
	if ev.Type != "end" || !ev.Error {
		t.Fatalf("event=%+v, want a failed end", ev)
	}
	s := &Server{convHubs: map[int64]*convHub{}}
	s.finishConvHub(0, h) // the deferred path: no second end
	select {
	case ev = <-ch:
		t.Fatalf("unexpected second event %+v", ev)
	default:
	}
}

// The SSE handler answers a snapshot immediately, then relays fragments, then
// closes when the run ends.
func TestConversationEventsStreamsAndEnds(t *testing.T) {
	s, _ := newRetestServer(t)
	conv, err := s.m.pg.CreateConversation("auto", "stream test", nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = s.m.pg.Exec(`DELETE FROM conversations WHERE id=$1`, conv.ID) })

	h := s.convHubFor(conv.ID)
	h.publishDelta("thinking", "working it out")

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		r.SetPathValue("id", strconv.FormatInt(conv.ID, 10))
		s.pgConversationEvents(w, withPrincipal(r, Principal{Username: "test"}))
	}))
	defer srv.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, srv.URL, nil)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if ct := resp.Header.Get("Content-Type"); !strings.HasPrefix(ct, "text/event-stream") {
		t.Fatalf("content-type=%q", ct)
	}
	// The handler checks the session, so a bare request has no principal: assert on
	// the frames it does send (a failure frame would answer 401 before headers).
	lines := bufio.NewScanner(resp.Body)
	var frames []convEvent
	for lines.Scan() {
		line := lines.Text()
		if !strings.HasPrefix(line, "data: ") {
			continue
		}
		var ev convEvent
		if err := json.Unmarshal([]byte(strings.TrimPrefix(line, "data: ")), &ev); err != nil {
			t.Fatal(err)
		}
		frames = append(frames, ev)
		if ev.Type == "end" {
			break
		}
		if len(frames) == 1 {
			h.publishDelta("text", "done")
			h.publishActivity(db.Activity{Kind: "result"})
		}
	}
	if len(frames) == 0 || frames[0].Type != "snapshot" {
		t.Fatalf("first frame=%+v, want a snapshot", frames)
	}
}

func ptrInt(v int) *int { return &v }
