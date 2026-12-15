// Package direct carries Relay packets over an ordered DTLS/SCTP WebRTC channel.
// SDP must only travel over the authenticated, encrypted pairing channel.
package direct

import (
	"errors"
	"io"
	"sync"
	"time"

	"github.com/pion/ice/v4"
	"github.com/pion/webrtc/v4"
)

const chunk = 12 * 1024
const MaxFrame = 4 << 20

type Peer struct {
	pc         *webrtc.PeerConnection
	dc         *webrtc.DataChannel
	open, done chan struct{}
	once       sync.Once
	shutdown   sync.Once
	inbox      chan []byte
	partial    []byte // only touched by the ordered data-channel reader
}

func New(remote, phone bool) (*Peer, error) {
	se := webrtc.SettingEngine{}
	se.SetICEMulticastDNSMode(ice.MulticastDNSModeDisabled)
	se.SetSTUNGatherTimeout(1800 * time.Millisecond)
	se.SetICETimeouts(4*time.Second, 7*time.Second, time.Second)
	se.SetSCTPMaxMessageSize(16384)
	cfg := webrtc.Configuration{}
	if remote {
		cfg.ICEServers = []webrtc.ICEServer{{URLs: []string{"stun:stun.cloudflare.com:3478"}}}
	}
	pc, err := webrtc.NewAPI(webrtc.WithSettingEngine(se)).NewPeerConnection(cfg)
	if err != nil {
		return nil, err
	}
	negotiated, id := true, uint16(0)
	dc, err := pc.CreateDataChannel("relay-v1", &webrtc.DataChannelInit{Negotiated: &negotiated, ID: &id})
	if err != nil {
		pc.Close()
		return nil, err
	}
	limit, depth := 8193, 32
	if phone {
		limit, depth = MaxFrame+1, 2
	}
	p := &Peer{pc: pc, dc: dc, open: make(chan struct{}), done: make(chan struct{}), inbox: make(chan []byte, depth)}
	dc.OnOpen(func() { close(p.open) })
	dc.OnClose(p.fail)
	dc.OnError(func(error) { p.fail() })
	pc.OnConnectionStateChange(func(s webrtc.PeerConnectionState) {
		if s == webrtc.PeerConnectionStateFailed || s == webrtc.PeerConnectionStateDisconnected || s == webrtc.PeerConnectionStateClosed {
			p.fail()
		}
	})
	dc.OnMessage(func(m webrtc.DataChannelMessage) {
		b := m.Data
		if m.IsString || len(b) < 2 || len(b) > chunk+1 || b[0] > 1 || len(p.partial)+len(b)-1 > limit {
			p.fail()
			return
		}
		p.partial = append(p.partial, b[1:]...)
		if b[0] == 1 {
			select {
			case p.inbox <- p.partial:
			default:
				p.fail()
			}
			p.partial = nil
		}
	})
	return p, nil
}

func (p *Peer) fail()  { p.once.Do(func() { close(p.done) }) }
func (p *Peer) Close() { p.fail(); p.shutdown.Do(func() { p.pc.Close() }) }
func (p *Peer) Ready(timeout time.Duration) bool {
	select {
	case <-p.done:
		return false
	default:
	}
	if timeout == 0 {
		select {
		case <-p.open:
			return true
		default:
			return false
		}
	}
	select {
	case <-p.open:
		return true
	case <-p.done:
		return false
	case <-time.After(timeout):
		return false
	}
}

func (p *Peer) Describe(offer string) (string, error) {
	var local webrtc.SessionDescription
	var err error
	if offer == "" {
		local, err = p.pc.CreateOffer(nil)
	} else {
		if err = p.pc.SetRemoteDescription(webrtc.SessionDescription{Type: webrtc.SDPTypeOffer, SDP: offer}); err != nil {
			return "", err
		}
		local, err = p.pc.CreateAnswer(nil)
	}
	if err != nil {
		return "", err
	}
	gathered := webrtc.GatheringCompletePromise(p.pc)
	if err = p.pc.SetLocalDescription(local); err != nil {
		return "", err
	}
	select {
	case <-p.done:
		return "", io.EOF
	case <-gathered:
	case <-time.After(2500 * time.Millisecond):
	}
	d := p.pc.LocalDescription()
	if d == nil || len(d.SDP) > 7000 {
		return "", errors.New("invalid local description")
	}
	return d.SDP, nil
}
func (p *Peer) Accept(answer string) error {
	return p.pc.SetRemoteDescription(webrtc.SessionDescription{Type: webrtc.SDPTypeAnswer, SDP: answer})
}

// Send is serialized by the caller. One frame request is outstanding at a time.
func (p *Peer) Send(kind int, data []byte) error {
	if len(data) > MaxFrame || (kind != 1 && kind != 2) {
		return errors.New("invalid packet")
	}
	if p.dc.BufferedAmount() > MaxFrame {
		return errors.New("channel stalled")
	}
	packet := append([]byte{byte(kind)}, data...)
	for len(packet) > 0 {
		select {
		case <-p.done:
			return io.EOF
		default:
		}
		n := min(chunk, len(packet))
		part := make([]byte, 1+n)
		copy(part[1:], packet[:n])
		packet = packet[n:]
		if len(packet) == 0 {
			part[0] = 1
		}
		if err := p.dc.Send(part); err != nil {
			return err
		}
	}
	return nil
}
func (p *Peer) Receive(timeout time.Duration) ([]byte, error) {
	select {
	case <-p.done:
		return nil, io.EOF
	default:
	}
	select {
	case <-p.done:
		return nil, io.EOF
	case b := <-p.inbox:
		if len(b) < 1 || (b[0] != 1 && b[0] != 2) {
			return nil, errors.New("invalid packet type")
		}
		return b, nil
	case <-time.After(timeout):
		return nil, errors.New("direct channel timed out")
	}
}
