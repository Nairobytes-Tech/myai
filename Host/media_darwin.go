package main

/*
#cgo LDFLAGS: -framework VideoToolbox -framework CoreMedia -framework CoreVideo -framework CoreGraphics
#include <stdlib.h>
#include <AudioToolbox/AudioToolbox.h>
typedef struct Video Video;
Video *newVideo(void);
void freeVideo(Video *);
int encodeDesktop(Video *,void *,int,void **);
AudioConverterRef newSpeech(void);
int decodeSpeech(AudioConverterRef,void *,unsigned int,void *);
*/
import "C"
import "unsafe"

type media struct {
	video  *C.Video
	speech C.AudioConverterRef
}

func newMedia() remoteMedia {
	m := &media{C.newVideo(), C.newSpeech()}
	if m.video == nil || m.speech == nil {
		m.close()
		return nil
	}
	return m
}
func (m *media) close() {
	C.freeVideo(m.video)
	if m.speech != nil {
		C.AudioConverterDispose(m.speech)
	}
}
func (m *media) encode(demo []byte) ([]byte, bool) {
	var p unsafe.Pointer
	n := C.encodeDesktop(m.video, unsafe.Pointer(unsafe.SliceData(demo)), C.int(len(demo)), &p)
	if n <= 0 {
		return nil, n < 0
	}
	defer C.free(p)
	return C.GoBytes(p, n), true
}
func (m *media) decode(b []byte) []byte {
	if len(b) == 0 || len(b) > 1275 {
		return nil
	}
	pcm := make([]byte, 960)
	n := C.decodeSpeech(m.speech, unsafe.Pointer(&b[0]), C.uint(len(b)), unsafe.Pointer(&pcm[0]))
	if n == 0 {
		return nil
	}
	return pcm[:2*int(n)]
}
func (m *media) reset() { C.AudioConverterReset(m.speech) }
