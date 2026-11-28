// The Objective-C face of TouchqueNative.swift for React Native.
#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>

@interface RCT_EXTERN_MODULE(TouchqueNative, RCTEventEmitter)

RCT_EXTERN_METHOD(call:(NSString *)method
                  args:(NSDictionary *)args
                  resolve:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject)

@end
