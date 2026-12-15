// SPDX-License-Identifier: GPL-3.0-only

package main

import (
	"encoding/json"
	"strconv"
	"strings"
)

// Only a voice-enabled menu session with local Skydive sync may request a
// verified stop. No remote message is translated into a generic key or click.
type pocketVoice struct {
	enabled bool
	updates chan string
}

func stopID(s string) bool {
	id, err := strconv.ParseUint(s, 10, 32)
	return err == nil && id != 0 && strconv.FormatUint(id, 10) == s
}

// Accept only the Mac app's fixed vocabulary over the private control pipe.
func (v *pocketVoice) accept(line string) bool {
	if !v.enabled {
		return false
	}
	if line != "listening" {
		state, id, ok := strings.Cut(line, " ")
		if !ok || !stopID(id) || (state != "stopped" && state != "unknown") {
			return false
		}
	}
	select {
	case v.updates <- line:
		return true
	default:
		return false
	}
}

func listeningReply(line, pending string, speaking bool) string {
	state, id, _ := strings.Cut(line, " ")
	if state == "listening" {
		if !speaking || id != "" {
			return ""
		}
	} else if speaking || !stopID(id) || id != pending || (state != "stopped" && state != "unknown") {
		return ""
	}
	data, _ := json.Marshal(map[string]string{"type": "skydive", "state": state, "id": id})
	return string(data)
}
