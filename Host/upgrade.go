package main

import (
	"encoding/json"
	"errors"
	"log"
	"sync"
	"sync/atomic"
	"time"

	"github.com/gorilla/websocket"
	"relay.local/host/direct"
)

// Start each session over its existing authenticated socket. Negotiate in
// parallel. The phone replaces one frame request with a commit, so every
// previous video frame has drained before the switch, including codec state.
type upgrade struct {
	connection
	remote              bool
	attempted, answered bool
	peer                *direct.Peer
	active              atomic.Bool
	writes              sync.Mutex
	tasks               sync.WaitGroup
	stop                chan struct{}
}

func (u *upgrade) finish() {
	close(u.stop)
	u.connection.Close()
	if u.peer != nil {
		u.peer.Close()
	}
	u.tasks.Wait()
}
func (u *upgrade) send(k int, b []byte) error {
	u.writes.Lock()
	defer u.writes.Unlock()
	if u.active.Load() {
		return u.peer.Send(k, b)
	}
	u.SetWriteDeadline(time.Now().Add(3 * time.Second))
	return u.WriteMessage(k, b)
}
func (u *upgrade) begin() {
	u.attempted = true
	p, err := direct.New(u.remote, false)
	if err != nil {
		return
	}
	u.peer = p
	u.tasks.Add(1)
	go func() {
		defer u.tasks.Done()
		s, err := p.Describe("")
		if err == nil {
			if u.send(websocket.TextMessage, []byte("rtc-offer:"+s)) != nil {
				u.Close()
			}
		}
	}()
}
func (u *upgrade) commit() error {
	if !u.answered || !u.peer.Ready(2*time.Second) {
		return errors.New("channel not open")
	}
	u.writes.Lock()
	defer u.writes.Unlock()
	u.SetWriteDeadline(time.Now().Add(3 * time.Second))
	if err := u.WriteMessage(websocket.TextMessage, []byte("rtc-active")); err != nil {
		return err
	}
	u.active.Store(true)
	log.Print("WebRTC direct")
	if panel {
		emit("route", "WebRTC")
	}
	// Preserve the authenticated socket as a lifetime signal. It carries no
	// desktop or voice packets after the commit. A close releases the slot.
	u.SetReadDeadline(time.Time{})
	u.tasks.Add(2)
	go func() {
		defer u.tasks.Done()
		u.connection.ReadMessage()
		u.peer.Close()
	}()
	go func() {
		defer u.tasks.Done()
		ticker := time.NewTicker(25 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-u.stop:
				return
			case <-ticker.C:
				if u.WriteControl(websocket.PingMessage, nil, time.Now().Add(3*time.Second)) != nil {
					u.Close()
					return
				}
			}
		}
	}()
	return nil
}
func (u *upgrade) read() (int, []byte, error) {
	for {
		if u.active.Load() {
			b, err := u.peer.Receive(8 * time.Second)
			if err != nil {
				return 0, nil, err
			}
			return int(b[0]), b[1:], nil
		}
		u.SetReadDeadline(time.Now().Add(8 * time.Second))
		k, b, err := u.ReadMessage()
		if err != nil || k != websocket.TextMessage {
			return k, b, err
		}
		var ev Event
		if json.Unmarshal(b, &ev) != nil {
			return k, b, nil
		}
		switch ev.Op {
		case "frame":
			if ev.RTC && !u.attempted {
				u.begin()
			}
		case "rtc-answer":
			if u.peer == nil || u.answered {
				return 0, nil, errors.New("unexpected answer")
			}
			if u.peer.Accept(ev.Text) == nil {
				u.answered = true
			}
			continue
		case "rtc-switch":
			if err := u.commit(); err != nil {
				return 0, nil, err
			}
			return websocket.TextMessage, []byte(`{"op":"frame"}`), nil
		}
		return k, b, nil
	}
}
