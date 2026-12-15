// SPDX-License-Identifier: GPL-3.0-only
#import <Foundation/Foundation.h>
#import <ApplicationServices/ApplicationServices.h>
#import <ScreenCaptureKit/ScreenCaptureKit.h>
#import <AudioToolbox/AudioToolbox.h>
#import <CoreAudio/CoreAudio.h>
#import <ImageIO/ImageIO.h>
#include <stdatomic.h>

static SCContentFilter *filter;
static SCStreamConfiguration *cfg;
static CGDirectDisplayID chosen;
void *grab(int *size, unsigned int requested) {
 @autoreleasepool {
  if (!CGPreflightScreenCaptureAccess() && !CGRequestScreenCaptureAccess()) return NULL;
  CGDirectDisplayID target=requested ? requested : CGMainDisplayID();
  if(chosen!=target){[filter release];[cfg release];filter=nil;cfg=nil;chosen=target;}
  if (!filter) {
   dispatch_semaphore_t done=dispatch_semaphore_create(0);
   [SCShareableContent getShareableContentExcludingDesktopWindows:NO onScreenWindowsOnly:YES completionHandler:^(SCShareableContent *content,NSError *e){
    for(SCDisplay *d in content.displays) if(d.displayID==target) {
     filter=[[SCContentFilter alloc] initWithDisplay:d excludingWindows:@[]];
     cfg=[[SCStreamConfiguration alloc] init];cfg.width=MIN(d.width,1280);cfg.height=cfg.width*d.height/d.width;cfg.showsCursor=YES;
    }
    dispatch_semaphore_signal(done);
   }];
   dispatch_semaphore_wait(done,DISPATCH_TIME_FOREVER);dispatch_release(done);
   if(!filter)return NULL;
  }
  __block CGImageRef img=NULL;
  dispatch_semaphore_t done=dispatch_semaphore_create(0);
  [SCScreenshotManager captureImageWithFilter:filter configuration:cfg completionHandler:^(CGImageRef result,NSError *e){
   if(result)img=CGImageRetain(result);
   dispatch_semaphore_signal(done);
  }];
  dispatch_semaphore_wait(done,DISPATCH_TIME_FOREVER);dispatch_release(done);
  if(!img){[filter release];filter=nil;[cfg release];cfg=nil;return NULL;}
  NSMutableData *data=[NSMutableData data];
  CGImageDestinationRef dst=CGImageDestinationCreateWithData((CFMutableDataRef)data,CFSTR("public.jpeg"),1,NULL);
  CGImageDestinationAddImage(dst,img,(CFDictionaryRef)@{(id)kCGImageDestinationLossyCompressionQuality:@0.64});
  BOOL ok=CGImageDestinationFinalize(dst);CFRelease(dst);CGImageRelease(img);
  if(!ok)return NULL;
  *size=(int)data.length;void *p=malloc(*size);if(p)memcpy(p,data.bytes,*size);return p;
 }
}
// Route only to BlackHole 2ch. Never intentionally use the default speakers.
static AudioQueueRef queue;
static atomic_int pending;
static void finished(void *ctx,AudioQueueRef q,AudioQueueBufferRef b){
 AudioQueueFreeBuffer(q,b);atomic_fetch_sub(&pending,1);
}
void silence(void){if(queue){AudioQueueStop(queue,true);AudioQueueDispose(queue,true);queue=NULL;}atomic_store(&pending,0);}
static CFStringRef cableUID(void){
  AudioObjectPropertyAddress a={kAudioHardwarePropertyDevices,kAudioObjectPropertyScopeGlobal,kAudioObjectPropertyElementMain};
  AudioDeviceID devices[128];UInt32 bytes=sizeof(devices);
  if(AudioObjectGetPropertyData(kAudioObjectSystemObject,&a,0,NULL,&bytes,devices))return NULL;
  CFStringRef uid=NULL;
  for(int i=0;i<bytes/sizeof(AudioDeviceID);i++){
   CFStringRef name=NULL;UInt32 n=sizeof(name);a.mSelector=kAudioObjectPropertyName;
   if(AudioObjectGetPropertyData(devices[i],&a,0,NULL,&n,&name)||!name)continue;
   int match=CFEqual(name,CFSTR("BlackHole 2ch"));CFRelease(name);
   if(match){a.mSelector=kAudioDevicePropertyDeviceUID;AudioObjectGetPropertyData(devices[i],&a,0,NULL,&n,&uid);break;}
  }
  return uid;
}
int cableAvailableNative(void){
 CFStringRef uid=cableUID();
 if(!uid)return 0;
 CFRelease(uid);
 return 1;
}
int audio(void *data,int len){
 if(!queue){
  CFStringRef uid=cableUID();
  if(!uid)return 0;
  AudioStreamBasicDescription fmt={24000,kAudioFormatLinearPCM,kLinearPCMFormatFlagIsSignedInteger|kLinearPCMFormatFlagIsPacked,2,1,2,1,16,0};
  int bad=AudioQueueNewOutput(&fmt,finished,NULL,NULL,NULL,0,&queue)||AudioQueueSetProperty(queue,kAudioQueueProperty_CurrentDevice,&uid,sizeof(uid));
  CFRelease(uid);if(bad){silence();return 0;}
 }
 if(atomic_load(&pending)>5)return 1;
 AudioQueueBufferRef b;if(AudioQueueAllocateBuffer(queue,len,&b))return 0;
 memcpy(b->mAudioData,data,len);b->mAudioDataByteSize=len;
 atomic_fetch_add(&pending,1);
 if(AudioQueueEnqueueBuffer(queue,b,0,NULL))return 0;
 return AudioQueueStart(queue,NULL)==0;
}
