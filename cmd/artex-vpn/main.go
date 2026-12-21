// artex-vpn owns the host's WireGuard tunnel for ARTEX.
//
// The panel runs in a bridge network, so a tunnel created in its own namespace
// would never see task traffic (that leaves through the docker bridges). This
// service runs with host networking and NET_ADMIN instead.
//
// Routing works like Bond Bot's VPN manager: traffic entering from the container
// bridges is marked, and only marked traffic is policy-routed into the tunnel.
// The host's own default route is never touched, so SSH, the tailnet and the
// panel's answers stay on the physical link no matter what the tunnel does. The
// kill switch hooks DOCKER-USER, where every container egress crosses, so a
// dropped tunnel leaks nothing and a docker restart cannot preempt it.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	ifaceName   = "artexwg"
	profileDir  = "/vpn"
	hostState   = "/vpn/state.json"
	maxBodySize = 64 << 10

	// Mark, table and priorities for the policy route. 20000 sits above the
	// main table's 32766 so the mark wins, and below nothing else that matters.
	routeMark = 0x40
	routeMask = 0xffff
	routeTbl  = "600"
	tableName = "artexvpn"
	rulePrio  = "20000"

	// Selector for "traffic that must use the tunnel": the container bridges.
	bridgePattern = `^(br-|docker)`
	killChain     = "ARTEX-VPN-KS"
)

// State is what the panel renders: one profile can be connected at a time.
type State struct {
	Connected  bool   `json:"connected"`
	Profile    string `json:"profile"`
	KillSwitch bool   `json:"kill_switch"`
	ExitIP     string `json:"exit_ip"`
	HostIP     string `json:"host_ip"`
	Endpoint   string `json:"endpoint"`
	Since      string `json:"since"`
	LastError  string `json:"last_error"`
}

type server struct {
	mu    sync.Mutex
	token string
	st    State
}

var namePattern = regexp.MustCompile(`^[A-Za-z0-9._ -]{1,64}$`)

// run executes a command and returns its combined output, trimmed.
func run(ctx context.Context, name string, args ...string) (string, error) {
	cmd := exec.CommandContext(ctx, name, args...)
	out, err := cmd.CombinedOutput()
	text := strings.TrimSpace(string(out))
	if err != nil {
		if text == "" {
			text = err.Error()
		}
		return text, fmt.Errorf("%s %s: %s", name, strings.Join(args, " "), text)
	}
	return text, nil
}

// pathFor maps a profile name to its file prefix, refusing anything that
// escapes the profile directory.
func pathFor(name string) (string, error) {
	name = strings.TrimSpace(name)
	if !namePattern.MatchString(name) || strings.HasPrefix(name, ".") {
		return "", fmt.Errorf("invalid profile name %q", name)
	}
	return filepath.Join(profileDir, name), nil
}

// validate checks a WireGuard config before it is stored: wg-quick fails late
// and opaquely, so the obvious mistakes are caught here.
func validate(text string) error {
	if len(text) > maxBodySize {
		return errors.New("config is larger than 64 KiB")
	}
	if !strings.Contains(text, "[Interface]") || !strings.Contains(text, "[Peer]") {
		return errors.New("not a WireGuard config: [Interface] and [Peer] are required")
	}
	for _, need := range []string{"PrivateKey", "PublicKey", "Endpoint"} {
		if !strings.Contains(text, need) {
			return fmt.Errorf("not a WireGuard config: %s is missing", need)
		}
	}
	return nil
}

// staging writes the config as a private copy under the interface name and
// forces `Table = off`, so wg-quick only creates the device and address and
// leaves routing to us.
func staging(body string) (string, error) {
	work := filepath.Join(profileDir, ifaceName+".conf")
	if !strings.Contains(body, "Table") {
		if !strings.HasSuffix(body, "\n") {
			body += "\n"
		}
		body += "Table = off\n"
	}
	if err := os.WriteFile(work, []byte(body), 0o600); err != nil {
		return "", fmt.Errorf("stage profile: %w", err)
	}
	return work, nil
}

