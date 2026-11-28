import { beforeEach, describe, expect, it } from 'vitest';
import * as sdk from '../src/index';
import { Touchque, TouchqueError } from '../src/index';
import type { TouchqueState } from '../src/types';
import { calls, emitNative, failures, replies } from './react-native';

const state = (over: Partial<TouchqueState> = {}): TouchqueState => ({
  platform: 'ios', version: '1.0.0', enrollment: null, requests: [], connectionState: 'connected',
  dueReconfirmation: null, pendingReconfirmations: [], onCall: false, screenShared: false, keysLost: false, ...over,
});

beforeEach(() => {
  calls.length = 0;
  for (const k of Object.keys(failures)) delete failures[k];
});

describe('@touchque/react-native', () => {
  it('configures, then follows the native state events', async () => {
    replies.configure = state();
    const seen: string[] = [];
    Touchque.addListener((e) => seen.push(e.type));
    await Touchque.configure({ baseUrl: 'https://touchque.example.com', promptTitle: 'Approve: {title}' });
    expect(calls[0]).toEqual({ method: 'configure', args: { baseUrl: 'https://touchque.example.com', promptTitle: 'Approve: {title}' } });
    expect(Touchque.getState().connectionState).toBe('connected');

    emitNative({ type: 'state', ...state({ onCall: true }) });
    expect(Touchque.getState().onCall).toBe(true);
    expect(Touchque.getState()).not.toHaveProperty('type');
    emitNative({ type: 'outcome', requestId: 'r1', outcome: { status: 'rejected' } });
    expect(seen).toEqual(['state', 'outcome']);
  });

  it('sends requests by id and the options as given', async () => {
    replies.approve = { status: 'approved', provisional: false };
    const outcome = await Touchque.approve('r1', { number: '42', answers: { someone_guiding: false } });
    expect(outcome).toEqual({ status: 'approved', provisional: false });
    await Touchque.reject({ id: 'r2' } as never, 'coached');
    await Touchque.reconfirm({ requestId: 'r3' } as never, true);
    expect(calls.map((c) => [c.method, c.args])).toEqual([
      ['approve', { requestId: 'r1', number: '42', answers: { someone_guiding: false } }],
      ['reject', { requestId: 'r2', reason: 'coached' }],
      ['reconfirm', { requestId: 'r3', yes: true }],
    ]);
  });

  it('turns native rejections into TouchqueError with the stable code', async () => {
    failures.enroll = { code: 'token_used', message: 'This enrollment token was already used.' };
    const error = await Touchque.enroll('tqe_x').catch((e) => e);
    expect(error).toBeInstanceOf(TouchqueError);
    expect(error.code).toBe('token_used');
    expect(error.message).toBe('This enrollment token was already used.');
  });

  it('keeps an offline code session by its handle', async () => {
    replies.startOfflineCodes = { handle: 'h1', code: { code: 'ABCDEFG', formatted: 'ABC-DEFG' } };
    replies.nextOfflineCode = { code: 'HJKMNPQ', formatted: 'HJK-MNPQ' };
    const codes = await Touchque.startOfflineCodes();
    expect(codes.code.formatted).toBe('ABC-DEFG');
    await codes.next();
    expect(codes.code.formatted).toBe('HJK-MNPQ');
    await codes.stop();
    expect(calls.slice(1).map((c) => c.args)).toEqual([{ handle: 'h1' }, { handle: 'h1' }]);
  });

  it('recognises the push your backend forwards', () => {
    expect(Touchque.isTouchquePush({ touchque: '{"v":1,"k":"approval","did":"d1"}' })).toBe(true);
    expect(Touchque.isTouchquePush({ touchque: { v: 1 } })).toBe(true);
    expect(Touchque.isTouchquePush({ touchque: 'nope' })).toBe(false);
    expect(Touchque.isTouchquePush({ title: 'Sale' })).toBe(false);
    expect(Touchque.isTouchquePush(undefined)).toBe(false);
  });
});

