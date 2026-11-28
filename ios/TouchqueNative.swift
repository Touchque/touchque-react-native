//
//  TouchqueNative.swift
//  @touchque/react-native
//
//  Moves calls and events between JavaScript and TouchqueBridge (the Touchque
//  pod's Bridge subspec), which does the work.
//

import Foundation
import React
import Touchque

@objc(TouchqueNative)
final class TouchqueNative: RCTEventEmitter {
    private var hasListeners = false

    override init() {
        super.init()
        DispatchQueue.main.async {
            TouchqueBridge.shared.emit = { [weak self] name, body in self?.send(name, body) }
        }
    }

    override static func requiresMainQueueSetup() -> Bool { true }

    override func supportedEvents() -> [String]! { ["TouchqueEvent"] }

    override func startObserving() { hasListeners = true }

    override func stopObserving() { hasListeners = false }

    private func send(_ name: String, _ body: [String: Any]) {
        guard hasListeners else { return }
        var event = body
        event["type"] = name
        sendEvent(withName: "TouchqueEvent", body: event)
    }

    @objc(call:args:resolve:reject:)
    func call(_ method: String, args: NSDictionary?, resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
        let arguments = args as? [String: Any] ?? [:]
        Task { @MainActor in
            do {
                resolve(try await TouchqueBridge.shared.call(method, arguments))
            } catch let error as TouchqueBridgeError {
                reject(error.code, error.message, nil)
            } catch {
                reject("unknown", error.localizedDescription, error)
            }
        }
    }
}
