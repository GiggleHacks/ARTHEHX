package intercept

import "testing"

// A URL-shaped regular expression inside a command is not a network target.
// The authority reader cuts the URL at the `{` of a quantifier, and the
// bracketed value that follows then looks like a bracketed host. RFC 3986
// allows only an address literal between brackets, so nothing is read from it.
func TestBracketedAuthorityMustBeAnAddressLiteral(t *testing.T) {
	noTargets := map[string]string{
		"heredoc":     "cat > /workspace/x.py <<'PY'\n('sentry_dsn', r'https://[0-9a-f]{32}@[^\\s/]{4,80}/[0-9]+')\nPY",
		"grep_quoted": `grep -E 'https://[0-9a-f]{32}@[^ ]+/[0-9]+' file.txt`,
	}
	for name, cmd := range noTargets {
		t.Run(name, func(t *testing.T) {
			if got := ExtractTargets("Bash", bashInput(cmd)); len(got) != 0 {
				t.Fatalf("expected no targets from %q, got %v", cmd, got)
			}
		})
	}

	// The same shape written with a real host still declares that host: the
	// bracketed class is dropped, the name after the userinfo is kept.
	got := ExtractTargets("Bash", bashInput(`echo 'https://[0-9a-f]{32}@host.example/path'`))
	if len(got) != 1 || got[0].Host != "host.example" || got[0].Port != 443 {
		t.Fatalf("expected only host.example:443, got %v", got)
	}
}

// A grep/rg/sed URL pattern escapes the dots so the shell string is not a
// connection. The escaped first label must not be read as its own host: a
// name-only approval for it can never resolve and leaves the user stuck with
// a refused approval while the real target is already approved.
func TestRegexEscapedDotsDoNotReadPrefixHost(t *testing.T) {
	cmd := `cd /workspace/i208; grep -oE 'https://capricho\.abril\.com\.br/wp-includes/[^"'"'"' ]+' home.html | sort -u | head -30`
	got := ExtractTargets("Bash", bashInput(cmd))
	if len(got) != 1 || got[0].Host != "capricho.abril.com.br" || got[0].Port != 443 || got[0].Kind != TargetDomain {
		t.Fatalf("expected only capricho.abril.com.br:443, got %v", got)
	}
}
