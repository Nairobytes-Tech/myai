// SPDX-License-Identifier: GPL-3.0-only

package main

import (
	"strings"
	"testing"
)

func TestListeningControl(t *testing.T) {
	v := &pocketVoice{updates: make(chan string, 2)}
	if v.accept("listening") || v.accept("stopped 1") {
		t.Fatal("disabled control accepted")
	}
	v.enabled = true
	for _, line := range []string{"", "turn-on 1", "listening 123", "click 3", "stopped", "stopped 0", "stopped -1", "stopped 03", "unknown 1234 extra", "stopped 4294967296", "stopped 2\nvisible"} {
		if v.accept(line) {
			t.Fatal("unexpected command", line)
		}
	}
	if !v.accept("listening") || !v.accept("stopped 34") {
		t.Fatal("rejected feedback")
	}
	if listeningReply(<-v.updates, "34", false) != "" {
		t.Fatal("stale listening reply")
	}
	result := <-v.updates
	if listeningReply(result, "35", false) != "" || listeningReply(result, "34", true) != "" {
		t.Fatal("stale stop reply")
	}
	if !strings.Contains(listeningReply(result, "34", false), "stopped") || !strings.Contains(listeningReply("unknown 34", "34", false), "unknown") {
		t.Fatal("incorrect stop reply")
	}
}