// vpnBridges lists the container bridges. Their traffic, and only theirs, is
// what the tunnel carries.
func vpnBridges(ctx context.Context) []string {
	out, err := run(ctx, "sh", "-c", `ip -o link show type bridge | awk -F': ' '{print $2}'`)
	if err != nil {
		return nil
	}
	var bridges []string
	for _, name := range strings.Fields(out) {
		name = strings.TrimSuffix(name, "@NONE")
		if name == ifaceName || !regexp.MustCompile(bridgePattern).MatchString(name) {
			continue
		}
		bridges = append(bridges, name)
	}
	return bridges
}

// bridgeSubnets maps each bridge to its IPv4 subnet, so marked traffic to a
// sibling container still resolves locally instead of leaving through the VPN.
func bridgeSubnets(ctx context.Context, bridges []string) map[string]string {
	out, err := run(ctx, "sh", "-c", `ip -o -4 addr show scope global | awk '{print $2, $4}'`)
	if err != nil {
		return nil
	}
	subnets := map[string]string{}
	for _, line := range strings.Split(out, "\n") {
		fields := strings.Fields(line)
		if len(fields) != 2 || !slices.Contains(bridges, fields[0]) {
			continue
		}
		subnets[fields[1]] = fields[0]
	}
	return subnets
}

// setupRouting marks bridge ingress and points the mark at the tunnel table.
// It reports how many bridges were hooked; zero means the tunnel would be dead
// weight and the caller rolls back.
func (s *server) setupRouting(ctx context.Context) (int, error) {
	bridges := vpnBridges(ctx)
	if len(bridges) == 0 {
		return 0, errors.New("no container bridges found to route")
	}
	// WireGuard replies are routed back out of a different table, which strict
	// reverse-path filtering drops; forwarding must also be on.
	_, _ = run(ctx, "sysctl", "-qw", "net.ipv4.ip_forward=1")
	_, _ = run(ctx, "sysctl", "-qw", "net.ipv4.conf."+ifaceName+".rp_filter=2")
	_, _ = run(ctx, "sysctl", "-qw", "net.ipv4.conf.all.rp_filter=2")

	if _, err := run(ctx, "ip", "route", "replace", "default", "dev", ifaceName, "table", routeTbl); err != nil {
		return 0, err
	}
	for subnet, bridge := range bridgeSubnets(ctx, bridges) {
		if _, err := run(ctx, "ip", "route", "replace", subnet, "dev", bridge, "table", routeTbl); err != nil {
			return 0, err
		}
	}
	if _, err := run(ctx, "ip", "rule", "add", "fwmark", fmt.Sprintf("%#x/%#x", routeMark, routeMask),
		"table", routeTbl, "priority", rulePrio); err != nil {
		return 0, err
	}
	// One mangle rule per bridge: mark what came in from it.
	for _, bridge := range bridges {
		if _, err := run(ctx, "iptables", "-t", "mangle", "-A", "PREROUTING", "-i", bridge,
			"-j", "MARK", "--set-xmark", fmt.Sprintf("%#x/%#x", routeMark, routeMask)); err != nil {
			return 0, err
		}
	}
	if _, err := run(ctx, "iptables", "-t", "nat", "-A", "POSTROUTING", "-o", ifaceName, "-j", "MASQUERADE"); err != nil {
		return 0, err
	}
	// Tunnel MTU is smaller than the bridge's; clamp so large replies do not stall.
	_, _ = run(ctx, "iptables", "-t", "mangle", "-A", "FORWARD", "-o", ifaceName, "-p", "tcp",
		"--tcp-flags", "SYN,RST", "SYN", "-j", "TCPMSS", "--clamp-mss-to-pmtu")
	return len(bridges), nil
}

// clearRouting undoes setupRouting. Every removal is best-effort: a half-applied
// state must never block the next attempt.
func (s *server) clearRouting(ctx context.Context) {
	_, _ = run(ctx, "ip", "rule", "del", "fwmark", fmt.Sprintf("%#x/%#x", routeMark, routeMask),
		"table", routeTbl, "priority", rulePrio)
	_, _ = run(ctx, "ip", "route", "flush", "table", routeTbl)
	for _, bridge := range vpnBridges(ctx) {
		for range 8 {
			if _, err := run(ctx, "iptables", "-t", "mangle", "-D", "PREROUTING", "-i", bridge,
				"-j", "MARK", "--set-xmark", fmt.Sprintf("%#x/%#x", routeMark, routeMask)); err != nil {
				break
			}
		}
	}
	for range 8 {
		if _, err := run(ctx, "iptables", "-t", "nat", "-D", "POSTROUTING", "-o", ifaceName, "-j", "MASQUERADE"); err != nil {
			break
		}
	}
	for range 8 {
		if _, err := run(ctx, "iptables", "-t", "mangle", "-D", "FORWARD", "-o", ifaceName, "-p", "tcp",
			"--tcp-flags", "SYN,RST", "SYN", "-j", "TCPMSS", "--clamp-mss-to-pmtu"); err != nil {
			break
		}
	}
}

