package main

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// Uma worktree só conta como parada quando o commit e a criação são antigos.
func TestTouchedAt(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	runGit := func(args ...string) {
		t.Helper()
		if out, err := git(ctx, dir, args...); err != nil {
			t.Fatalf("git %v: %v\n%s", args, err, out)
		}
	}
	old := time.Now().AddDate(0, 0, -40).Truncate(time.Second)
	runGit("init", "-q")
	stamp := old.Format(time.RFC3339)
	t.Setenv("GIT_AUTHOR_DATE", stamp)
	t.Setenv("GIT_COMMITTER_DATE", stamp)
	runGit("-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "--allow-empty", "-m", "antigo")

	// Criada agora a partir de um commit antigo: não está parada.
	got := touchedAt(ctx, dir)
	if got == nil || time.Since(*got) > time.Hour {
		t.Fatalf("worktree nova: %v", got)
	}

	// Pasta mais velha que o commit: vale a data do commit.
	older := old.AddDate(0, 0, -5)
	if err := os.Chtimes(filepath.Join(dir, ".git"), older, older); err != nil {
		t.Fatal(err)
	}
	if got = touchedAt(ctx, dir); got == nil || !got.Equal(old) {
		t.Fatalf("queria %v, veio %v", old, got)
	}

	if got = touchedAt(ctx, filepath.Join(dir, "nao-existe")); got != nil {
		t.Fatalf("pasta ausente: %v", got)
	}
}
