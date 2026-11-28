// Touchque Mobile SDK for React Native: your app becomes the approver of your
// users (white-label). A thin layer over the native iOS and Android SDKs
// (TouchqueBridge): enrollment, end-to-end encrypted requests, approvals
// signed by the Secure Enclave / Android Keystore, Vishing Shield, Second
// Thought, offline codes and the drop-in native approval screens.
//
//   await Touchque.configure();
//   await Touchque.presentApprovals({ accent: '#FF6600' });   // drop-in screens
//   await Touchque.enroll(tokenFromYourBackend);
//   // push: Touchque.setPushToken(token); Touchque.handlePush(message.data)

import { useSyncExternalStore } from 'react';
import { NativeEventEmitter, NativeModules, Platform } from 'react-native';
import type {
  TouchqueConfig,
  TouchqueEnrollment,
  TouchqueEvent,
  TouchqueOfflineChallenge,
  TouchqueOfflineCode,
  TouchqueOutcome,
  TouchqueReconfirmation,
  TouchqueRejectReason,
  TouchqueRequest,
  TouchqueState,
  TouchqueTheme,
} from './types';

export type * from './types';

const FEATURE_REFUSALS: Record<string, 'not_in_plan' | 'read_only' | 'off'> = {
  feature_not_in_plan: 'not_in_plan',
  feature_read_only: 'read_only',
  feature_off: 'off',
};

/**
 * A failed call. `code` is stable, for example "authentication_cancelled", "not_enrolled", "invalid_number",
 * "insecure_base_url", "tls_pin_mismatch", "offline_not_ready", "not_for_this_phone", "offline_qr_invalid",
 * "offline_keys_renewed" or a code from the Touchque API (the README lists them).
 */
export class TouchqueError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'TouchqueError';
    this.code = code;
  }

  /**
   * Set when Touchque refuses the call because the Mobile SDK is not enabled for
   * your workspace: `off` (code `feature_off`: the Mobile SDK is not available
   * on this Touchque service), `not_in_plan` (`feature_not_in_plan`: not in your
   * organization's plan) or `read_only` (`feature_read_only`: being turned off,
   * reads work and changes are refused). Undefined for every other error.
   * Retrying does not help: keep your app's other sign-in steps and tell the
   * user that approving in the app is not available. An enrollment already on
   * the phone stays.
   */
  get featureRefusal(): 'not_in_plan' | 'read_only' | 'off' | undefined {
    return FEATURE_REFUSALS[this.code];
  }
}

interface NativeTouchque {
  call(method: string, args: Record<string, unknown>): Promise<unknown>;
  addListener(eventName: string): void;
  removeListeners(count: number): void;
}

const LINKING_ERROR =
  "The Touchque native module is not linked. Run `pod install` in ios/ and rebuild the app (Expo: `npx expo prebuild`); Expo Go can't load it.";

function native(): NativeTouchque {
  const module = NativeModules.TouchqueNative as NativeTouchque | undefined;
  if (!module) throw new TouchqueError('not_linked', LINKING_ERROR);
  return module;
}

async function call<T>(method: string, args: Record<string, unknown> = {}): Promise<T> {
  try {
    return (await native().call(method, args)) as T;
  } catch (error) {
    if (error instanceof TouchqueError) throw error;
    const e = error as { code?: unknown; message?: unknown };
    throw new TouchqueError(typeof e?.code === 'string' ? e.code : 'unknown', typeof e?.message === 'string' ? e.message : String(error));
  }
}

// ── State, events and hooks ─────────────────────────────────────────────────

const EMPTY: TouchqueState = {
  platform: Platform.OS === 'ios' ? 'ios' : 'android',
  version: '',
  enrollment: null,
  requests: [],
  connectionState: 'disconnected',
  dueReconfirmation: null,
  pendingReconfirmations: [],
  onCall: false,
  screenShared: false,
  keysLost: false,
};

let state: TouchqueState = EMPTY;
const stateListeners = new Set<() => void>();
const eventListeners = new Set<(event: TouchqueEvent) => void>();
let emitter: NativeEventEmitter<{ TouchqueEvent: [Record<string, unknown>] }> | null = null;

function setState(next: TouchqueState) {
  state = next;
  stateListeners.forEach((listener) => listener());
}

