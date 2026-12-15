package main

import "time"

type remoteMedia interface {
	encode([]byte) ([]byte, bool)
	decode([]byte) []byte
	reset()
	close()
}

// Keep one frame request outstanding. Sample rapidly after changes, then
// back off without sending duplicates. A tiny heartbeat keeps both deadlines alive.
type cadence struct{ lastChange, next time.Time }

func (s *cadence) frame(done <-chan struct{}, capture func() ([]byte, bool)) []byte {
	deadline := time.Now().Add(3 * time.Second)
	for {
		if wait := time.Until(s.next); wait > 0 {
			select {
			case <-done:
				return nil
			case <-time.After(wait):
			}
		}
		now := time.Now()
		b, ok := capture()
		if !ok {
			return nil
		}
		if len(b) > 0 {
			s.lastChange = now
		}
		period := time.Second / 15
		if now.Sub(s.lastChange) > time.Second {
			period = time.Second / 4
		} else if now.Sub(s.lastChange) > 350*time.Millisecond {
			period = time.Second / 8
		}
		s.next = now.Add(period)
		if len(b) > 0 {
			return b
		}
		if now.After(deadline) {
			return []byte("idle")
		}
	}
}
