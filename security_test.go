package main

import (
	"archive/tar"
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

// Vetores do #29. Cada teste diz qual ameaça do SECURITY.md ele cobre.

// CSRF: toda rota que muda estado precisa do X-WT, não só as que já tinham teste.
func TestGuardRejectsEveryPostWithoutXWT(t *testing.T) {
	s := newServer(fixture(t))
	for _, path := range []string{
		"/api/plan", "/api/connections", "/api/terminal", "/api/snapshot",
		"/api/snapshot/restore", "/api/open", "/api/create", "/api/setup",
		"/api/remove", "/api/prune", "/api/fetch",
	} {
		req := httptest.NewRequest(http.MethodPost, path, strings.NewReader(`{}`))
		req.Host = "127.0.0.1:7777"
		w := httptest.NewRecorder()
		s.routes().ServeHTTP(w, req)
		if w.Code != http.StatusForbidden {
			t.Errorf("POST %s sem X-WT: status %d, queria 403", path, w.Code)
		}
	}
	// Outros métodos que mudam estado também passam pelo guard.
	for _, m := range []string{http.MethodPut, http.MethodDelete, http.MethodPatch} {
		req := httptest.NewRequest(m, "/api/create", nil)
		req.Host = "127.0.0.1:7777"
		w := httptest.NewRecorder()
		s.routes().ServeHTTP(w, req)
		if w.Code != http.StatusForbidden {
			t.Errorf("%s sem X-WT: status %d, queria 403", m, w.Code)
		}
	}
}

// DNS rebinding: só o endereço de escuta passa, em GET e em POST.
func TestGuardHostVariants(t *testing.T) {
	s := newServer(fixture(t))
	for _, host := range []string{
		"", "evil.example", "evil.example:7777", "192.168.1.5:7777",
		"127.0.0.1:9999", "localhost:9999", "127.0.0.1", "localhost",
		"127.0.0.1.evil.example:7777", "[::1]:7777", "0.0.0.0:7777",
	} {
		for _, path := range []string{"/", "/api/state"} {
			req := httptest.NewRequest(http.MethodGet, path, nil)
			req.Host = host
			w := httptest.NewRecorder()
			s.routes().ServeHTTP(w, req)
			if w.Code != http.StatusForbidden {
				t.Errorf("GET %s com Host %q: status %d, queria 403", path, host, w.Code)
			}
		}
		req := httptest.NewRequest(http.MethodPost, "/api/prune", strings.NewReader(`{}`))
		req.Host = host
		req.Header.Set("X-WT", "1")
		w := httptest.NewRecorder()
		s.routes().ServeHTTP(w, req)
		if w.Code != http.StatusForbidden {
			t.Errorf("POST com X-WT e Host %q: status %d, queria 403", host, w.Code)
		}
	}
	// Origin não conta: o X-WT é que barra outro site (ver SECURITY.md).
	req := httptest.NewRequest(http.MethodGet, "/api/state", nil)
	req.Host = "127.0.0.1:7777"
	req.Header.Set("Origin", "https://evil.example")
	w := httptest.NewRecorder()
	s.routes().ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Errorf("GET com Origin de fora: status %d (leitura local é permitida)", w.Code)
	}
}

// Argumentos: nome que o git leria como opção nunca vira worktree nem branch.
func TestCreateRefusesOptionLikeNames(t *testing.T) {
	cfg := fixture(t)
	cfg.StateDir = t.TempDir()
	s := newServer(cfg)
	before := scanState(context.Background(), cfg)

	bodies := []string{
		`{"feature":"-x","repos":[{"key":"app"}]}`,
		`{"feature":"--detach","repos":[{"key":"app"}]}`,
		`{"feature":"ok","repos":[{"key":"app","mode":"existing","branch":"--orphan"}]}`,
		`{"feature":"ok","repos":[{"key":"app","mode":"existing","branch":"-D"}]}`,
		`{"feature":"ok","repos":[{"key":"app","base":"--upload-pack=x"}]}`,
		`{"feature":"ok","repos":[{"key":"app","base":"-f"}]}`,
		`{"feature":"a/../b","repos":[{"key":"app"}]}`,
		`{"feature":"../fora","repos":[{"key":"app"}]}`,
	}
	for _, b := range bodies {
		w := apiCall(t, s, http.MethodPost, "/api/create", b)
		if ok, _ := ndjsonDone(t, w); ok {
			t.Errorf("create aceitou %s", b)
		}
	}
	after := scanState(context.Background(), cfg)
	if len(after.Features) != len(before.Features) {
		t.Fatalf("recusas deixaram worktrees: antes %d, depois %d", len(before.Features), len(after.Features))
	}
	if _, err := os.Stat(filepath.Join(cfg.Root, "fora")); err == nil {
		t.Fatal("create saiu do root")
	}
}