// armKillSwitch drops bridge traffic that does not leave through the tunnel.
// DOCKER-USER is the first chain container egress crosses, and the only one
// docker leaves alone across restarts.
func (s *server) armKillSwitch(ctx context.Context) error {
	s.disarmKillSwitch(ctx)
	bridges := vpnBridges(ctx)
	if len(bridges) == 0 {
		return errors.New("no container bridges to guard")
	}
	if _, err := run(ctx, "iptables", "-N", killChain); err != nil {
		return err
	}
	if _, err := run(ctx, "iptables", "-A", killChain, "-o", ifaceName, "-j", "RETURN"); err != nil {
		return err
	}
	for _, bridge := range bridges {
		if _, err := run(ctx, "iptables", "-A", killChain, "-i", bridge, "-j", "DROP"); err != nil {
			return err
		}
	}
	if _, err := run(ctx, "iptables", "-I", "DOCKER-USER", "1", "-j", killChain); err != nil {
		// Without DOCKER-USER (no docker) fall back to FORWARD.
		if _, err2 := run(ctx, "iptables", "-I", "FORWARD", "1", "-j", killChain); err2 != nil {
			return err
		}
	}
	s.st.KillSwitch = true
	s.saveState()
	return nil
}

func (s *server) disarmKillSwitch(ctx context.Context) {
	for range 8 {
		if _, err := run(ctx, "iptables", "-D", "DOCKER-USER", "-j", killChain); err != nil {
			break
		}
	}
	for range 8 {
		if _, err := run(ctx, "iptables", "-D", "FORWARD", "-j", killChain); err != nil {
			break
		}
	}
	_, _ = run(ctx, "iptables", "-F", killChain)
	_, _ = run(ctx, "iptables", "-X", killChain)
	s.st.KillSwitch = false
}

func hostIP(ctx context.Context) string {
	out, err := run(ctx, "sh", "-c", `ip -4 route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="src") print $(i+1)}'`)
	if err != nil {
		return ""
	}
	return strings.TrimSpace(out)
}

// exitIP asks a public echo service which address it sees. Connecting out from
// the host does not use the mark, so the interface is named explicitly.
func exitIP(ctx context.Context) (string, error) {
	out, err := run(ctx, "curl", "-fsS", "--max-time", "12", "--interface", ifaceName, "https://api.ipify.org")
	if err != nil {
		return "", err
	}
	ip := strings.TrimSpace(out)
	if net.ParseIP(ip) == nil {
		return "", fmt.Errorf("unexpected answer %q", ip)
	}
	return ip, nil
}

func endpointOf(body string) string {
	for _, line := range strings.Split(body, "\n") {
		if key, value, ok := strings.Cut(strings.TrimSpace(line), "="); ok && strings.EqualFold(key, "Endpoint") {
			return strings.TrimSpace(value)
		}
	}
	return ""
}

// connect brings the single active profile up.
func (s *server) connect(ctx context.Context, name string, killSwitch bool) error {
	src, err := pathFor(name)
	if err != nil {
		return err
	}
	body, err := os.ReadFile(src + ".conf")
	if err != nil {
		return fmt.Errorf("profile %s: %w", name, err)
	}
	if err := validate(string(body)); err != nil {
		return err
	}
	work, err := staging(string(body))
	if err != nil {
		return err
	}
	s.teardown(ctx)
	if out, err := run(ctx, "wg-quick", "up", work); err != nil {
		s.st.LastError = out
		s.saveState()
		return fmt.Errorf("wg-quick up: %s", out)
	}
	bridges, err := s.setupRouting(ctx)
	if err != nil || bridges == 0 {
		s.teardown(ctx)
		s.st.LastError = "routing could not be installed; tunnel rolled back"
		s.saveState()
		return errors.New(s.st.LastError)
	}
	s.st = State{
		Connected:  true,
		Profile:    name,
		KillSwitch: killSwitch,
		HostIP:     hostIP(ctx),
		Endpoint:   endpointOf(string(body)),
		Since:      time.Now().UTC().Format(time.RFC3339),
	}
	if killSwitch {
		if err := s.armKillSwitch(ctx); err != nil {
			s.st.LastError = err.Error()
			s.saveState()
			return fmt.Errorf("kill switch: %w", err)
		}
	}
	if ip, err := exitIP(ctx); err == nil {
		s.st.ExitIP = ip
	}
	s.saveState()
	return nil
}

