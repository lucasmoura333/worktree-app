package main

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
)

// isWSL separa o WSL do Linux nativo: o kernel do WSL traz "microsoft" no
// release. Com kernel próprio o nome some, mas o wsl.exe ainda exporta
// WSL_DISTRO_NAME.
func isWSL() bool {
	if runtime.GOOS != "linux" {
		return false
	}
	if os.Getenv("WSL_DISTRO_NAME") != "" {
		return true
	}
	b, err := os.ReadFile(filepath.Join(procRoot, "sys", "kernel", "osrelease"))
	return err == nil && strings.Contains(strings.ToLower(string(b)), "microsoft")
}

// folderCommand monta o comando que abre p no gerenciador de arquivos: Explorer
// no Windows e no WSL (com o caminho convertido), xdg-open no Linux nativo.
func folderCommand(ctx context.Context, p string) (*exec.Cmd, error) {
	if runtime.GOOS != "linux" {
		return exec.Command("explorer.exe", p), nil
	}
	if isWSL() {
		converted, err := exec.CommandContext(ctx, "wslpath", "-w", p).Output()
		if err != nil {
			return nil, errors.New("não foi possível converter o caminho para Explorer")
		}
		return exec.Command("explorer.exe", strings.TrimSpace(string(converted))), nil
	}
	if _, err := exec.LookPath("xdg-open"); err != nil {
		return nil, errors.New("xdg-open não encontrado: instale o pacote xdg-utils para abrir pastas")
	}
	return exec.Command("xdg-open", p), nil
}
