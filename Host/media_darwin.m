#import <Foundation/Foundation.h>
#import <VideoToolbox/VideoToolbox.h>
#import <AudioToolbox/AudioToolbox.h>

extern CGImageRef desktopImage(void);
typedef struct Video {
    VTCompressionSessionRef session;
    CVPixelBufferRef previous;
    int width, height;
    int64_t frame;
} Video;

void freeVideo(Video *v) {
    if (!v) return;
    if (v->session) {
        VTCompressionSessionInvalidate(v->session);
        CFRelease(v->session);
    }
    CVPixelBufferRelease(v->previous);
    free(v);
}

Video *newVideo(void) { return calloc(1,sizeof(Video)); }

static BOOL configure(Video *v, int w, int h) {
    NSDictionary *spec = @{(id)kVTVideoEncoderSpecification_EnableLowLatencyRateControl:@YES};
    NSDictionary *attrs = @{(id)kCVPixelBufferPixelFormatTypeKey:@(kCVPixelFormatType_32BGRA),
                            (id)kCVPixelBufferIOSurfacePropertiesKey:@{}};
    if (VTCompressionSessionCreate(NULL,w,h,kCMVideoCodecType_H264,(CFDictionaryRef)spec,
           (CFDictionaryRef)attrs,NULL,NULL,NULL,&v->session) != noErr) return NO;
    v->width=w; v->height=h;
    NSDictionary *properties = @{
        (id)kVTCompressionPropertyKey_RealTime:@YES,
        (id)kVTCompressionPropertyKey_AllowFrameReordering:@NO,
        (id)kVTCompressionPropertyKey_ExpectedFrameRate:@15,
        (id)kVTCompressionPropertyKey_MaxKeyFrameInterval:@60,
        (id)kVTCompressionPropertyKey_AverageBitRate:@2000000
    };
    return VTSessionSetProperties(v->session,(CFDictionaryRef)properties)==noErr &&
           VTCompressionSessionPrepareToEncodeFrames(v->session)==noErr;
}

// Each access unit carries SPS and PPS, then AVCC with four-byte NAL lengths.
static NSData *packet(CMSampleBufferRef sample) {
    NSMutableData *out=[NSMutableData dataWithBytes:"RAV1" length:4];
    CMFormatDescriptionRef fmt=CMSampleBufferGetFormatDescription(sample);
    for (int i=0;i<2;i++) {
        const uint8_t *p; size_t n; int header;
        if (CMVideoFormatDescriptionGetH264ParameterSetAtIndex(fmt,i,&p,&n,NULL,&header)
            || header!=4 || !n || n>UINT16_MAX) return nil;
        uint16_t size=htons(n);
        [out appendBytes:&size length:2];
        [out appendBytes:p length:n];
    }
    CMBlockBufferRef b=CMSampleBufferGetDataBuffer(sample);
    if (!b) return nil;
    size_t len=CMBlockBufferGetDataLength(b), offset=out.length;
    if (!len || len>4000000) return nil;
    [out increaseLengthBy:len];
    if (CMBlockBufferCopyDataBytes(b,0,len,(uint8_t *)out.mutableBytes+offset)) return nil;
    return out;
}