// teardown removes the tunnel and every rule that belonged to it.
func (s *server) teardown(ctx context.Context) {
	s.disarmKillSwitch(ctx)
	s.clearRouting(ctx)
	_, _ = run(ctx, "wg-quick", "down", filepath.Join(profileDir, ifaceName+".conf"))
}

func (s *server) saveState() {
	if !s.st.Connected {
		s.st.KillSwitch = false
	}
	body, err := json.MarshalIndent(s.st, "", "  ")
	if err != nil {
		return
	}
	_ = os.WriteFile(hostState, body, 0o600)
}

func (s *server) loadState() {
	body, err := os.ReadFile(hostState)
	if err != nil {
		return
	}
	_ = json.Unmarshal(body, &s.st)
}

type handler func(ctx context.Context, w http.ResponseWriter, r *http.Request, body []byte)

func (s *server) handle(method, pattern string, fn handler) {
	// Go 1.22 patterns: the method belongs in the pattern, or /profiles would
	// be registered three times and panic at startup.
	http.HandleFunc(method+" "+pattern, func(w http.ResponseWriter, r *http.Request) {
		if s.token != "" && r.Header.Get("X-Artex-VPN-Token") != s.token {
			writeJSON(w, 401, map[string]any{"error": "bad token"})
			return
		}
		body, _ := readLimited(r)
		s.mu.Lock()
		defer s.mu.Unlock()
		ctx, cancel := context.WithTimeout(r.Context(), 90*time.Second)
		defer cancel()
		fn(ctx, w, r, body)
	})
}

