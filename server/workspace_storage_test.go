package server

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestTreeSizeBytesSkipsSymlinks(t *testing.T) {
	root := t.TempDir()
	if err := os.MkdirAll(filepath.Join(root, "sub"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "a.bin"), make([]byte, 100), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "sub", "b.bin"), make([]byte, 50), 0o644); err != nil {
		t.Fatal(err)
	}
	outside := filepath.Join(t.TempDir(), "outside.bin")
	if err := os.WriteFile(outside, make([]byte, 999), 0o644); err != nil {
		t.Fatal(err)
	}
	_ = os.Symlink(outside, filepath.Join(root, "link.bin"))
	if got := treeSizeBytes(root); got != 150 {
		t.Fatalf("treeSizeBytes = %d, want 150", got)
	}
}

func TestNormalizeChatPromptSlots(t *testing.T) {
	slots, err := normalizeChatPromptSlots([]chatPromptSlot{{Name: "  Mine ", Text: "  do a thing  "}})
	if err != nil {
		t.Fatal(err)
	}
	if len(slots) != 2 || slots[0].Name != "Mine" || slots[0].Text != "do a thing" || slots[1].Text != "" {
		t.Fatalf("unexpected slots: %+v", slots)
	}
	if _, err := normalizeChatPromptSlots([]chatPromptSlot{{Name: "x", Text: strings.Repeat("a", maxPromptTextRunes+1)}}); err == nil {
		t.Fatal("expected an error for oversized prompt text")
	}
	if defaultChatPrompts().DefaultPrompt.Name != "Hack" {
		t.Fatal("default prompt must be named Hack")
	}
}
