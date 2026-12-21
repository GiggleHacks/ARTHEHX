package server

import (
	"net/http/httptest"
	"os"
	"strconv"
	"testing"
)

// TestMintLiveToken prints a session token for the running deployment, for a
// manual smoke test against the real API. Temporary helper.
func TestMintLiveToken(t *testing.T) {
	path := os.Getenv("ARTEX_LIVE_JWT_KEY")
	if path == "" {
		t.Skip("ARTEX_LIVE_JWT_KEY not set")
	}
	key, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	s, _ := newRetestServer(t)
	s.jwtKey = key
	u := artexUser(t, s)
	ver := int64(0)
	if raw := os.Getenv("ARTEX_LIVE_PWD_VERSION"); raw != "" {
		ver, _ = strconv.ParseInt(raw, 10, 64)
	} else if raw, ok, err := s.m.pg.GetSetting(os.Getenv("ARTEX_LIVE_PWD_VERSION_KEY")); err == nil && ok {
		ver, _ = strconv.ParseInt(raw, 10, 64)
	}
	tok, err := s.issueSession(httptest.NewRequest("POST", "/api/auth/login", nil), u, ver)
	if err != nil {
		t.Fatal(err)
	}
	t.Log("TOKEN=" + tok)
}