// Remoção: nome de feature manipulado não alcança nada fora do root.
func TestRemoveRefusesFeatureOutsideRoot(t *testing.T) {
	cfg := fixture(t)
	cfg.StateDir = t.TempDir()
	s := newServer(cfg)
	outside := filepath.Join(filepath.Dir(cfg.Root), "alvo")
	if err := os.MkdirAll(outside, 0o755); err != nil {
		t.Fatal(err)
	}
	write(t, filepath.Join(outside, "importante.txt"), "x\n")
	for _, f := range []string{"../alvo", "..", "/", outside, "-f"} {
		body := `{"feature":` + jsonQuote(f) + `,"force":true,"skipSnapshot":true}`
		w := apiCall(t, s, http.MethodPost, "/api/remove", body)
		if ok, _ := ndjsonDone(t, w); ok {
			t.Errorf("remove aceitou feature %q", f)
		}
	}
	if !exists(filepath.Join(outside, "importante.txt")) {
		t.Fatal("remoção alcançou uma pasta fora do root")
	}
	if !exists(cfg.mainPath(cfg.repo("app"))) {
		t.Fatal("o main sumiu")
	}
}

// Symlink: o snapshot guarda o link como link e nunca o conteúdo de fora da worktree.
func TestSnapshotDoesNotFollowSymlinkOut(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("symlink exige privilégio no Windows")
	}
	cfg := fixture(t)
	cfg.StateDir = t.TempDir()
	wt := createForSnapshot(t, cfg, "link")
	write(t, filepath.Join(wt.Path, "dentro.txt"), "dentro\n")

	outside := t.TempDir()
	write(t, filepath.Join(outside, "segredo.txt"), "CONTEUDO-DE-FORA\n")
	if err := os.Symlink(outside, filepath.Join(wt.Path, "saida")); err != nil {
		t.Fatal(err)
	}
	s := newServer(cfg)
	body := `{"repo":"app","path":` + jsonQuote(wt.Path) + `}`
	if ok, errs := ndjsonDone(t, apiCall(t, s, http.MethodPost, "/api/snapshot", body)); !ok {
		t.Fatalf("snapshot falhou: %v", errs)
	}
	checked, sawInside := 0, false
	_ = filepath.WalkDir(cfg.StateDir, func(p string, d os.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return nil
		}
		raw, _ := os.ReadFile(p)
		checked++
		sawInside = sawInside || strings.Contains(string(raw), "dentro.txt")
		if strings.Contains(string(raw), "CONTEUDO-DE-FORA") {
			t.Errorf("%s contém dados de fora da worktree", p)
		}
		if strings.HasSuffix(p, ".tar.gz") || strings.HasSuffix(p, ".tgz") {
			out, err := exec.Command("tar", "-xzOf", p).Output()
			if err == nil && strings.Contains(string(out), "CONTEUDO-DE-FORA") {
				t.Errorf("%s seguiu o symlink para fora", p)
			}
		}
		return nil
	})
	if checked == 0 {
		t.Fatal("snapshot não gravou nada em StateDir")
	}
	if !sawInside {
		t.Fatal("o snapshot não guardou dentro.txt; o teste não verificou nada")
	}
}

// Exposição: o estado devolvido ao navegador não carrega ambiente nem segredos copiados.
func TestStateDoesNotLeakEnvOrSecrets(t *testing.T) {
	cfg := fixture(t)
	cfg.StateDir = t.TempDir()
	t.Setenv("WT_TEST_SEGREDO", "valor-do-ambiente-nao-pode-vazar")
	createForSnapshot(t, cfg, "expoe")
	s := newServer(cfg)
	for _, path := range []string{"/api/state", "/api/diagnostico", "/api/agents", "/api/branches?repo=app"} {
		w := apiCall(t, s, http.MethodGet, path, "")
		body := w.Body.String()
		for _, secret := range []string{"valor-do-ambiente-nao-pode-vazar", "nao-e-real", "FAKE_SECRET"} {
			if strings.Contains(body, secret) {
				t.Errorf("%s expôs %q", path, secret)
			}
		}
	}
}

