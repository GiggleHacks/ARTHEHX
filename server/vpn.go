package server

import (
	"context"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

// vpnClient talks to the WireGuard sidecar (cmd/artex-vpn). The panel cannot
// hold the tunnel itself: it runs in a bridge namespace while task traffic
// leaves through the docker bridges, so the interface has to live on the host.
type vpnClient struct {
	base  string
	token string
	http  *http.Client
}

func newVPNClient() *vpnClient {
	base := strings.TrimRight(strings.TrimSpace(os.Getenv("ARTEX_VPN_URL")), "/")
	token := strings.TrimSpace(os.Getenv("ARTEX_VPN_TOKEN"))
	if base == "" {
		return nil
	}
	return &vpnClient{base: base, token: token, http: &http.Client{Timeout: 120 * time.Second}}
}

// call forwards one request and relays the sidecar's JSON answer verbatim, so
// the frontend sees the sidecar's error text without a translation layer.
func (c *vpnClient) call(ctx context.Context, method, path string, query url.Values, body []byte) (int, []byte) {
	target := c.base + path
	if len(query) > 0 {
		target += "?" + query.Encode()
	}
	var reader io.Reader
	if body != nil {
		reader = strings.NewReader(string(body))
	}
	req, err := http.NewRequestWithContext(ctx, method, target, reader)
	if err != nil {
		return 500, []byte(`{"error":"vpn request failed"}`)
	}
	if c.token != "" {
		req.Header.Set("X-Artex-VPN-Token", c.token)
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := c.http.Do(req)
	if err != nil {
		return 503, []byte(`{"error":"` + escapeJSON(err.Error()) + `"}`)
	}
	defer res.Body.Close()
	out, _ := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	return res.StatusCode, out
}

func escapeJSON(s string) string {
	replacer := strings.NewReplacer(`\`, `\\`, `"`, `\"`, "\n", `\n`, "\r", "")
	return replacer.Replace(s)
}

// vpnSidecar resolves the client or answers 503 when the sidecar is not deployed.
func (s *Server) vpnSidecar(w http.ResponseWriter) (*vpnClient, bool) {
	client := s.vpn
	if client == nil {
		writeErr(w, 503, "The VPN sidecar is not configured (ARTEX_VPN_URL is empty)")
		return nil, false
	}
	return client, true
}

// relayVPN writes the sidecar's status and body through to the caller.
func relayVPN(w http.ResponseWriter, code int, body []byte) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_, _ = w.Write(body)
}

func (s *Server) vpnStatus(w http.ResponseWriter, r *http.Request) {
	c, ok := s.vpnSidecar(w)
	if !ok {
		return
	}
	code, body := c.call(r.Context(), http.MethodGet, "/status", nil, nil)
	relayVPN(w, code, body)
}

func (s *Server) vpnProfiles(w http.ResponseWriter, r *http.Request) {
	c, ok := s.vpnSidecar(w)
	if !ok {
		return
	}
	code, body := c.call(r.Context(), http.MethodGet, "/profiles", nil, nil)
	relayVPN(w, code, body)
}

// vpnUpload stores one uploaded WireGuard file under its name. The body is the
// raw config; text/plain keeps the panel's JSON decoder out of the way.
func (s *Server) vpnUpload(w http.ResponseWriter, r *http.Request) {
	c, ok := s.vpnSidecar(w)
	if !ok {
		return
	}
	body, err := io.ReadAll(io.LimitReader(r.Body, 64<<10))
	if err != nil {
		writeErr(w, 400, "Could not read the uploaded file")
		return
	}
	q := url.Values{"name": {r.URL.Query().Get("name")}}
	code, res := c.call(r.Context(), http.MethodPut, "/profiles", q, body)
	relayVPN(w, code, res)
}

func (s *Server) vpnDeleteProfile(w http.ResponseWriter, r *http.Request) {
	c, ok := s.vpnSidecar(w)
	if !ok {
		return
	}
	q := url.Values{"name": {r.URL.Query().Get("name")}}
	code, body := c.call(r.Context(), http.MethodDelete, "/profiles", q, nil)
	relayVPN(w, code, body)
}

func (s *Server) vpnConnect(w http.ResponseWriter, r *http.Request) {
	c, ok := s.vpnSidecar(w)
	if !ok {
		return
	}
	body, _ := io.ReadAll(io.LimitReader(r.Body, 8<<10))
	code, res := c.call(r.Context(), http.MethodPost, "/connect", nil, body)
	relayVPN(w, code, res)
}

func (s *Server) vpnDisconnect(w http.ResponseWriter, r *http.Request) {
	c, ok := s.vpnSidecar(w)
	if !ok {
		return
	}
	code, body := c.call(r.Context(), http.MethodPost, "/disconnect", nil, nil)
	relayVPN(w, code, body)
}

func (s *Server) vpnTest(w http.ResponseWriter, r *http.Request) {
	c, ok := s.vpnSidecar(w)
	if !ok {
		return
	}
	body, _ := io.ReadAll(io.LimitReader(r.Body, 8<<10))
	code, res := c.call(r.Context(), http.MethodPost, "/test", nil, body)
	relayVPN(w, code, res)
}
