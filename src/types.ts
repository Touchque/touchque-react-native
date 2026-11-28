// What the Touchque Mobile SDK reports, as plain values. Times are
// milliseconds since 1970 (`new Date(request.expiresAt)`); absent values are null.

/** A request your user is asked to approve (a sign-in, a payment, a new address, an AI agent's request…). */
export interface TouchqueRequest {
  id: string;
  /** The action type key ("LOGIN", "CHANGE_ADDRESS", …). */
  type: string;
  /** The action type's display name, e.g. "Change delivery address". */
  title: string;
  summary: string;
  /** The workspace marked this action type critical. */
  critical: boolean;
  externalUsername: string;
  integrationId: string;
  companyName: string;
  /** The workspace's brand color (hex). */
  brandColor: string;
  referenceId: string | null;
  createdAt: number;
  expiresAt: number;
  /** Rendered by the Touchque server; the approval signs them exactly as shown. */
  details: { label: string; value: string }[];
  origin: {
    location: string | null;
    ip: string | null;
    browser: string | null;
    os: string | null;
    /** "mobile" | "tablet" | "desktop" */
    deviceType: string | null;
    /** e.g. "Chrome · Windows" */
    summary: string | null;
  };
  /** Number matching: how many digits the user types from the other screen (the number never reaches the phone). */
  numberDigits: number | null;
  /** What the server noticed (never the score). */
  risk: { level: 'none' | 'elevated' | 'high'; reasons: string[] } | null;
  /** Mirror Alarm: isPhishing means the page that asked is a fake site; approving is impossible. */
  mirror: { verdict: string; host: string | null; isPhishing: boolean } | null;
  /** The user types back a code they received (encrypted on the phone). */
  codeReply: { channel: string | null; target: string | null; minLength: number; maxLength: number; numeric: boolean } | null;
  /** Vishing Shield: the phone's call and screen-share context is signed with the approval. */
  callAware: boolean;
  /** Second Thought: at most two yes/no questions; each needs an answer before approve. */
  questions: { id: string; text: string }[];
}

export interface TouchqueEnrollment {
  deviceId: string;
  externalUsername: string;
  integrationId: string;
  companyName: string;
  brandColor: string;
  /** Approvals are signed by a Secure Enclave / Android Keystore key. */
  hardwareKey: boolean;
  /** "apple-appattest" / "android-key" when the app was proven genuine at enrollment. */
  attestation: string | null;
}

/**
 * How a decision ended. `provisional`: approved during a call or with a risky answer; "Was this you?" follows.
 * `refused`: Touchque (or the phone) did not take the answer; `code` says why.
 */
export type TouchqueOutcome =
  | { status: 'approved'; provisional: boolean }
  | { status: 'rejected' }
  | {
      status: 'refused';
      code: string | null;
      /** Touchque's text for developers. Show your own text to the user. */
      message: string;
      /**
       * True when nothing was denied and the user can simply try again: the request stays in `requests` until it
       * is answered or expires (no connection yet, no answer in time, a check Touchque wants done once more, a
       * short outage). False when the request is over.
       */
      retryable?: boolean;
    };

/** "decline" is a plain no; "not_me" and "coached" also freeze approvals and tell your backend. */
export type TouchqueRejectReason = 'decline' | 'not_me' | 'coached';

/** An approval given during a call (or with a risky answer), waiting for "Was this you?". */
export interface TouchqueReconfirmation {
  requestId: string;
  title: string;
  companyName: string;
  approvedAt: number;
  context: string | null;
  situation: 'call' | 'screen' | 'remote' | 'answers';
}

export interface TouchqueOfflineCode {
  /** 7 characters; show `formatted` ("ABC-DEFG"). */
  code: string;
  formatted: string;
  validUntil: number;
  /** False when the phone has not reached Touchque since it restarted (the code follows the phone's clock). */
  anchored: boolean;
  clockSkewMs: number | null;
}

/** A Touchque offline QR (TQ2) opened on this phone. */
export interface TouchqueOfflineChallenge {
  id: string;
  companyName: string;
  externalUsername: string;
  type: string;
  title: string;
  critical: boolean;
  details: { label: string; value: string }[];
  location: string | null;
  device: string | null;
  ip: string | null;
  expiresAt: number;
  /** Number matching: the user picks the number shown under the QR. */
  numberChoices: string[] | null;
}

