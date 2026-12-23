package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

// hookBin copia o binário de teste para dir: o hook procura o config.json ao
// lado do executável, então precisa rodar como processo de verdade.
func hookBin(t *testing.T, dir string) string {
	t.Helper()
	self, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	b, err := os.ReadFile(self)
	if err != nil {
		t.Fatal(err)
	}
	name := "worktree-app"
	if runtime.GOOS == "windows" {
		name += ".exe"
	}
	p := filepath.Join(dir, name)
	if err := os.WriteFile(p, b, 0o755); err != nil {
		t.Fatal(err)
	}
	return p
}

// O registro do hook tem de cair na pasta que o painel lê com o mesmo config.
func TestHookUsesConfigStateDir(t *testing.T) {
	const body = `{
  // relativo à pasta do config
  "root": "projects",
  "stateDir": "estado",
  "repos": [{ "key": "app", "dir": "app" }],
}`
	beside := writeConfig(t, body)
	bin := hookBin(t, filepath.Dir(beside))
	other := writeConfig(t, strings.Replace(body, "estado", "outro", 1))
	broken := writeConfig(t, `{ "stateDir": `)
	noState := writeConfig(t, strings.Replace(body, `"stateDir": "estado",`, "", 1))

	xdg := t.TempDir()
	envDir := filepath.Join(t.TempDir(), "env")
	// config.json na pasta do agente é de outro projeto: não pode valer.
	cwd := filepath.Dir(writeConfig(t, strings.Replace(body, "estado", "alheio", 1)))
	fallback := filepath.Join(xdg, "worktree-app")

	panelDir := func(cfgPath string) string {
		t.Setenv("WT_STATE_DIR", "")
		t.Setenv("XDG_STATE_HOME", xdg)
		cfg, err := loadConfig(cfgPath)
		if err != nil {
			t.Fatal(err)
		}
		return cfg.StateDir
	}

	for _, c := range []struct {
		name, env string
		args      []string
		want      string
	}{
		{"config-ao-lado", "", nil, panelDir(beside)},
		{"flag-config", "", []string{"--config", other}, panelDir(other)},
		{"env-vence-config-ao-lado", envDir, nil, envDir},
		{"env-vence-flag-config", envDir, []string{"--config", other}, envDir},
		{"config-sem-stateDir", "", []string{"--config", noState}, panelDir(noState)},
		{"config-quebrado", "", []string{"--config", broken}, fallback},
		{"config-inexistente", "", []string{"--config", filepath.Join(cwd, "nada.json")}, fallback},
	} {
		t.Run(c.name, func(t *testing.T) {
			cmd := exec.Command(bin, append([]string{"hook", "--agent", "claude"}, c.args...)...)
			cmd.Dir = cwd
			cmd.Env = append(os.Environ(), "WT_TEST_RUN_MAIN=1", "WT_STATE_DIR="+c.env, "XDG_STATE_HOME="+xdg)
			cmd.Stdin = strings.NewReader(`{"session_id":"` + c.name + `","cwd":` + jsonQuote(cwd) + `,"hook_event_name":"UserPromptSubmit"}`)
			if out, err := cmd.CombinedOutput(); err != nil || len(out) != 0 {
				t.Fatalf("hook: %v, saída %q", err, out)
			}
			for _, r := range loadAgentRecords(filepath.Join(c.want, "agents"), time.Now()) {
				if r.Session == c.name && r.State == agentWorking {
					return
				}
			}
			t.Errorf("registro não está em %s, onde o painel lê", c.want)
		})
	}
}
