// Where the example connects. Set these before you run the app (see README.md).

// The value this file ships with: the app asks you to set SHOP_URL until you do.
export const PLACEHOLDER_URL = 'https://demo-backend.example.com';

// Your Demo Shop backend (backend/server.mjs, see README.md): it holds your Touchque API key. On the iOS
// simulator use http://localhost:PORT, on the Android emulator http://10.0.2.2:PORT (PORT is 4600 unless
// you set it); a phone needs your computer's address on a trusted network, or an https tunnel.
export const SHOP_URL: string = PLACEHOLDER_URL;

// The Touchque API. Leave undefined for https://api.touchque.com.
export const TOUCHQUE_URL: string | undefined = undefined;
