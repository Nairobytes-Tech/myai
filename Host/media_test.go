//go:build darwin || (softwaremedia && cgo)

package main

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

func TestCodec(t *testing.T) {
	checkMedia(t, newMedia())
}
func checkMedia(t *testing.T, m remoteMedia) {
	if m == nil {
		t.Fatal("init")
	}
	defer m.close()
	for i, x := range []float64{0.5, 0.5, 0.7} {
		b, ok := m.encode(fake(x, 0.5))
		if !ok || (i == 1) != (len(b) == 0) {
			t.Fatalf("frame %d: %v %d", i, ok, len(b))
		}
		if len(b) > 0 && !bytes.HasPrefix(b, []byte("RAV1")) {
			t.Fatal("bad format")
		}
		t.Log(i, len(b))
	}
	// One 20 ms Opus packet of a synthetic sine tone.
	b, _ := hex.DecodeString(tone)
	for i := 0; i < 4; i++ {
		pcm := m.decode(b)
		if len(pcm) < 840 || len(pcm) > 960 || bytes.Equal(pcm, make([]byte, len(pcm))) {
			t.Fatal("audio", i, len(pcm))
		}
	}
}

const tone = "68b108f805206b13831d4fc19f4156aa31d53bf200a0a9944721c6d55a80506ff5fe6ebabc1988287677c647ca85eda4d927292409e790bc61eccf3470d782e8c2b4"

// Run both protocol generations against the encrypted host, without a live Worker.
func TestRemoteNegotiation(t *testing.T) {
	for _, compressed := range []bool{false, true} {
		h := &Host{demo: true, token: strings.Repeat("t", 43)}
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			up := websocket.Upgrader{}
			c, e := up.Upgrade(w, r, nil)
			if e != nil {
				return
			}
			defer c.Close()
			h.join(c)
		}))
		defer server.Close()
		c, _, e := websocket.DefaultDialer.Dial("ws"+server.URL[4:], nil)
		if e != nil {
			t.Fatal(e)
		}
		defer c.Close()
		c.SetReadDeadline(time.Now().Add(8 * time.Second))
		phone := make([]byte, 32)
		rand.Read(phone)
		c.WriteMessage(2, phone)
		_, host, e := c.ReadMessage()
		if e != nil || len(host) != 32 {
			t.Fatal("challenge", e)
		}
		salt := append(phone, host...)
		sc := sealedConn{Conn: c, in: newStream(h.token, salt, "host"), out: newStream(h.token, salt, "phone")}
		request := []byte(`{"op":"frame"}`)
		prefix := []byte{0xff, 0xd8}
		voice := make([]byte, 960)
		if compressed {
			request = []byte(`{"op":"frame","text":"h264-opus-v1"}`)
			prefix = []byte("RAV1")
			voice, _ = hex.DecodeString(tone)
		}
		sc.WriteMessage(1, request)
		k, b, e := sc.ReadMessage()
		if e != nil || k != 2 || !bytes.HasPrefix(b, prefix) {
			t.Fatal("unexpected codec", compressed, e)
		}
		sc.WriteMessage(1, []byte(`{"op":"mic"}`))
		sc.WriteMessage(2, voice)
		sc.WriteMessage(1, []byte(`{"op":"mute"}`))
		sc.WriteMessage(1, []byte(`{"op":"frame"}`))
		k, b, e = sc.ReadMessage()
		if compressed {
			prefix = []byte("idle")
		}
		if e != nil || k != 2 || !bytes.HasPrefix(b, prefix) {
			t.Fatal("after speech", compressed, e)
		}
		c.Close()
	}
}
