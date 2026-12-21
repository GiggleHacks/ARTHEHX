package server

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/Autumn-27/artex/agent"
	"github.com/Autumn-27/artex/db"
)

// A running chat turn is otherwise invisible until the model finishes: the
// coalesced activity record only lands at the end of a model turn. This hub fans
// the live fragments of the turn in flight out to a watching browser, and the
// chat view subscribes to it while it believes a turn is running.
//
// The hub is per conversation, lives only as long as a run, and keeps the tail of
// the current draft so a late (or reloading) listener still sees it.

const (
	convDraftThinkingCap = 16 << 10 // bytes of thinking kept for a snapshot
	convDraftAnswerCap   = 8 << 10  // bytes of assistant prose kept for a snapshot
)

// convEvent is one SSE frame. type is "snapshot" (current draft), "delta" (one
// fragment), "phase" (what the agent is doing), or "end" (the run stopped).
type convEvent struct {
	Type    string `json:"type"`
	Channel string `json:"channel,omitempty"` // delta: "thinking" | "text"
	Text    string `json:"text,omitempty"`
	Phase   string `json:"phase,omitempty"` // snapshot/phase: "waiting" | "thinking" | "tool"
	Tool    string `json:"tool,omitempty"`
	Tokens  int    `json:"tokens,omitempty"`
	Error   bool   `json:"error,omitempty"`
}

type convHub struct {
	mu        sync.Mutex
	subs      map[chan convEvent]struct{}
	thinking  []byte
	answer    []byte
	phase     string
	tool      string
	tokens    int
	running   bool
	error     bool
	endedOnce bool
}

func newConvHub() *convHub {
	return &convHub{subs: map[chan convEvent]struct{}{}, phase: "waiting", running: true}
}

// appendCapped appends to a draft buffer, dropping the front past cap bytes.
func appendCapped(buf []byte, chunk string, cap int) []byte {
	if chunk == "" {
		return buf
	}
	buf = append(buf, chunk...)
	if len(buf) > cap {
		buf = buf[len(buf)-cap:]
		// do not start the kept tail in the middle of a rune
		for len(buf) > 0 && buf[0]&0xC0 == 0x80 {
			buf = buf[1:]
		}
	}
	return buf
}

func (h *convHub) subscribe() (chan convEvent, func()) {
	ch := make(chan convEvent, 256)
	h.mu.Lock()
	h.subs[ch] = struct{}{}
	h.mu.Unlock()
	return ch, func() {
		h.mu.Lock()
		if _, ok := h.subs[ch]; ok {
			delete(h.subs, ch)
			close(ch)
		}
		h.mu.Unlock()
	}
}

// broadcast must be called without h.mu held.
func (h *convHub) broadcast(ev convEvent) {
	h.mu.Lock()
	subs := make([]chan convEvent, 0, len(h.subs))
	for ch := range h.subs {
		subs = append(subs, ch)
	}
	h.mu.Unlock()
	for _, ch := range subs {
		select {
		case ch <- ev:
		default: // a slow listener resyncs from the persisted rows
		}
	}
}

func (h *convHub) snapshot() convEvent {
	h.mu.Lock()
	defer h.mu.Unlock()
	phase := h.phase
	if !h.running {
		phase = "done"
	}
	return convEvent{
		Type:    "snapshot",
		Channel: "thinking",
		Text:    string(h.thinking),
		Phase:   phase,
		Tool:    h.tool,
		Tokens:  h.tokens,
	}
}

// publishDelta is the agent's live sink.
func (h *convHub) publishDelta(kind, delta string) {
	if delta == "" {
		return
	}
	h.mu.Lock()
	if kind == "thinking" {
		h.thinking = appendCapped(h.thinking, delta, convDraftThinkingCap)
	} else {
		h.answer = appendCapped(h.answer, delta, convDraftAnswerCap)
	}
	h.mu.Unlock()
	h.broadcast(convEvent{Type: "delta", Channel: kind, Text: delta})
}

// publishActivity turns a persisted step into the phase the UI shows, and ends the
// stream on the run's final record.
func (h *convHub) publishActivity(a db.Activity) {
	switch a.Kind {
	case "tool_use":
		h.mu.Lock()
		h.phase, h.tool = "tool", a.Tool
		h.mu.Unlock()
		h.broadcast(convEvent{Type: "phase", Phase: "tool", Tool: a.Tool})
	case "tool_result":
		h.mu.Lock()
		h.phase, h.tool = "thinking", ""
		h.mu.Unlock()
		h.broadcast(convEvent{Type: "phase", Phase: "thinking"})
	case "usage":
		// live cumulative output count, so the wait shows progress not just a clock
		if a.OutputTokens != nil {
			h.mu.Lock()
			h.tokens = *a.OutputTokens
			n := h.tokens
			h.mu.Unlock()
			h.broadcast(convEvent{Type: "phase", Phase: "thinking", Tokens: n})
		}
	case "result":
		h.mu.Lock()
		already := h.endedOnce
		h.endedOnce, h.running, h.error = true, false, a.IsError
		h.mu.Unlock()
		if !already {
			h.broadcast(convEvent{Type: "end", Error: a.IsError})
		}
	}
}

