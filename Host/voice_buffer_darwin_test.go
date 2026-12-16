// SPDX-License-Identifier: GPL-3.0-only

package main

import (
	"os/exec"
	"path/filepath"
	"testing"
)

func TestMacVoiceBuffer(t *testing.T) {
	binary := filepath.Join(t.TempDir(), "voice-buffer-test")
	if out, err := exec.Command("cc", "-std=c11", "-Wall", "-Wextra", "-Werror", "testdata/voice_buffer.c", "-o", binary).CombinedOutput(); err != nil {
		t.Fatalf("build: %v: %s", err, out)
	}
	if out, err := exec.Command(binary).CombinedOutput(); err != nil {
		t.Fatalf("playback: %v: %s", err, out)
	}
}