describe('feature refusals', () => {
  it('tells a Mobile SDK refusal apart by its code', () => {
    expect(new TouchqueError('feature_not_in_plan', 'Not in the plan.').featureRefusal).toBe('not_in_plan');
    expect(new TouchqueError('feature_read_only', 'Read-only.').featureRefusal).toBe('read_only');
    expect(new TouchqueError('feature_off', 'Off.').featureRefusal).toBe('off');
    expect(new TouchqueError('network', 'No connection.').featureRefusal).toBeUndefined();
  });

  it('passes the refusal through from the native SDK', async () => {
    failures.enroll = { code: 'feature_off', message: 'This feature is not available yet.' };
    const error = await Touchque.enroll('tqe_x').catch((e) => e);
    expect(error).toBeInstanceOf(TouchqueError);
    expect(error.featureRefusal).toBe('off');
  });
});

describe('refusals and stable codes from the native SDKs', () => {
  it('passes retryable through on a refused outcome, from approve and from the outcome event', async () => {
    const refused = { status: 'refused', code: 'RISK_ENGINE_UNAVAILABLE', message: 'Verification service is temporarily unavailable.', retryable: true };
    replies.approve = refused;
    const outcome = await Touchque.approve('r1');
    expect(outcome).toEqual(refused);
    if (outcome.status === 'refused') expect(outcome.retryable).toBe(true);

    const seen: unknown[] = [];
    const listener = Touchque.addListener((e) => seen.push(e));
    emitNative({ type: 'outcome', requestId: 'r2', outcome: { status: 'refused', code: 'REQUEST_EXPIRED', message: 'Request expired', retryable: false } });
    listener.remove();
    expect(seen).toEqual([{ type: 'outcome', requestId: 'r2', outcome: { status: 'refused', code: 'REQUEST_EXPIRED', message: 'Request expired', retryable: false } }]);
  });

  it('fails configure with insecure_base_url and keeps the last state', async () => {
    replies.configure = state({ connectionState: 'connected' });
    await Touchque.configure();
    failures.configure = { code: 'insecure_base_url', message: 'Use an https URL for the Touchque API.' };
    const error = await Touchque.configure({ baseUrl: 'http://api.example.com' }).catch((e) => e);
    expect(error).toBeInstanceOf(TouchqueError);
    expect(error.code).toBe('insecure_base_url');
    expect(error.featureRefusal).toBeUndefined();
    expect(calls.at(-1)).toEqual({ method: 'configure', args: { baseUrl: 'http://api.example.com' } });
    expect(Touchque.getState().connectionState).toBe('connected');
  });

  it('keeps the offline codes', async () => {
    for (const code of ['offline_qr_invalid', 'not_for_this_phone', 'offline_keys_renewed', 'offline_not_ready']) {
      failures.openOfflineQR = { code, message: `Offline QR refused (${code}).` };
      const error = await Touchque.openOfflineQR('TQ2:x').catch((e) => e);
      expect(error).toBeInstanceOf(TouchqueError);
      expect(error.code).toBe(code);
    }
    failures.startOfflineCodes = { code: 'offline_not_ready', message: 'Offline codes are not ready on this phone.' };
    expect((await Touchque.startOfflineCodes().catch((e) => e)).code).toBe('offline_not_ready');
    failures.offlineQRCode = { code: 'offline_not_ready', message: 'Offline codes are not ready on this phone.' };
    expect((await Touchque.offlineQRCode('c1', '42').catch((e) => e)).code).toBe('offline_not_ready');
  });

  it('keeps tls_pin_mismatch apart from a network error', async () => {
    failures.enroll = { code: 'tls_pin_mismatch', message: 'The Touchque server certificate did not match.' };
    const error = await Touchque.enroll('tqe_x').catch((e) => e);
    expect(error).toBeInstanceOf(TouchqueError);
    expect(error.code).toBe('tls_pin_mismatch');
    expect(error.featureRefusal).toBeUndefined();
  });
});

describe('public API', () => {
  it('exports the SDK and no test hooks', () => {
    expect(Object.keys(sdk).sort()).toEqual(['Touchque', 'TouchqueError', 'default', 'useTouchque', 'useTouchqueRequests']);
    expect(sdk.default).toBe(Touchque);
    expect(Object.keys(Touchque)).not.toContain('simulateCall');
  });
});
