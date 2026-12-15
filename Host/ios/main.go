//go:build ios

package main

/*
#include <stdlib.h>
*/
import "C"
import (
	"relay.local/host/direct"
	"sync"
	"sync/atomic"
	"time"
	"unsafe"
)

var peers sync.Map
var counter atomic.Uint64

func lookup(id C.ulonglong) *direct.Peer {
	v, _ := peers.Load(id)
	p, _ := v.(*direct.Peer)
	return p
}

//export RelayCreate
func RelayCreate(remote C.int) C.ulonglong {
	p, err := direct.New(remote != 0, true)
	if err != nil {
		return 0
	}
	id := C.ulonglong(counter.Add(1))
	peers.Store(id, p)
	return id
}

//export RelayAnswer
func RelayAnswer(id C.ulonglong, offer *C.char) *C.char {
	p := lookup(id)
	if p == nil || offer == nil {
		return nil
	}
	s, err := p.Describe(C.GoString(offer))
	if err != nil {
		return nil
	}
	return C.CString(s)
}

//export RelayReady
func RelayReady(id C.ulonglong) C.int {
	if p := lookup(id); p != nil && p.Ready(0) {
		return 1
	}
	return 0
}

//export RelaySend
func RelaySend(id C.ulonglong, kind C.int, data unsafe.Pointer, n C.int) C.int {
	p := lookup(id)
	if p == nil || n < 0 || n > 8192 {
		return 0
	}
	if p.Send(int(kind), C.GoBytes(data, n)) != nil {
		return 0
	}
	return 1
}

//export RelayReceive
func RelayReceive(id C.ulonglong, n *C.int) unsafe.Pointer {
	p := lookup(id)
	if p == nil {
		return nil
	}
	b, err := p.Receive(7 * time.Second)
	if err != nil {
		return nil
	}
	*n = C.int(len(b))
	return C.CBytes(b)
}

//export RelayClose
func RelayClose(id C.ulonglong) {
	if v, ok := peers.LoadAndDelete(id); ok {
		go v.(*direct.Peer).Close()
	}
}
func main() {}
