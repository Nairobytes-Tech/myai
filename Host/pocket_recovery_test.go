// SPDX-License-Identifier: GPL-3.0-only

package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"
	"testing/synctest"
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

type simulatedCache func(*http.Request) (*http.Response, error)

func (f simulatedCache) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestLongSessionAndOfflineWait(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		input, panel := io.Pipe()
		defer input.Close()
		defer panel.Close()
		ctx, cancel, armed := watchPanel(input, &pocketVoice{}, nil)
		defer cancel()
		_, _ = io.WriteString(panel, "visible\n")
		<-armed
		time.Sleep(72 * time.Hour)
		if ctx.Err() != nil {
			t.Fatal("healthy session expired")
		}
		room, _ := newPocketRoom(true)
		key := b64.EncodeToString(make([]byte, 32))
		wake, _ := room.seal("wake", key)
		now := time.Now()
		polls := 0
		room.client.Transport = simulatedCache(func(req *http.Request) (*http.Response, error) {
			polls++
			body := pocketReply{}
			if polls == 1 {
				return nil, errors.New("offline")
			}
			if time.Since(now) >= 3*time.Hour {
				body.Box = wake
			}
			data, _ := json.Marshal(body)
			return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(string(data)))}, nil
		})
		recovery := pocketRecovery{room: room}
		next, err := recovery.wait(ctx)
		if err != nil || next == nil || time.Since(now) < 3*time.Hour || polls > 1100 {
			t.Fatal("expected backoff and recovery after a long outage")
		}
		panel.Close()
		synctest.Wait()
		if ctx.Err() == nil {
			t.Fatal("panel exit did not revoke session")
		}
	})
}

func TestCloseNoticeSurvivesSlowCache(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		room, _ := newPocketRoom(true)
		r := pocketRecovery{room: room}
		requests := 0
		var notice string
		room.client.Transport = simulatedCache(func(req *http.Request) (*http.Response, error) {
			requests++
			var payload map[string]string
			if json.NewDecoder(req.Body).Decode(&payload) != nil || payload["slot"] != "close" {
				t.Fatal("expected close")
			}
			if requests == 1 {
				return nil, errors.New("temporary outage")
			}
			time.Sleep(750 * time.Millisecond)
			if req.Context().Err() != nil {
				t.Fatal("notification canceled early")
			}
			notice = payload["box"]
			return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader("{}"))}, nil
		})
		r.end()
		if _, err := r.request(room, pocketReply{Closed: notice}); !errors.Is(err, errPhoneClosed) || requests != 2 {
			t.Fatal("close not delivered")
		}
	})
}
