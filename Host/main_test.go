// SPDX-License-Identifier: GPL-3.0-only

package main

import (
	"bytes"
	"github.com/gorilla/websocket"
	"image/jpeg"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestSession(t *testing.T) {
	token := strings.Repeat("a", 43)
	s := httptest.NewServer(&Host{demo: true, token: token})
	defer s.Close()
	dial := func(secret, origin string) (*websocket.Conn, int) {
		h := http.Header{"Authorization": []string{"Bearer " + secret}}
		if origin != "" {
			h.Set("Origin", origin)
		}
		c, r, e := websocket.DefaultDialer.Dial("ws"+s.URL[4:]+"/session", h)
		if r == nil {
			t.Fatal(e)
		}
		return c, r.StatusCode
	}
	if _, code := dial(strings.Repeat("b", 43), ""); code != 401 {
		t.Fatal(code)
	}
	if _, code := dial(token, "https://example.org"); code != 401 {
		t.Fatal(code)
	}
	c, code := dial(token, "")
	if code != 101 {
		t.Fatal(code)
	}
	defer c.Close()
	if _, code = dial(token, ""); code != 409 {
		t.Fatal(code)
	}
	c.SetReadDeadline(time.Now().Add(time.Second * 3))
	for _, op := range []string{"mic", "mute", "move", "click", "type", "frame"} {
		if e := c.WriteJSON(Event{Op: op, X: 0.2, Y: 0.2, Text: "ok"}); e != nil {
			t.Fatal(e)
		}
		if op == "mic" || op == "mute" {
			c.WriteMessage(websocket.BinaryMessage, make([]byte, 960))
		}
	}
	_, b, e := c.ReadMessage()
	if e != nil {
		t.Fatal(e)
	}
	img, e := jpeg.Decode(bytes.NewReader(b))
	if e != nil {
		t.Fatal(e)
	}
	r, _, _, _ := img.At(163, 104).RGBA()
	center, _, _, _ := img.At(403, 254).RGBA()
	if r > 50000 || center < 50000 {
		t.Fatal("a legacy input moved the demo pointer")
	}
	c.WriteJSON(Event{Op: "click", X: 2})
	if _, _, e = c.ReadMessage(); e == nil {
		t.Fatal("out of bounds accepted")
	}
}
func TestValidation(t *testing.T) {
	for _, v := range []Event{{Op: "unknown"}, {Op: "move", Y: -1}, {Op: "type", Text: strings.Repeat("A", 1025)}, {Op: "type", Text: "a\x00"}} {
		if valid(v) {
			t.Fatal(v.Op)
		}
	}
}
