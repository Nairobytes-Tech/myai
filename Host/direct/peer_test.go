package direct

import (
	"bytes"
	"testing"
	"time"
)

func TestChunkBoundaries(t *testing.T) {
	host, err := New(false, false)
	if err != nil {
		t.Fatal(err)
	}
	defer host.Close()
	client, err := New(false, true)
	if err != nil {
		t.Fatal(err)
	}
	defer client.Close()
	offer, err := host.Describe("")
	if err != nil {
		t.Fatal(err)
	}
	answer, err := client.Describe(offer)
	if err != nil {
		t.Fatal(err)
	}
	if err = host.Accept(answer); err != nil {
		t.Fatal(err)
	}
	if !host.Ready(5*time.Second) || !client.Ready(5*time.Second) {
		t.Fatal("negotiation timed out")
	}
	for _, size := range []int{chunk - 1, chunk, chunk + 1, 300000} {
		frame := bytes.Repeat([]byte{byte(size)}, size)
		if err = host.Send(2, frame); err != nil {
			t.Fatal(err)
		}
		b, err := client.Receive(4 * time.Second)
		if err != nil || b[0] != 2 || !bytes.Equal(b[1:], frame) {
			t.Fatal("frame mismatch", size, err)
		}
	}
	// The host accepts at most 8192 bytes of payload even when fragmented.
	if err = client.Send(2, make([]byte, 8193)); err != nil {
		t.Fatal(err)
	}
	select {
	case <-host.done:
	case <-time.After(3 * time.Second):
		t.Fatal("accepted oversized phone packet")
	}
}
