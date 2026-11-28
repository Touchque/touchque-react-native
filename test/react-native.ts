// A stand-in for react-native in unit tests: a fake TouchqueNative module and event emitter.
type Listener = (event: Record<string, unknown>) => void;

export const calls: { method: string; args: Record<string, unknown> }[] = [];
export const replies: Record<string, unknown> = {};
export const failures: Record<string, { code: string; message: string }> = {};
const listeners: Listener[] = [];

export const NativeModules: Record<string, unknown> = {
  TouchqueNative: {
    async call(method: string, args: Record<string, unknown>) {
      calls.push({ method, args });
      const failure = failures[method];
      if (failure) throw Object.assign(new Error(failure.message), { code: failure.code });
      return replies[method] ?? null;
    },
    addListener() {},
    removeListeners() {},
  },
};

export class NativeEventEmitter {
  constructor(_module?: unknown) {}

  addListener(_name: string, listener: Listener) {
    listeners.push(listener);
    return { remove() {} };
  }
}

/** What the native side would send. */
export function emitNative(event: Record<string, unknown>) {
  listeners.forEach((listener) => listener(event));
}

export const Platform = { OS: 'ios' };
