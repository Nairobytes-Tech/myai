package main

import (
	"testing"
	"time"
)

func TestAdaptiveCadence(t *testing.T) {
	var c cadence
	done := make(chan struct{})
	changes := func() ([]byte, bool) { return []byte("frame"), true }
	if string(c.frame(done, changes)) != "frame" {
		t.Fatal("missing initial frame")
	}
	count := 0
	still := func() ([]byte, bool) { count++; return nil, true }
	if string(c.frame(done, still)) != "idle" || count > 24 || count == 0 {
		t.Fatal("idle frames", count)
	}
	if c.next.Sub(c.lastChange) < 3*time.Second {
		t.Fatal("early heartbeat")
	}
	if string(c.frame(done, changes)) != "frame" || c.next.Sub(c.lastChange) != time.Second/15 {
		t.Fatal("failed to resume")
	}
	close(done)
	if c.frame(done, still) != nil {
		t.Fatal("sent after close")
	}
}
