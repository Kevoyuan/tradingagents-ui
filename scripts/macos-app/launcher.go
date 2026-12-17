package main

import (
	"os"
	"os/exec"
	"path/filepath"
)

func projectDirectory() (string, error) {
	executable, err := os.Executable()
	if err != nil {
		return "", err
	}
	executable, err = filepath.EvalSymlinks(executable)
	if err != nil {
		return "", err
	}
	for i := 0; i < 4; i++ {
		executable = filepath.Dir(executable)
	}
	return executable, nil
}

func showLaunchError() {
	_ = exec.Command(
		"/usr/bin/osascript",
		"-e",
		`display alert "TradingAgents UI could not start" message "Check ~/Library/Logs/tradingagents-ui/server.log for details." as critical`,
	).Run()
}

func main() {
	projectDir, err := projectDirectory()
	if err != nil {
		showLaunchError()
		return
	}
	// The shell owns server reuse, readiness and browser opening. No temporary
	// Terminal command, duplicate HTTP polling or artificial wait is needed.
	launch := exec.Command("/bin/bash", filepath.Join(projectDir, "scripts", "launch-local-webapp.sh"))
	launch.Dir = projectDir
	if err := launch.Run(); err != nil {
		showLaunchError()
	}
}