// Permissões: o que o app grava em StateDir só o dono lê (Unix).
func TestStateFilesArePrivate(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("modos Unix não se aplicam ao Windows")
	}
	cfg := fixture(t)
	cfg.StateDir = filepath.Join(t.TempDir(), "estado")
	wt := createForSnapshot(t, cfg, "privado")
	write(t, filepath.Join(wt.Path, "sujo.txt"), "x\n")
	s := newServer(cfg)
	if ok, errs := ndjsonDone(t, apiCall(t, s, http.MethodPost, "/api/snapshot", `{"repo":"app","path":`+jsonQuote(wt.Path)+`}`)); !ok {
		t.Fatalf("snapshot falhou: %v", errs)
	}
	if err := appendOp(cfg, opRecord{ID: "t1", Op: "teste", Start: time.Now()}); err != nil {
		t.Fatalf("appendOp: %v", err)
	}
	n := 0
	err := filepath.WalkDir(cfg.StateDir, func(p string, d os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		info, err := d.Info()
		if err != nil {
			return err
		}
		n++
		if info.Mode().Perm()&0o077 != 0 {
			t.Errorf("%s com modo %v: grupo/outros têm acesso", p, info.Mode().Perm())
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if n < 3 {
		t.Fatalf("poucos arquivos em StateDir (%d); o teste não verificou nada", n)
	}
}

func writeTar(t *testing.T, hs ...*tar.Header) string {
	t.Helper()
	p := filepath.Join(t.TempDir(), "untracked.tar")
	f, err := os.Create(p)
	if err != nil {
		t.Fatal(err)
	}
	tw := tar.NewWriter(f)
	for _, h := range hs {
		if h.Typeflag == tar.TypeReg {
			h.Size = 1
		}
		if err := tw.WriteHeader(h); err != nil {
			t.Fatal(err)
		}
		if h.Typeflag == tar.TypeReg {
			if _, err := tw.Write([]byte("x")); err != nil {
				t.Fatal(err)
			}
		}
	}
	if err := errors.Join(tw.Close(), f.Close()); err != nil {
		t.Fatal(err)
	}
	return p
}

// Restauração: um tar com link (simbólico ou duro) ou caminho de fuga é recusado inteiro,
// antes de escrever qualquer coisa. Cobre "caminho manipulado ... restaurar" do #29.
func TestRestoreRejectsLinkAndEscapeEntries(t *testing.T) {
	cases := map[string]*tar.Header{
		"symlink":   {Name: "saida", Typeflag: tar.TypeSymlink, Linkname: "/etc", Mode: 0o777},
		"hardlink":  {Name: "duro", Typeflag: tar.TypeLink, Linkname: "/etc/passwd", Mode: 0o644},
		"traversal": {Name: "../fora.txt", Typeflag: tar.TypeReg, Mode: 0o644},
		"absoluto":  {Name: "/tmp/fora.txt", Typeflag: tar.TypeReg, Mode: 0o644},
		"dotgit":    {Name: "sub/.git/config", Typeflag: tar.TypeReg, Mode: 0o644},
	}
	for name, h := range cases {
		t.Run(name, func(t *testing.T) {
			root := t.TempDir()
			// Um arquivo inocente antes da entrada ruim: nada pode ter sido escrito.
			p := writeTar(t, &tar.Header{Name: "ok.txt", Typeflag: tar.TypeReg, Mode: 0o644}, h)
			if err := validateTar(p, root); err == nil {
				t.Fatal("validateTar aceitou a entrada")
			}
			if exists(filepath.Join(root, "ok.txt")) {
				t.Fatal("a validação escreveu na worktree")
			}
		})
	}
}

// Restauração por cima de um link já existente na worktree (symlink no Linux,
// junction no Windows): o pai é link, então a extração poderia sair da worktree.
func TestRestoreRefusesLinkedParent(t *testing.T) {
	root, outside := t.TempDir(), t.TempDir()
	link := filepath.Join(root, "saida")
	if runtime.GOOS == "windows" {
		run(t, root, "cmd", "/c", "mklink", "/J", link, outside)
	} else if err := os.Symlink(outside, link); err != nil {
		t.Fatal(err)
	}
	p := writeTar(t, &tar.Header{Name: "saida/pego.txt", Typeflag: tar.TypeReg, Mode: 0o644})
	if err := validateTar(p, root); err == nil || !strings.Contains(err.Error(), "link") {
		t.Fatalf("deveria recusar pai que é link: %v", err)
	}
	if exists(filepath.Join(outside, "pego.txt")) {
		t.Fatal("a restauração escreveu fora da worktree")
	}
}