/** Native events arrive as { type, ...body }; a "state" event's body is the snapshot. */
function receive(raw: Record<string, unknown>) {
  const { type, ...body } = raw;
  const event = (type === 'state' ? { type, state: body } : raw) as TouchqueEvent;
  if (event.type === 'state') setState(event.state);
  eventListeners.forEach((listener) => listener(event));
}

function listen() {
  if (emitter) return;
  emitter = new NativeEventEmitter<{ TouchqueEvent: [Record<string, unknown>] }>(native());
  emitter.addListener('TouchqueEvent', receive);
}

function idOf(value: string | { id: string } | { requestId: string }): string {
  if (typeof value === 'string') return value;
  return 'id' in value ? value.id : value.requestId;
}

/** Codes that refresh on their own (see `Touchque.startOfflineCodes`). */
export interface TouchqueOfflineCodes {
  readonly code: TouchqueOfflineCode;
  /** The code for now (no prompt): call when `code.validUntil` has passed. */
  next(): Promise<TouchqueOfflineCode>;
  /** Forget the key (call when the code leaves the screen). */
  stop(): Promise<void>;
}

export const Touchque = {
  /**
   * Call once at start-up, before anything else (again after a JavaScript
   * reload is fine). Starts the event stream and returns the current state.
   * `config.baseUrl` defaults to https://api.touchque.com. It must be https;
   * a debug build also takes plain http to localhost, 127.0.0.1, [::1] or
   * 10.0.2.2. Any other URL fails here with the code `insecure_base_url`.
   */
  async configure(config: TouchqueConfig = {}): Promise<TouchqueState> {
    listen();
    const next = await call<TouchqueState>('configure', { ...config });
    setState(next);
    return next;
  },

  /** The latest state (from the last event); `useTouchque()` in components. */
  getState(): TouchqueState {
    return state;
  },

  /** Reads the state from the native SDK now. */
  async refreshState(): Promise<TouchqueState> {
    const next = await call<TouchqueState>('state');
    setState(next);
    return next;
  },

  /**
   * Makes this app the approver of the user your backend issued `token` for
   * (POST /mobile/enrollments; every Touchque server SDK has it, for example
   * `tq.mobile.createEnrollment({ externalUsername })` in @touchque/node). The
   * token works once and expires after 10 minutes by default. Creates the
   * hardware key, proves the app (App Attest / Key Attestation) and links it.
   * Fails with `error.featureRefusal` set when the Mobile SDK is not enabled
   * for your workspace.
   */
  enroll(token: string): Promise<TouchqueEnrollment> {
    return call('enroll', { token });
  },

  /** The user signs out of your app: this phone stops approving for them. */
  async unenroll(): Promise<void> {
    await call('unenroll');
  },

  /** Asks Touchque whether this phone is still the user's approver. */
  refreshEnrollment(): Promise<TouchqueEnrollment | null> {
    return call('refreshEnrollment');
  },

  /**
   * Your app's APNs token (hex) / FCM token. Touchque sends the push to it with
   * your workspace's own APNs key / FCM service account, or puts it in the
   * signed MOBILE_PUSH webhook for your backend to send.
   */
  async setPushToken(token: string): Promise<void> {
    await call('setPushToken', { token });
  },

  /**
   * Pass every notification's data here. Resolves false when it is not
   * Touchque's. The request itself comes over the encrypted connection, never in the push.
   */
  handlePush(data: Record<string, unknown>): Promise<boolean> {
    return call('handlePush', { data });
  },

  /** Whether a notification's data is Touchque's (the "touchque" key your backend copied from the webhook). */
  isTouchquePush(data: Record<string, unknown> | null | undefined): boolean {
    const raw = data?.touchque;
    if (raw && typeof raw === 'object') return 'v' in raw;
    if (typeof raw !== 'string') return false;
    try {
      const parsed = JSON.parse(raw);
      return parsed !== null && typeof parsed === 'object' && 'v' in parsed;
    } catch {
      return false;
    }
  },

  async connect(): Promise<void> {
    await call('connect');
  },

  async disconnect(): Promise<void> {
    await call('disconnect');
  },

  /**
   * Approves after Face ID / BiometricPrompt. `number`: what the other screen
   * shows (number matching). `code`: the code the user received, when the
   * request asks for one. `answers`: yes (true) / no (false) to each of
   * `request.questions`, by id. The hardware key signs exactly what was shown.
   * A `refused` outcome with `retryable: true` left the request open: let the
   * user try again.
   */
  approve(
    request: TouchqueRequest | string,
    options: { number?: string; code?: string; answers?: Record<string, boolean> } = {},
  ): Promise<TouchqueOutcome> {
    return call('approve', { requestId: idOf(request), ...options });
  },

  /** "not_me" and "coached" also freeze the user's approvals and tell your backend. */
  reject(request: TouchqueRequest | string, reason: TouchqueRejectReason = 'decline'): Promise<TouchqueOutcome> {
    return call('reject', { requestId: idOf(request), reason });
  },

  /** Answers "Was this you?": yes is signed (refused while a call goes on); no takes the approval back. */
  async reconfirm(item: TouchqueReconfirmation | string, yes: boolean): Promise<void> {
    await call('reconfirm', { requestId: idOf(item), yes });
  },

  /** Ask again later (it stays pending for up to 12 hours). */
  async postponeReconfirmation(): Promise<void> {
    await call('postponeReconfirmation');
  },

  /**
   * A time-based code for when the phone is offline (one biometric prompt).
   * Fails with `offline_not_ready` when the phone has no usable offline key.
   */
  offlineCode(): Promise<TouchqueOfflineCode> {
    return call('offlineCode');
  },

  /** One biometric prompt, then a fresh code every 30 seconds until `stop()`. Fails like `offlineCode`. */
  async startOfflineCodes(): Promise<TouchqueOfflineCodes> {
    const started = await call<{ handle: string; code: TouchqueOfflineCode }>('startOfflineCodes');
    let code = started.code;
    return {
      get code() {
        return code;
      },
      async next() {
        code = await call<TouchqueOfflineCode>('nextOfflineCode', { handle: started.handle });
        return code;
      },
      async stop() {
        await call('stopOfflineCodes', { handle: started.handle });
      },
    };
  },

  /**
   * Opens a Touchque offline QR your app scanned (no prompt). Fails with
   * `offline_qr_invalid` (not a Touchque offline QR, damaged or of a version
   * this SDK does not read), `not_for_this_phone` (made for another phone or
   * user: it may be fake), `offline_keys_renewed` (made for keys this phone has
   * renewed since) or `offline_not_ready`.
   */
  openOfflineQR(text: string): Promise<TouchqueOfflineChallenge> {
    return call('openOfflineQR', { text });
  },

  /**
   * The code to type on the other screen (biometric prompt). `pick`: the number chosen, with number matching.
   * Fails with `offline_not_ready` when the phone has no usable offline key.
   */
  offlineQRCode(challenge: TouchqueOfflineChallenge | string, pick?: string): Promise<string> {
    return call('offlineQRCode', { challengeId: idOf(challenge), pick });
  },

  /**
   * The drop-in native screens: every request and "Was this you?" shows over
   * your app, one at a time, in your brand. Call once after `configure`.
   */
  async presentApprovals(theme: TouchqueTheme = {}): Promise<void> {
    await call('presentApprovals', { theme });
  },

  async dismissApprovals(): Promise<void> {
    await call('dismissApprovals');
  },

  /** The native offline code screen, over your app. */
  async showOfflineCode(theme: TouchqueTheme = {}): Promise<void> {
    await call('showOfflineCode', { theme });
  },

  /**
   * Every event: "state", "request" (new), "outcome", "unenrolled". Events flow
   * once `configure()` has started the native event stream.
   */
  addListener(listener: (event: TouchqueEvent) => void): { remove(): void } {
    eventListeners.add(listener);
    return { remove: () => eventListeners.delete(listener) };
  },
};

function subscribe(listener: () => void) {
  stateListeners.add(listener);
  return () => stateListeners.delete(listener);
}

/** The SDK's state; re-renders on every change. */
export function useTouchque(): TouchqueState {
  return useSyncExternalStore(subscribe, Touchque.getState, Touchque.getState);
}

/** Requests waiting for the user, newest first (for your own approval screens). */
export function useTouchqueRequests(): TouchqueRequest[] {
  return useTouchque().requests;
}

export default Touchque;
