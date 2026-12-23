package main

import (
	"io/fs"
	"net/http"
	"strings"
	"time"
)

// Demo data never goes through scanState or syncVault, and has no mutation routes.
func demoHandler(cfg *Config) http.Handler {
	mux := http.NewServeMux()
	sub, _ := fs.Sub(webFS, "web")
	mux.Handle("GET /", http.FileServerFS(sub))
	mux.HandleFunc("GET /api/state", func(w http.ResponseWriter, r *http.Request) { writeJSON(w, demoState()) })
	mux.HandleFunc("GET /api/diagnostico", func(w http.ResponseWriter, r *http.Request) { writeJSON(w, demoDiagnostics()) })
	mux.HandleFunc("GET /api/agents", func(w http.ResponseWriter, r *http.Request) { writeJSON(w, demoAgents()) })
	mux.HandleFunc("POST /api/", func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "Prévia visual: operação desativada", http.StatusForbidden)
	})
	return newServer(cfg).guard(mux)
}
func demoState() *State {
	st := &State{Demo: true, Root: "Prévia visual", Vault: "Obsidian Vault", VaultScope: strings.TrimSuffix(docScope, "/"), Repos: []RepoState{{Key: "app", Dir: "acme-app", Main: "dev", Base: "origin/dev"}, {Key: "api", Dir: "acme-api", Main: "dev", Base: "origin/dev"}, {Key: "security", Dir: "acme-security", Main: "dev", Base: "origin/dev"}}, Features: []FeatureState{}, Stale: []WorktreeInfo{}, Archived: []WorktreeInfo{}}
	samples := []struct {
		feature, repo, branch, front, sp string
		dirty, behind, port              int
		unpushed, idleDays               int
		missing                          []string
	}{
		{feature: "checkout-novo", repo: "app", branch: "dev.checkout-novo.consolidado", front: "checkout", sp: "2026-11-10-checkout-novo", dirty: 2, behind: 3, port: 5183},
		{feature: "webhook-retry", repo: "api", branch: "dev.webhook-retry", front: "notificacoes", dirty: 1, port: 5185, missing: []string{".env"}},
		{feature: "cupom-frete", repo: "api", branch: "dev.cupom-frete", front: "checkout", port: 5187, unpushed: 2},
		{feature: "menu-lateral", repo: "app", branch: "dev.menu-lateral", front: "checkout", sp: "2026-11-09-menu-lateral", port: 5184},
		{feature: "busca-global", repo: "app", branch: "dev.busca-global", front: "catalogo", dirty: 4, port: 5186},
		{feature: "auditoria-login", repo: "security", branch: "dev.auditoria-login", front: "seguranca", sp: "2026-11-11-auditoria-login"},
		{feature: "relatorio-vendas", repo: "api", branch: "dev.relatorio-vendas", front: "catalogo", port: 5188},
		{feature: "tema-escuro", repo: "app", branch: "dev.tema-escuro", front: "catalogo", port: 5189, idleDays: 32},
	}
	for _, sample := range samples {
		touched := time.Now().Add(-2*time.Hour).AddDate(0, 0, -sample.idleDays)
		wt := WorktreeInfo{Feature: sample.feature, Repo: sample.repo, RepoDir: "acme-" + sample.repo, Folder: sample.feature, Path: "/exemplo/" + sample.feature, Branch: sample.branch, Head: "1a2b3c4d5", Upstream: "origin/dev", Dirty: sample.dirty, Behind: sample.behind, Ahead: sample.unpushed, Unpushed: sample.unpushed, Port: sample.port, TouchedAt: &touched, MissingFiles: append([]string{}, sample.missing...), MissingDeps: []string{}, LinkedDeps: []string{}, Connection: &Connection{Note: vaultFolder + "/" + safeNoteName(sample.feature, sample.repo), Front: "[[" + docScope + "docs/kanbans/" + sample.front + "]]", UpdatedAt: time.Now().Format(time.RFC3339)}}
		if sample.sp != "" {
			wt.Connection.LastSavepoint = "[[" + docScope + "docs/savepoints/" + sample.sp + "]]"
		}
		st.Features = append(st.Features, FeatureState{Name: sample.feature, Worktrees: []WorktreeInfo{wt}, Workspaces: []string{sample.feature + ".code-workspace"}})
	}
	old := st.Features[0].Worktrees[0]
	old.Feature = "checkout-poc"
	old.Path = "/exemplo/checkout-poc"
	old.Branch = "dev.checkout-poc"
	old.Dirty = 0
	old.Connection = &Connection{Note: vaultFolder + "/checkout-poc--app", Front: "[[" + docScope + "docs/kanbans/notificacoes]]", UpdatedAt: time.Now().AddDate(0, 0, -2).Format(time.RFC3339)}
	st.Archived = append(st.Archived, old)
	return st
}

// demoAgents mostra um agente em cada estado que muda o desenho da tela.
func demoAgents() AgentsState {
	now := time.Now()
	agent := func(name, feature, repo, state string, min int) AgentInfo {
		since := now.Add(-time.Duration(min) * time.Minute)
		return AgentInfo{AgentRecord: AgentRecord{Agent: name, Session: "exemplo-" + feature, State: state, Since: since, TS: now}, Repo: repo, Feature: feature, Folder: feature, Path: "/exemplo/" + feature, Alive: true}
	}
	return AgentsState{
		Agents: []AgentInfo{
			agent("claude", "checkout-novo", "app", "waiting", 4),
			agent("codex", "menu-lateral", "app", "working", 12),
			agent("claude", "auditoria-login", "security", "done", 25),
		},
		Counts:    AgentCounts{Waiting: 1, Working: 1, Done: 1},
		Resumable: map[string][]string{},
	}
}
