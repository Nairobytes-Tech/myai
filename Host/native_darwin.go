package main

/*
#cgo CFLAGS: -mmacosx-version-min=14.0
#cgo LDFLAGS: -framework Foundation -framework ApplicationServices -framework ScreenCaptureKit -framework AudioToolbox -framework CoreAudio -framework ImageIO
#include <stdlib.h>
void *grab(int *);
int audio(void*,int);
void silence(void);
*/
import "C"
import "unsafe"

func capture() []byte {
	var n C.int
	p := C.grab(&n)
	if p == nil {
		return nil
	}
	defer C.free(p)
	return C.GoBytes(p, n)
}
func play(b []byte) bool { return C.audio(unsafe.Pointer(&b[0]), C.int(len(b))) != 0 }
func stopAudio()         { C.silence() }
