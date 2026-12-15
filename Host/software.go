//go:build softwaremedia && cgo

package main

/*
#cgo pkg-config: x264 opus
#include <stdint.h>
#include <stdlib.h>
#include <x264.h>
#include <opus.h>

typedef struct {
 x264_t *encoder;
 x264_picture_t input;
 int64_t pts;
} SoftwareVideo;

static SoftwareVideo *startVideo(int w,int h) {
 x264_param_t p;
 if(x264_param_default_preset(&p,"veryfast","zerolatency"))return NULL;
 p.i_width=w; p.i_height=h; p.i_csp=X264_CSP_I420;
 p.i_fps_num=15; p.i_fps_den=1; p.i_keyint_max=60;
 p.b_repeat_headers=1; p.b_annexb=0; p.i_log_level=X264_LOG_ERROR;
 p.rc.i_vbv_max_bitrate=2400;p.rc.i_vbv_buffer_size=1200;
 p.rc.f_rf_constant=21;
 if(x264_param_apply_profile(&p,"baseline"))return NULL;
 SoftwareVideo *s=calloc(1,sizeof(*s));
 if(!s)return NULL;
 s->encoder=x264_encoder_open(&p);
 if(!s->encoder || x264_picture_alloc(&s->input,X264_CSP_I420,w,h)) {
   if(s->encoder)x264_encoder_close(s->encoder);
   free(s);return NULL;
 }
 return s;
}
static void stopVideo(SoftwareVideo *s) {
 if(!s)return;
 x264_encoder_close(s->encoder);x264_picture_clean(&s->input);free(s);
}
static int compressVideo(SoftwareVideo *s,uint8_t *rgba,int stride,int w,int h,x264_nal_t **units) {
 x264_image_t *im=&s->input.img;
 // Limited-range BT.601 with 2x2 chroma averaging.
 for(int y=0;y<h;y+=2)for(int x=0;x<w;x+=2){
   int r=0,g=0,b=0;
   for(int j=y;j<y+2;j++)for(int i=x;i<x+2;i++){
     uint8_t *p=rgba+j*stride+i*4;
     r+=p[0];g+=p[1];b+=p[2];
     im->plane[0][j*im->i_stride[0]+i]=16+((66*p[0]+129*p[1]+25*p[2]+128)>>8);
   }
   im->plane[1][y/2*im->i_stride[1]+x/2]=128+((-38*r-74*g+112*b+512)>>10);
   im->plane[2][y/2*im->i_stride[2]+x/2]=128+((112*r-94*g-18*b+512)>>10);
 }
 s->input.i_pts=s->pts++;
 x264_picture_t output;
 int n=0;
 if(x264_encoder_encode(s->encoder,units,&n,&s->input,&output)<=0)return 0;
 return n;
}
static void resetDecoder(OpusDecoder *d) {opus_decoder_ctl(d,OPUS_RESET_STATE);}
*/
import "C"
import (
	"bytes"
	"encoding/binary"
	"image"
	"image/draw"
	"image/jpeg"
	"unsafe"
)

type software struct {
	grab     func() *image.RGBA
	last     *image.RGBA
	video    *C.SoftwareVideo
	speech   *C.OpusDecoder
	sps, pps []byte
}

func softwareMedia(grab func() *image.RGBA) remoteMedia {
	d := C.opus_decoder_create(24000, 1, nil)
	if d == nil {
		return nil
	}
	return &software{grab: grab, speech: d}
}
func (s *software) close() { C.stopVideo(s.video); C.opus_decoder_destroy(s.speech) }
func (s *software) reset() { C.resetDecoder(s.speech) }
func (s *software) decode(b []byte) []byte {
	if len(b) == 0 || len(b) > 1275 {
		return nil
	}
	pcm := make([]byte, 960)
	n := C.opus_decode(s.speech, (*C.uchar)(&b[0]), C.int(len(b)), (*C.opus_int16)(unsafe.Pointer(&pcm[0])), 480, 0)
	if n != 480 {
		return nil
	}
	return pcm
}
func (s *software) encode(demo []byte) ([]byte, bool) {
	var frame *image.RGBA
	if len(demo) > 0 {
		im, err := jpeg.Decode(bytes.NewReader(demo))
		if err != nil {
			return nil, false
		}
		frame = image.NewRGBA(im.Bounds())
		draw.Draw(frame, frame.Bounds(), im, image.Point{}, draw.Src)
	} else {
		frame = s.grab()
	}
	if frame == nil {
		return nil, false
	}
	w, h := frame.Rect.Dx()&^1, frame.Rect.Dy()&^1
	if s.last != nil {
		if frame.Rect != s.last.Rect {
			return nil, false
		}
		if bytes.Equal(frame.Pix, s.last.Pix) {
			return nil, true
		}
	} else {
		if w < 2 || h < 2 {
			return nil, false
		}
		s.video = C.startVideo(C.int(w), C.int(h))
		if s.video == nil {
			return nil, false
		}
	}
	s.last = frame
	var units *C.x264_nal_t
	n := C.compressVideo(s.video, (*C.uint8_t)(&frame.Pix[0]), C.int(frame.Stride), C.int(w), C.int(h), &units)
	if n <= 0 {
		return nil, false
	}
	var payload []byte
	for _, u := range unsafe.Slice(units, int(n)) {
		if u.i_payload <= 4 {
			return nil, false
		}
		data := C.GoBytes(unsafe.Pointer(u.p_payload), u.i_payload)
		switch u.i_type {
		case C.NAL_SPS:
			s.sps = data[4:]
		case C.NAL_PPS:
			s.pps = data[4:]
		default:
			payload = append(payload, data...)
		}
	}
	out := []byte("RAV1")
	for _, p := range [][]byte{s.sps, s.pps} {
		if len(p) == 0 || len(p) > 65535 {
			return nil, false
		}
		out = binary.BigEndian.AppendUint16(out, uint16(len(p)))
		out = append(out, p...)
	}
	return append(out, payload...), true
}