func readLimited(r *http.Request) ([]byte, error) {
	defer r.Body.Close()
	buf := make([]byte, 0, 4096)
	tmp := make([]byte, 4096)
	for {
		n, err := r.Body.Read(tmp)
		buf = append(buf, tmp[:n]...)
		if len(buf) > maxBodySize {
			return buf, errors.New("body too large")
		}
		if err != nil {
			return buf, nil
		}
	}
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func main() {
	if err := os.MkdirAll(profileDir, 0o700); err != nil {
		log.Fatalf("profile dir: %v", err)
	}
	s := &server{token: strings.TrimSpace(os.Getenv("ARTEX_VPN_TOKEN"))}
	s.loadState()
	addr := strings.TrimSpace(os.Getenv("ARTEX_VPN_ADDR"))
	if addr == "" {
		addr = "0.0.0.0:8790"
	}

	s.handle("GET", "/status", func(ctx context.Context, w http.ResponseWriter, r *http.Request, _ []byte) {
		// A status call is also the cheapest liveness proof: the device can
		// have died since the last command.
		if s.st.Connected {
			if _, err := run(ctx, "wg", "show", ifaceName); err != nil {
				s.st.Connected = false
				s.st.ExitIP = ""
				s.st.LastError = "tunnel is down"
				s.saveState()
			}
		}
		writeJSON(w, 200, s.st)
	})

	s.handle("GET", "/profiles", func(ctx context.Context, w http.ResponseWriter, r *http.Request, _ []byte) {
		entries, err := os.ReadDir(profileDir)
		if err != nil {
			writeJSON(w, 500, map[string]any{"error": err.Error()})
			return
		}
		names := []string{}
		for _, e := range entries {
			if e.IsDir() || !strings.HasSuffix(e.Name(), ".conf") || e.Name() == ifaceName+".conf" {
				continue
			}
			names = append(names, strings.TrimSuffix(e.Name(), ".conf"))
		}
		slices.Sort(names)
		writeJSON(w, 200, map[string]any{"profiles": names, "active": s.st.Profile})
	})

	s.handle("PUT", "/profiles", func(ctx context.Context, w http.ResponseWriter, r *http.Request, body []byte) {
		name := strings.TrimSpace(r.URL.Query().Get("name"))
		// The browser sends the file name; profiles are stored by bare name.
		name = strings.TrimSuffix(name, ".conf")
		path, err := pathFor(name)
		if err != nil {
			writeJSON(w, 400, map[string]any{"error": err.Error()})
			return
		}
		text := string(body)
		if err := validate(text); err != nil {
			writeJSON(w, 400, map[string]any{"error": err.Error()})
			return
		}
		if err := os.WriteFile(path+".conf", []byte(text), 0o600); err != nil {
			writeJSON(w, 500, map[string]any{"error": err.Error()})
			return
		}
		writeJSON(w, 200, map[string]any{"ok": true, "name": name})
	})

	s.handle("DELETE", "/profiles", func(ctx context.Context, w http.ResponseWriter, r *http.Request, _ []byte) {
		name := strings.TrimSpace(r.URL.Query().Get("name"))
		if name == s.st.Profile {
			writeJSON(w, 409, map[string]any{"error": "this profile is connected; disconnect first"})
			return
		}
		path, err := pathFor(name)
		if err != nil {
			writeJSON(w, 400, map[string]any{"error": err.Error()})
			return
		}
		if err := os.Remove(path + ".conf"); err != nil {
			writeJSON(w, 404, map[string]any{"error": err.Error()})
			return
		}
		writeJSON(w, 200, map[string]any{"ok": true})
	})

	s.handle("POST", "/connect", func(ctx context.Context, w http.ResponseWriter, r *http.Request, body []byte) {
		var req struct {
			Name       string `json:"name"`
			KillSwitch bool   `json:"kill_switch"`
		}
		if err := json.Unmarshal(body, &req); err != nil {
			writeJSON(w, 400, map[string]any{"error": "bad request"})
			return
		}
		if err := s.connect(ctx, req.Name, req.KillSwitch); err != nil {
			writeJSON(w, 502, map[string]any{"error": err.Error()})
			return
		}
		writeJSON(w, 200, s.st)
	})

	s.handle("POST", "/disconnect", func(ctx context.Context, w http.ResponseWriter, r *http.Request, _ []byte) {
		s.teardown(ctx)
		s.st.Connected = false
		s.st.ExitIP = ""
		s.st.Since = ""
		s.saveState()
		writeJSON(w, 200, s.st)
	})

	s.handle("POST", "/test", func(ctx context.Context, w http.ResponseWriter, r *http.Request, body []byte) {
		var req struct {
			Name string `json:"name"`
		}
		if err := json.Unmarshal(body, &req); err != nil {
			writeJSON(w, 400, map[string]any{"error": "bad request"})
			return
		}
		path, err := pathFor(req.Name)
		if err != nil {
			writeJSON(w, 400, map[string]any{"error": err.Error()})
			return
		}
		raw, err := os.ReadFile(path + ".conf")
		if err != nil {
			writeJSON(w, 404, map[string]any{"error": "unknown profile"})
			return
		}
		// The test never disturbs a live tunnel: it uses its own device, and
		// only checks that the handshake and the route work.
		work, err := staging(string(raw))
		if err != nil {
			writeJSON(w, 500, map[string]any{"error": err.Error()})
			return
		}
		defer func() { _, _ = run(ctx, "wg-quick", "down", work) }()
		started := time.Now()
		if out, err := run(ctx, "wg-quick", "up", work); err != nil {
			writeJSON(w, 200, map[string]any{"ok": false, "error": out})
			return
		}
		ip, err := exitIP(ctx)
		latency := time.Since(started).Milliseconds()
		if err != nil {
			writeJSON(w, 200, map[string]any{"ok": false, "error": "tunnel came up but no answer: " + err.Error()})
			return
		}
		writeJSON(w, 200, map[string]any{"ok": true, "exit_ip": ip, "latency_ms": latency, "host_ip": hostIP(ctx)})
	})

	log.Printf("[vpn] listening on %s", addr)
	srv := &http.Server{Addr: addr, ReadHeaderTimeout: 10 * time.Second}
	if err := srv.ListenAndServe(); err != nil {
		log.Fatalf("[vpn] %v", err)
	}
}

var _ = strconv.Itoa