// Return -1 for an unchanged image, 0 on failure, otherwise malloc-owned bytes.
int encodeDesktop(Video *v, const void *jpeg, int length, void **out) {
 @autoreleasepool {
    CGImageRef image=NULL;
    if (jpeg) {
        CGDataProviderRef provider=CGDataProviderCreateWithData(NULL,jpeg,length,NULL);
        image=CGImageCreateWithJPEGDataProvider(provider,NULL,false,kCGRenderingIntentDefault);
        CGDataProviderRelease(provider);
    } else image=desktopImage();
    if (!image) return 0;
    int w=CGImageGetWidth(image)&~1, h=CGImageGetHeight(image)&~1;
    CVPixelBufferRef pixel=NULL;
    if ((!v->session && !configure(v,w,h)) || w!=v->width || h!=v->height ||
        CVPixelBufferPoolCreatePixelBuffer(NULL,VTCompressionSessionGetPixelBufferPool(v->session),&pixel)) {
        CGImageRelease(image); return 0;
    }
    CVPixelBufferLockBaseAddress(pixel,0);
    void *base=CVPixelBufferGetBaseAddress(pixel);
    size_t stride=CVPixelBufferGetBytesPerRow(pixel);
    CGColorSpaceRef space=CGColorSpaceCreateDeviceRGB();
    CGContextRef ctx=CGBitmapContextCreate(base,w,h,8,stride,space,kCGBitmapByteOrder32Little|kCGImageAlphaPremultipliedFirst);
    CGColorSpaceRelease(space);
    if (ctx) {
        CGContextSetBlendMode(ctx,kCGBlendModeCopy);
        CGContextDrawImage(ctx,CGRectMake(0,0,w,h),image);
        CGContextRelease(ctx);
    }
    CGImageRelease(image);
    BOOL same=NO;
    if (v->previous) {
        CVPixelBufferLockBaseAddress(v->previous,kCVPixelBufferLock_ReadOnly);
        const uint8_t *prev=CVPixelBufferGetBaseAddress(v->previous);
        size_t oldStride=CVPixelBufferGetBytesPerRow(v->previous);
        same=YES;
        for (int i=0;i<h;i++) {
            if (memcmp(prev+i*oldStride,(uint8_t *)base+i*stride,w*4)) { same=NO; break; }
        }
        CVPixelBufferUnlockBaseAddress(v->previous,kCVPixelBufferLock_ReadOnly);
    }
    CVPixelBufferUnlockBaseAddress(pixel,0);
    if (!ctx || same) { CVPixelBufferRelease(pixel); return ctx ? -1 : 0; }
    CVPixelBufferRelease(v->previous);
    v->previous=pixel;
    __block CMSampleBufferRef result=NULL;
    CMTime pts=CMTimeMake(v->frame++,15);
    OSStatus status=VTCompressionSessionEncodeFrameWithOutputHandler(v->session,pixel,pts,CMTimeMake(1,15),
        NULL,NULL,^(OSStatus code,VTEncodeInfoFlags flags,CMSampleBufferRef sample){
            if (!code && sample) result=(CMSampleBufferRef)CFRetain(sample);
        });
    if (!status) status=VTCompressionSessionCompleteFrames(v->session,pts);
    if (!result) return 0;
    NSData *data=status ? nil : packet(result);
    CFRelease(result);
    if (!data || !(*out=malloc(data.length))) return 0;
    memcpy(*out,data.bytes,data.length);
    return (int)data.length;
 }
}

AudioConverterRef newSpeech(void) {
    AudioStreamBasicDescription opus={24000,kAudioFormatOpus,0,0,480,0,1,0,0};
    AudioStreamBasicDescription pcm={24000,kAudioFormatLinearPCM,kLinearPCMFormatFlagIsSignedInteger|kLinearPCMFormatFlagIsPacked,2,1,2,1,16,0};
    AudioConverterRef converter=NULL;
    if (AudioConverterNew(&opus,&pcm,&converter)) return NULL;
    return converter;
}
typedef struct {
    void *bytes;
    AudioStreamPacketDescription desc;
} SpeechInput;
// A zero-packet success would signal end of stream and discard later packets.
enum { NeedMoreSpeech = 'more' };
static OSStatus feed(AudioConverterRef converter, UInt32 *packets, AudioBufferList *buffers,
                     AudioStreamPacketDescription **desc, void *context) {
    SpeechInput *in=context;
    if (!in->bytes) { *packets=0; return NeedMoreSpeech; }
    *packets=1;
    buffers->mNumberBuffers=1;
    buffers->mBuffers[0]=(AudioBuffer){1,in->desc.mDataByteSize,in->bytes};
    if (desc) *desc=&in->desc;
    in->bytes=NULL;
    return noErr;
}
int decodeSpeech(AudioConverterRef c, void *bytes, UInt32 len, void *pcm) {
    SpeechInput in={bytes,{0,480,len}};
    AudioBufferList output={1,{{1,960,pcm}}};
    UInt32 n=480;
    OSStatus s=AudioConverterFillComplexBuffer(c,feed,&in,&n,&output,NULL);
    return (s && s!=NeedMoreSpeech) || n>480 ? 0 : (int)n;
}
