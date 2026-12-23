package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

const (
	nativeKernel = "7.3.8-1-cachyos\n"
	wslKernel    = "5.15.167.4-microsoft-standard-WSL2\n"
)

// fakeSystem simula o kernel e a distro vistos pelo isWSL.
func fakeSystem(t *testing.T, osrelease, distro string) {
	t.Helper()
	if runtime.GOOS != "linux" {
		t.Skip("WSL e Linux nativo só se distinguem no Linux")
	}
	proc := t.TempDir()
	write(t, filepath.Join(proc, "sys", "kernel", "osrelease"), osrelease)
	old := procRoot
	procRoot = proc
	t.Cleanup(func() { procRoot = old })
	t.Setenv("WSL_DISTRO_NAME", distro)
}

// fakeBins deixa no PATH só os comandos dados (nome -> corpo do script sh).
func fakeBins(t *testing.T, bins map[string]string) {
	t.Helper()
	dir := t.TempDir()
	for name, body := range bins {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("#!/bin/sh\n"+body+"\n"), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	t.Setenv("PATH", dir)
}

func openFolder(t *testing.T, s *server, path string) *httptest.ResponseRecorder {
	t.Helper()
	return apiCall(t, s, http.MethodPost, "/api/open", jsonBody(t, map[string]string{"path": path, "with": "explorer"}))
}

// waitFile espera o comando, que roda solto, gravar o que recebeu.
func waitFile(t *testing.T, p string) string {
	t.Helper()
	for end := time.Now().Add(5 * time.Second); time.Now().Before(end); time.Sleep(10 * time.Millisecond) {
		if b, err := os.ReadFile(p); err == nil && strings.HasSuffix(string(b), "\n") {
			return strings.TrimSuffix(string(b), "\n")
		}
	}
	t.Fatalf("%s não foi gravado", filepath.Base(p))
	return ""
}

func TestIsWSL(t *testing.T) {
	for _, c := range []struct {
		name, osrelease, distro string
		want                    bool
	}{
		{"linux nativo", nativeKernel, "", false},
		{"WSL2", wslKernel, "Ubuntu-24.04", true},
		{"WSL1", "4.4.0-19041-Microsoft\n", "", true},
		{"WSL sem as variáveis (serviço)", wslKernel, "", true},
		{"WSL com kernel próprio", "6.6.0-meu\n", "Ubuntu-24.04", true},
	} {
		t.Run(c.name, func(t *testing.T) {
			fakeSystem(t, c.osrelease, c.distro)
			if got := isWSL(); got != c.want {
				t.Fatalf("isWSL() = %v, esperado %v", got, c.want)
			}
		})
	}
}

func TestOpenFolderNativeLinux(t *testing.T) {
	fakeSystem(t, nativeKernel, "")
	cfg := fixture(t)
	s := newServer(cfg)
	dir := filepath.Join(cfg.Root, "acme-app", "dev")
	out := t.TempDir()

	fakeBins(t, map[string]string{
		"xdg-open":     `printf '%s\n' "$#:$1" > '` + out + `/xdg'`,
		"wslpath":      `echo chamado > '` + out + `/wslpath'`,
		"explorer.exe": `echo chamado > '` + out + `/explorer'`,
	})
	if w := openFolder(t, s, dir); w.Code != http.StatusOK {
		t.Fatalf("abrir pasta: %d %s", w.Code, w.Body)
	}
	if got := waitFile(t, filepath.Join(out, "xdg")); got != "1:"+dir {
		t.Fatalf("xdg-open recebeu %q", got)
	}
	if exists(filepath.Join(out, "wslpath")) || exists(filepath.Join(out, "explorer")) {
		t.Fatal("o Linux nativo não deveria chamar wslpath nem explorer.exe")
	}

	fakeBins(t, nil)
	if w := openFolder(t, s, dir); w.Code != http.StatusInternalServerError || !strings.Contains(w.Body.String(), "xdg-utils") {
		t.Fatalf("sem xdg-open: %d %s", w.Code, w.Body)
	}
}

func TestOpenFolderWSL(t *testing.T) {
	fakeSystem(t, wslKernel, "Ubuntu-24.04")
	cfg := fixture(t)
	s := newServer(cfg)
	dir := filepath.Join(cfg.Root, "acme-app", "dev")
	out := t.TempDir()

	bins := map[string]string{
		"wslpath":      `printf '%s\n' "$1 $2" > '` + out + `/wslpath'; printf '%s\n' '\\wsl.localhost\Ubuntu-24.04\dev'`,
		"explorer.exe": `printf '%s\n' "$#:$1" > '` + out + `/explorer'`,
		"xdg-open":     `echo chamado > '` + out + `/xdg'`,
	}
	fakeBins(t, bins)
	if w := openFolder(t, s, dir); w.Code != http.StatusOK {
		t.Fatalf("abrir pasta: %d %s", w.Code, w.Body)
	}
	if got := waitFile(t, filepath.Join(out, "explorer")); got != `1:\\wsl.localhost\Ubuntu-24.04\dev` {
		t.Fatalf("explorer.exe recebeu %q", got)
	}
	if got := waitFile(t, filepath.Join(out, "wslpath")); got != "-w "+dir {
		t.Fatalf("wslpath recebeu %q", got)
	}
	if exists(filepath.Join(out, "xdg")) {
		t.Fatal("o WSL não deveria chamar xdg-open")
	}

	bins["wslpath"] = "exit 1"
	fakeBins(t, bins)
	if w := openFolder(t, s, dir); w.Code != http.StatusInternalServerError {
		t.Fatalf("wslpath com erro: %d %s", w.Code, w.Body)
	}
}

func TestFolderCommandWindows(t *testing.T) {
	if runtime.GOOS != "windows" {
		t.Skip("o Explorer direto, sem conversão, é só no Windows")
	}
	p := `C:\repos\app dev`
	cmd, err := folderCommand(t.Context(), p)
	if err != nil {
		t.Fatal(err)
	}
	if len(cmd.Args) != 2 || cmd.Args[0] != "explorer.exe" || cmd.Args[1] != p {
		t.Fatalf("argv: %q", cmd.Args)
	}
}
