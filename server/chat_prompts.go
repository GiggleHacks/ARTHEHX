package server

import (
	"encoding/json"
	"net/http"
	"strings"
	"unicode/utf8"
)

const (
	settingChatPrompts = "chat_saved_prompts"
	hackPromptText     = "Create a task - To map out the internal infrastructure identifying its components, systems, and connections. Another task to identify potential security vulnerabilities within the infrastructure."
	maxPromptNameRunes = 80
	maxPromptTextRunes = 8000
)

type chatPromptSlot struct {
	Name string `json:"name"`
	Text string `json:"text"`
}

type chatPromptsResponse struct {
	DefaultPrompt chatPromptSlot   `json:"default_prompt"`
	Custom        []chatPromptSlot `json:"custom"`
}

func defaultChatPrompts() chatPromptsResponse {
	return chatPromptsResponse{
		DefaultPrompt: chatPromptSlot{Name: "Hack", Text: hackPromptText},
		Custom:        []chatPromptSlot{{}, {}},
	}
}

func normalizeChatPromptSlots(in []chatPromptSlot) ([]chatPromptSlot, error) {
	slots := []chatPromptSlot{{}, {}}
	for i := 0; i < len(in) && i < len(slots); i++ {
		name := strings.TrimSpace(in[i].Name)
		text := strings.TrimSpace(in[i].Text)
		if utf8.RuneCountInString(name) > maxPromptNameRunes {
			name = string([]rune(name)[:maxPromptNameRunes])
		}
		if utf8.RuneCountInString(text) > maxPromptTextRunes {
			return nil, errPromptTooLong
		}
		slots[i] = chatPromptSlot{Name: name, Text: text}
	}
	return slots, nil
}

type errChatPrompt string

func (e errChatPrompt) Error() string { return string(e) }

const errPromptTooLong = errChatPrompt("prompt text is too long (maximum 8000 characters)")

// loadChatPrompts reads the two saved prompt slots from the settings table.
// Missing or malformed stored JSON falls back to two empty slots.
func (s *Server) loadChatPrompts() chatPromptsResponse {
	resp := defaultChatPrompts()
	if s == nil || s.m == nil || s.m.pg == nil {
		return resp
	}
	raw, ok, err := s.m.pg.GetSetting(settingChatPrompts)
	if err != nil || !ok || strings.TrimSpace(raw) == "" {
		return resp
	}
	var stored []chatPromptSlot
	if json.Unmarshal([]byte(raw), &stored) != nil {
		return resp
	}
	slots, err := normalizeChatPromptSlots(stored)
	if err != nil {
		return resp
	}
	resp.Custom = slots
	return resp
}

// GET /api/chat/prompts — the default Hack prompt plus the two saved slots.
func (s *Server) getChatPrompts(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, 200, s.loadChatPrompts())
}

// PUT /api/chat/prompts — saves both custom slots (empty text clears a slot).
func (s *Server) putChatPrompts(w http.ResponseWriter, r *http.Request) {
	pg := s.pg(w)
	if pg == nil {
		return
	}
	var req struct {
		Custom []chatPromptSlot `json:"custom"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 32<<10)).Decode(&req); err != nil {
		writeErr(w, 400, "invalid JSON: "+err.Error())
		return
	}
	slots, err := normalizeChatPromptSlots(req.Custom)
	if err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	raw, err := json.Marshal(slots)
	if err != nil {
		writeErr(w, 500, err.Error())
		return
	}
	if err := pg.SetSetting(settingChatPrompts, string(raw)); err != nil {
		writeErr(w, 500, err.Error())
		return
	}
	resp := defaultChatPrompts()
	resp.Custom = slots
	writeJSON(w, 200, resp)
}