// hubFor returns the conversation's hub, creating it. Safe on a nil map.
func (s *Server) convHubFor(id int64) *convHub {
	s.convHubsMu.Lock()
	defer s.convHubsMu.Unlock()
	if s.convHubs == nil {
		s.convHubs = map[int64]*convHub{}
	}
	if h, ok := s.convHubs[id]; ok {
		return h
	}
	h := newConvHub()
	s.convHubs[id] = h
	return h
}

// finishConvHub ends the stream (if the run ended without a result record) and
// forgets the hub: a listener that connects later gets the rows from the database.
func (s *Server) finishConvHub(id int64, h *convHub) {
	h.mu.Lock()
	already := h.endedOnce
	h.endedOnce, h.running = true, false
	h.mu.Unlock()
	if !already {
		h.broadcast(convEvent{Type: "end", Error: h.error})
	}
	s.convHubsMu.Lock()
	if cur, ok := s.convHubs[id]; ok && cur == h {
		delete(s.convHubs, id)
	}
	s.convHubsMu.Unlock()
}

// pgConversationEvents streams a running conversation's live output as SSE. It
// closes when the run ends, when the session goes away, or after an idle window,
// whichever comes first.
func (s *Server) pgConversationEvents(w http.ResponseWriter, r *http.Request) {
	if _, ok := requestPrincipal(r); !ok {
		writeErr(w, 401, "Unauthorized")
		return
	}
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		writeErr(w, 400, "bad id")
		return
	}
	conv, err := s.m.pg.GetConversation(id)
	if err != nil {
		writeErr(w, 500, err.Error())
		return
	}
	if conv == nil {
		writeErr(w, 404, "conversation not found")
		return
	}
	flusher, ok := w.(http.Flusher)
	if !ok {
		writeErr(w, 500, "streaming unavailable")
		return
	}
	tok := extractToken(r) // re-checked every tick
	h := s.convHubFor(id)
	ch, unsubscribe := h.subscribe()
	defer unsubscribe()

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("X-Accel-Buffering", "no")
	snap := h.snapshot()
	writeConvEvent(w, snap)
	flusher.Flush()
	if snap.Phase == "done" {
		return
	}
	keepalive := time.NewTicker(15 * time.Second)
	defer keepalive.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case <-s.ctx.Done():
			return
		case <-keepalive.C:
			if !s.sessionOK(tok) {
				return
			}
			fmt.Fprint(w, ": keepalive\n\n")
			flusher.Flush()
		case ev, open := <-ch:
			if !open {
				return
			}
			writeConvEvent(w, ev)
			flusher.Flush()
			if ev.Type == "end" {
				return
			}
		}
	}
}

func writeConvEvent(w http.ResponseWriter, ev convEvent) {
	b, err := json.Marshal(ev)
	if err != nil {
		return
	}
	fmt.Fprintf(w, "data: %s\n\n", b)
}

// pgExportConversation downloads the whole transcript as Markdown, so "the
// activity records are kept" points somewhere the operator can actually open.
func (s *Server) pgExportConversation(w http.ResponseWriter, r *http.Request) {
	_, conv, ok := s.convByID(w, r)
	if !ok {
		return
	}
	rows, err := s.m.pg.ConvActivityExport(conv.ID, 0)
	if err != nil {
		writeErr(w, 500, err.Error())
		return
	}
	var b strings.Builder
	title := strings.TrimSpace(conv.Title)
	if title == "" {
		title = fmt.Sprintf("conversation %d", conv.ID)
	}
	fmt.Fprintf(&b, "# %s\n\n", title)
	fmt.Fprintf(&b, "- conversation: #%d\n- agent: %s\n- exported: %s\n\n",
		conv.ID, conv.AgentKey, time.Now().UTC().Format(time.RFC3339))
	for _, a := range rows {
		body := strings.TrimSpace(a.Detail)
		if body == "" {
			body = strings.TrimSpace(a.Summary)
		}
		head := a.Kind
		if a.Tool != "" {
			head += " " + a.Tool
		}
		if a.IsError {
			head += " (error)"
		}
		fmt.Fprintf(&b, "## %s · %s\n\n", head, a.CreatedAt.UTC().Format(time.RFC3339))
		if body != "" {
			if a.Kind == "tool_use" || a.Kind == "tool_result" {
				fmt.Fprintf(&b, "```\n%s\n```\n\n", body)
			} else {
				fmt.Fprintf(&b, "%s\n\n", body)
			}
		}
	}
	name := fmt.Sprintf("conversation-%d.md", conv.ID)
	w.Header().Set("Content-Type", "text/markdown; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="`+name+`"`)
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(b.String()))
}

// composeStreamSink wires the live sink onto ctx so the agent reports fragments.
func composeStreamSink(ctx context.Context, h *convHub) context.Context {
	return agent.WithLiveStream(ctx, h.publishDelta)
}