export type TouchqueConnectionState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

/** Everything the SDK knows right now; `useTouchque()` re-renders when it changes. */
export interface TouchqueState {
  platform: 'ios' | 'android';
  version: string;
  enrollment: TouchqueEnrollment | null;
  /** Requests waiting for the user, newest first. */
  requests: TouchqueRequest[];
  connectionState: TouchqueConnectionState;
  /** An approval whose "Was this you?" is due now. */
  dueReconfirmation: TouchqueReconfirmation | null;
  pendingReconfirmations: TouchqueReconfirmation[];
  onCall: boolean;
  /** iOS only (always false on Android): the screen is being shared, mirrored or recorded. */
  screenShared: boolean;
  /** The hardware key is gone (the screen lock was removed): enroll again. */
  keysLost: boolean;
}

export interface TouchqueConfig {
  /**
   * The Touchque API. Default https://api.touchque.com. https only; a debug build also takes plain http for
   * localhost, 127.0.0.1, [::1] and 10.0.2.2. Any other URL makes `configure` fail with the code
   * `insecure_base_url`. Connections to touchque.com and its subdomains are pinned to the root keys of Touchque's
   * certificate authorities (code `tls_pin_mismatch` when they don't match); any other host uses the system's trust.
   */
  baseUrl?: string;
  /** Stay connected while the app is in the foreground (requests arrive without a push). Default true. */
  connectInForeground?: boolean;
  /** The Face ID / BiometricPrompt title; {title} and {company} are filled in. Default "Approve: {title}". */
  promptTitle?: string;
  /** iOS: the Keychain service (default "com.touchque.sdk"). */
  keychainService?: string;
  /** iOS: a Keychain access group, to share the enrollment with app extensions. */
  keychainAccessGroup?: string;
}

/**
 * Your brand on the drop-in screens. Colors "#RRGGBB" or "#RRGGBBAA". `logo`:
 * a data: URL or a file path. `strings`: any text by name ("%s" placeholders;
 * maps such as `riskReasons` are merged with the defaults).
 */
export interface TouchqueTheme {
  accent?: string;
  onAccent?: string;
  background?: string;
  surface?: string;
  text?: string;
  secondaryText?: string;
  danger?: string;
  warning?: string;
  success?: string;
  cornerRadius?: number;
  displayName?: string;
  logo?: string;
  strings?: Partial<TouchqueStrings>;
}

export interface TouchqueStrings {
  asking: string;
  approve: string;
  deny: string;
  notMe: string;
  coached: string;
  typeNumber: string;
  typeCode: string;
  codeFrom: Record<string, string>;
  expired: string;
  from: string;
  critical: string;
  onCallTitle: string;
  onCallBody: string;
  phishingTitle: string;
  phishingBody: string;
  riskTitle: string;
  riskReasons: Record<string, string>;
  approved: string;
  approvedProvisional: string;
  yes: string;
  no: string;
  denied: string;
  reported: string;
  /**
   * The line for a refusal, by its code: the final ones on the result screen, the retryable ones (`retryable: true`)
   * next to the buttons while the request stays open. The defaults have an English line for every retryable code.
   */
  refused: Record<string, string>;
  /** iOS only: the line for a retryable refusal whose code has no line in `refused`. */
  retry: string;
  close: string;
  reconfirmTitle: string;
  reconfirmBody: string;
  reconfirmSituation: Record<string, string>;
  reconfirmYes: string;
  reconfirmNo: string;
  reconfirmLater: string;
  reconfirmDoneYes: string;
  reconfirmDoneNo: string;
  offlineTitle: string;
  offlineBody: string;
  offlineShow: string;
  offlineClockOff: string;
  /** iOS only. */
  expiresIn: string;
  /** iOS only. */
  screenSharedTitle: string;
  /** iOS only. */
  screenSharedBody: string;
  /** The Approve button after a refusal the user can try again. */
  tryAgain: string;
  /** The small line under every screen. Translate it if you like, but keep the name Touchque: a text without it shows "Secured by Touchque". */
  securedBy: string;
}

export type TouchqueEvent =
  | { type: 'state'; state: TouchqueState }
  | { type: 'request'; request: TouchqueRequest }
  | { type: 'outcome'; requestId: string; outcome: TouchqueOutcome }
  | { type: 'unenrolled'; reason: string };
