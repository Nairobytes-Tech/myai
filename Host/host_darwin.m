#import <Foundation/Foundation.h>
#import <ApplicationServices/ApplicationServices.h>
#import <ScreenCaptureKit/ScreenCaptureKit.h>
#import <AudioToolbox/AudioToolbox.h>
#import <CoreAudio/CoreAudio.h>
#import <ImageIO/ImageIO.h>
#include <stdatomic.h>

static SCContentFilter *filter;
static SCStreamConfiguration *cfg;
CGImageRef desktopImage(void) {
 @autoreleasepool {
  if (!CGPreflightScreenCaptureAccess() && !CGRequestScreenCaptureAccess()) return NULL;
  if (!filter) {
   dispatch_semaphore_t done=dispatch_semaphore_create(0);
   [SCShareableContent getShareableContentExcludingDesktopWindows:NO onScreenWindowsOnly:YES completionHandler:^(SCShareableContent *content,NSError *e){
    for(SCDisplay *d in content.displays) if(d.displayID==CGMainDisplayID()) {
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
  return img;
 }
}
void *grab(int *size) {
 @autoreleasepool {
  CGImageRef img=desktopImage();
  if(!img)return NULL;
  NSMutableData *data=[NSMutableData data];
  CGImageDestinationRef dst=CGImageDestinationCreateWithData((CFMutableDataRef)data,CFSTR("public.jpeg"),1,NULL);
  CGImageDestinationAddImage(dst,img,(CFDictionaryRef)@{(id)kCGImageDestinationLossyCompressionQuality:@0.64});
  BOOL ok=CGImageDestinationFinalize(dst);CFRelease(dst);CGImageRelease(img);
  if(!ok)return NULL;
  *size=(int)data.length;void *p=malloc(*size);if(p)memcpy(p,data.bytes,*size);return p;
 }
}
static void key(int code,int flags,NSString *s){
 for(int down=1;down>=0;down--){
  CGEventRef e=CGEventCreateKeyboardEvent(NULL,code,down);
  CGEventSetFlags(e,flags);
  if(s){UniChar chars[4];[s getCharacters:chars];CGEventKeyboardSetUnicodeString(e,s.length,chars);}
  CGEventPost(kCGHIDEventTap,e);CFRelease(e);
 }
}
int control(char *action,double x,double y,char *txt){
 @autoreleasepool {
  if(!AXIsProcessTrustedWithOptions((CFDictionaryRef)@{(id)kAXTrustedCheckOptionPrompt:@YES})) return 0;
  NSString *op=[NSString stringWithUTF8String:action];
  if([op isEqual:@"move"] || [op isEqual:@"click"]){
   CGRect r=CGDisplayBounds(CGMainDisplayID());
   CGPoint pt=CGPointMake(x*(r.size.width-1),y*(r.size.height-1));
   CGEventType ev[]={kCGEventMouseMoved,kCGEventLeftMouseDown,kCGEventLeftMouseUp};
   for(int i=0;i<([op isEqual:@"click"]?3:1);i++){
    CGEventRef e=CGEventCreateMouseEvent(NULL,ev[i],pt,kCGMouseButtonLeft);
    if(i)CGEventSetIntegerValueField(e,kCGMouseEventClickState,1);
    CGEventPost(kCGHIDEventTap,e);CFRelease(e);
   }
  }else if([op isEqual:@"type"]){
   NSString *s=[NSString stringWithUTF8String:txt];
   for(NSUInteger i=0;i<s.length;){NSUInteger n=CFStringIsSurrogateHighCharacter([s characterAtIndex:i])?2:1;key(0,0,[s substringWithRange:NSMakeRange(i,n)]);i+=n;}
  }else if([op isEqual:@"open"])key(49,kCGEventFlagMaskControl,nil);
  else if([op isEqual:@"voice"])key(2,kCGEventFlagMaskCommand,nil);
  else if([op isEqual:@"enter"])key(36,0,nil);
  else if([op isEqual:@"back"])key(51,0,nil);
  return 1;
 }
}
// Route only to BlackHole 2ch. Never intentionally use the default speakers.
static AudioQueueRef queue;
static atomic_int pending;
static void finished(void *ctx,AudioQueueRef q,AudioQueueBufferRef b){
 AudioQueueFreeBuffer(q,b);atomic_fetch_sub(&pending,1);
}
void silence(void){if(queue){AudioQueueStop(queue,true);AudioQueueDispose(queue,true);queue=NULL;}atomic_store(&pending,0);}
int audio(void *data,int len){
 if(!queue){
  AudioObjectPropertyAddress a={kAudioHardwarePropertyDevices,kAudioObjectPropertyScopeGlobal,kAudioObjectPropertyElementMain};
  AudioDeviceID devices[128];UInt32 bytes=sizeof(devices);
  if(AudioObjectGetPropertyData(kAudioObjectSystemObject,&a,0,NULL,&bytes,devices))return 0;
  CFStringRef uid=NULL;
  for(int i=0;i<bytes/sizeof(AudioDeviceID);i++){
   CFStringRef name=NULL;UInt32 n=sizeof(name);a.mSelector=kAudioObjectPropertyName;
   if(AudioObjectGetPropertyData(devices[i],&a,0,NULL,&n,&name)||!name)continue;
   int match=CFEqual(name,CFSTR("BlackHole 2ch"));CFRelease(name);
   if(match){a.mSelector=kAudioDevicePropertyDeviceUID;AudioObjectGetPropertyData(devices[i],&a,0,NULL,&n,&uid);break;}
  }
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
