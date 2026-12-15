package main

import (
	"context"
	"errors"
	"testing"
	"time"
)

func TestRecoveryRequiresAuthenticatedFreshRequest(t *testing.T) {
	current, _ := newPocketRoom(true)
	other, _ := newPocketRoom(true)
	secret := b64.EncodeToString(make([]byte, 32))
	valid, _ := current.seal("wake", secret)
	stale, _ := other.seal("wake", secret)
	wrongSlot, _ := current.seal("offer", secret)
	malformed, _ := current.seal("wake", "bad")
	r := &pocketRecovery{room: current}
	for _, box := range []string{stale, wrongSlot, malformed, "!", ""} {
		if attempt, err := r.request(current, pocketReply{Box: box}); attempt != nil || err != nil {
			t.Fatal("accepted invalid wake")
		}
	}
	attempt, err := r.request(current, pocketReply{Box: valid})
	if err != nil || attempt == nil || attempt.id != roomForKey(current.origin, make([]byte, 32)).id {
		t.Fatal("wrong room")
	}
	repeat, _ := current.seal("wake", secret)
	if next, _ := r.request(current, pocketReply{Box: repeat}); next != nil {
		t.Fatal("reused attempt")
	}
	closed, _ := current.seal("close", "end")
	if _, err := r.request(current, pocketReply{Closed: closed, Box: valid}); !errors.Is(err, errPhoneClosed) {
		t.Fatal("ignored close")
	}
	if _, err := r.request(other, pocketReply{Closed: closed}); err != nil {
		t.Fatal("accepted stale close")
	}
}

func TestRevokeWhileWaiting(t *testing.T) {
	room, _ := newPocketRoom(true)
	recovery := pocketRecovery{room: room}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	start := time.Now()
	if _, err := recovery.wait(ctx); !errors.Is(err, context.Canceled) || time.Since(start) > time.Second {
		t.Fatal("could not cancel")
	}
}
