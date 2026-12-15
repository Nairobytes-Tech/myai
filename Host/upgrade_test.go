package main

import (
	"bytes"
	"image/jpeg"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
	"relay.local/host/direct"
)

func TestUpgrade(t *testing.T) {
	for _, mode := range []string{"direct", "unanswered", "legacy"} {
		t.Run(mode, func(t *testing.T) {
			h := &Host{token: strings.Repeat("a", 43), demo: true}
			server := httptest.NewServer(h)
			defer server.Close()
			dial := func() *websocket.Conn {
				c, _, err := websocket.DefaultDialer.Dial("ws"+server.URL[4:]+"/session", http.Header{"Authorization": []string{"Bearer " + h.token}})
				if err != nil {
					t.Fatal(err)
				}
				c.SetReadDeadline(time.Now().Add(8 * time.Second))
				return c
			}
			c := dial()
			defer c.Close()
			if err := c.WriteJSON(Event{Op: "frame", RTC: mode != "legacy"}); err != nil {
				t.Fatal(err)
			}
			var offer string
			seen := false
			for !seen || (mode != "legacy" && offer == "") {
				k, b, err := c.ReadMessage()
				if err != nil {
					t.Fatal(err)
				}
				if k == 1 && bytes.HasPrefix(b, []byte("rtc-offer:")) {
					offer = string(b[len("rtc-offer:"):])
				} else if k == 2 {
					seen = true
				} else {
					t.Fatal("unexpected negotiation message")
				}
			}
			if mode == "direct" {
				phone, err := direct.New(false, true)
				if err != nil {
					t.Fatal(err)
				}
				defer phone.Close()
				answer, err := phone.Describe(offer)
				if err != nil {
					t.Fatal(err)
				}
				if err := c.WriteJSON(Event{Op: "rtc-answer", Text: answer}); err != nil {
					t.Fatal(err)
				}
				if !phone.Ready(5 * time.Second) {
					t.Fatal("ICE failed")
				}
				c.WriteJSON(Event{Op: "rtc-switch"})
				if _, msg, err := c.ReadMessage(); err != nil || string(msg) != "rtc-active" {
					t.Fatal("switch", err)
				}
				for round := 0; round < 2; round++ {
					b, err := phone.Receive(3 * time.Second)
					if err != nil || b[0] != 2 {
						t.Fatal("no direct frame", err)
					}
					if _, err = jpeg.Decode(bytes.NewReader(b[1:])); err != nil {
						t.Fatal(err)
					}
					if round == 0 {
						for _, m := range []struct {
							k int
							b []byte
						}{{1, []byte(`{"op":"mic"}`)}, {2, make([]byte, 960)}, {1, []byte(`{"op":"mute"}`)}, {1, []byte(`{"op":"frame"}`)}} {
							if err = phone.Send(m.k, m.b); err != nil {
								t.Fatal(err)
							}
						}
					}
				}
				// Drop the active data channel without sending a WebSocket close.
				phone.Close()
				deadline := time.Now().Add(6 * time.Second)
				for h.busy.Load() && time.Now().Before(deadline) {
					time.Sleep(20 * time.Millisecond)
				}
				if h.busy.Load() {
					t.Fatal("session not released")
				}
				c.Close()
				c = dial()
				defer c.Close()
			}
			c.WriteJSON(Event{Op: "frame"})
			if k, _, err := c.ReadMessage(); err != nil || k != 2 {
				t.Fatal("fallback failed", err)
			}
		})
	}
}
