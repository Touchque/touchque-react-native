package com.touchque.reactnative

import android.app.Activity
import android.content.pm.ApplicationInfo
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.touchque.sdk.bridge.TouchqueBridge
import com.touchque.sdk.bridge.TouchqueBridgeException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import java.lang.ref.WeakReference

/** Moves calls and events between JavaScript and TouchqueBridge, which does the work. */
class TouchqueModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context), LifecycleEventListener {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    init {
        context.addLifecycleEventListener(this)
        TouchqueBridge.emit = { name, body -> send(name, body) }
    }

    override fun getName() = "TouchqueNative"

    @ReactMethod
    fun call(method: String, args: ReadableMap?, promise: Promise) {
        if (method in DEBUG_ONLY && !debuggable) {
            promise.reject("unknown_method", "Touchque has no method \"$method\" in a release build.")
            return
        }
        scope.launch {
            setActivity(context.currentActivity)
            try {
                promise.resolve(toJs(TouchqueBridge.call(context.applicationContext, method, args?.toHashMap().orEmpty())))
            } catch (e: TouchqueBridgeException) {
                promise.reject(e.code, e.message, e)
            } catch (e: Exception) {
                promise.reject("unknown", e.message ?: e.toString(), e)
            }
        }
    }

    // NativeEventEmitter's bookkeeping (events go through RCTDeviceEventEmitter).
    @ReactMethod
    fun addListener(eventName: String) {}

    @ReactMethod
    fun removeListeners(count: Double) {}

    override fun onHostResume() = setActivity(context.currentActivity)

    override fun onHostPause() {}

    override fun onHostDestroy() = setActivity(null)

    override fun invalidate() {
        context.removeLifecycleEventListener(this)
        super.invalidate()
    }

    /**
     * Hands TouchqueBridge a different activity only. Its setActivity forgets the
     * approval overlay and adds a new one, so the same activity on every call and
     * resume stacked overlays, and every approval dialog showed once per overlay.
     */
    private fun setActivity(current: Activity?) {
        if (current === handedActivity?.get()) return
        handedActivity = current?.let { WeakReference(it) }
        TouchqueBridge.setActivity(current)
    }

    /** Debuggable builds only (FLAG_DEBUGGABLE): the end-to-end test hooks in DEBUG_ONLY. */
    private val debuggable: Boolean
        get() = (context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0

    private fun send(name: String, body: Map<String, Any?>) {
        if (!context.hasActiveReactInstance()) return
        context.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit("TouchqueEvent", Arguments.makeNativeMap(body + ("type" to name)))
    }

    private fun toJs(value: Any?): Any? = when (value) {
        is Map<*, *> -> @Suppress("UNCHECKED_CAST") Arguments.makeNativeMap(value as Map<String, Any?>)
        is List<*> -> Arguments.makeNativeArray(value)
        is Long -> value.toDouble()
        is Int -> value.toDouble()
        else -> value
    }

    private companion object {
        /** Test hooks of TouchqueBridge ("simulateCall": pretend a phone call for Vishing Shield tests). */
        val DEBUG_ONLY = setOf("simulateCall")

        /** The activity TouchqueBridge has (it outlives this module across JavaScript reloads). */
        var handedActivity: WeakReference<Activity>? = null
    }
}
