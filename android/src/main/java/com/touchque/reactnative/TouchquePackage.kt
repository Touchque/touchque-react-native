package com.touchque.reactnative

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

/** Autolinking adds this package. TouchqueNative is a legacy native module (React Native runs it through its interop layer). */
class TouchquePackage : ReactPackage {
    @Suppress("OVERRIDE_DEPRECATION") // ReactPackage until the module moves to a TurboModule spec
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> = listOf(TouchqueModule(reactContext))

    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
