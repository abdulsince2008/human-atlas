import firebaseConfig from '../firebase-applet-config.json';

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export function utf8ToBytes(str: string): Uint8Array {
  return textEncoder.encode(str);
}

export function bytesToUtf8(bytes: Uint8Array): string {
  return textDecoder.decode(bytes);
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function hexToBytes(hex: string): Uint8Array | null {
  const clean = hex.trim().toLowerCase();
  if (clean.length % 2 !== 0 || !/^[0-9a-f]*$/.test(clean)) return null;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < clean.length; i += 2) {
    out[i / 2] = Number.parseInt(clean.slice(i, i + 2), 16);
  }
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

export function base64ToBytes(b64: string): Uint8Array {
  const normalized = b64.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export function base64UrlEncode(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlDecode(str: string): Uint8Array {
  return base64ToBytes(str);
}

export function randomHexId(byteLength: number): string {
  const buf = new Uint8Array(byteLength);
  crypto.getRandomValues(buf);
  return bytesToHex(buf);
}

export function safeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export function safeEqualStrings(a: string, b: string): boolean {
  return safeEqualBytes(utf8ToBytes(a), utf8ToBytes(b));
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export async function hmacSha256Raw(keyBytes: Uint8Array, message: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(keyBytes),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, toArrayBuffer(utf8ToBytes(message)));
  return new Uint8Array(sig);
}

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const raw = await hmacSha256Raw(utf8ToBytes(secret), message);
  return bytesToHex(raw);
}

export async function hmacSha256Base64Url(secret: string, message: string): Promise<string> {
  const raw = await hmacSha256Raw(utf8ToBytes(secret), message);
  return base64UrlEncode(raw);
}

export async function signAccountTokenEdge(
  accountId: string,
  secret: string,
  issuedAt = Date.now(),
): Promise<string> {
  const body = base64UrlEncode(utf8ToBytes(JSON.stringify({ accountId, issuedAt })));
  const sig = await hmacSha256Base64Url(secret, body);
  return `${body}.${sig}`;
}

export async function verifyAccountTokenEdge(
  token: string | undefined | null,
  secret: string,
): Promise<{ accountId: string } | null> {
  if (!token || typeof token !== 'string' || !secret) return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  const expectedSig = await hmacSha256Base64Url(secret, body);
  if (!safeEqualStrings(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(bytesToUtf8(base64UrlDecode(body))) as { accountId?: unknown };
    if (
      typeof parsed.accountId === 'string' &&
      /^acct_[a-zA-Z0-9_-]{8,64}$/.test(parsed.accountId)
    ) {
      return { accountId: parsed.accountId };
    }
    return null;
  } catch {
    return null;
  }
}

export interface VerifiedFirebaseIdentity {
  uid: string;
  email: string | null;
  emailVerified: boolean;
}

interface JwkKey {
  kid: string;
  kty: string;
  alg?: string;
  use?: string;
  n?: string;
  e?: string;
}

interface CachedJwks {
  keys: Record<string, JsonWebKey>;
  expiresAt: number;
}

let cachedJwks: CachedJwks | null = null;

async function fetchGoogleSecureTokenJwks(): Promise<Record<string, JsonWebKey> | null> {
  const now = Date.now();
  if (cachedJwks && now < cachedJwks.expiresAt) {
    return cachedJwks.keys;
  }
  try {
    const res = await fetch(
      'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com',
    );
    if (!res.ok) return null;
    const body = (await res.json()) as { keys?: JwkKey[] };
    const map: Record<string, JsonWebKey> = {};
    for (const k of body.keys ?? []) {
      if (k.kid) {
        map[k.kid] = k as JsonWebKey;
      }
    }
    const cc = res.headers.get('cache-control') ?? '';
    const match = /max-age=(\d+)/i.exec(cc);
    const maxAgeSec = match ? Math.max(60, Math.min(86_400, Number(match[1]))) : 3600;
    cachedJwks = { keys: map, expiresAt: now + maxAgeSec * 1000 };
    return map;
  } catch {
    return null;
  }
}

export async function verifyFirebaseIdTokenEdge(
  idToken: string | undefined | null,
  configuredProjectId?: string | null,
): Promise<VerifiedFirebaseIdentity | null> {
  if (!idToken || typeof idToken !== 'string') return null;
  const projectId = configuredProjectId?.trim() || firebaseConfig.projectId?.trim() || null;
  if (!projectId) return null;

  const segments = idToken.trim().split('.');
  if (segments.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = segments;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  try {
    const header = JSON.parse(bytesToUtf8(base64UrlDecode(headerB64))) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || !header.kid) return null;

    const jwks = await fetchGoogleSecureTokenJwks();
    const jwk = jwks?.[header.kid];
    if (!jwk) return null;

    const cryptoKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    );

    const sigBytes = base64UrlDecode(sigB64);
    const dataBytes = utf8ToBytes(`${headerB64}.${payloadB64}`);
    const validSig = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      cryptoKey,
      toArrayBuffer(sigBytes),
      toArrayBuffer(dataBytes),
    );
    if (!validSig) return null;

    const payload = JSON.parse(bytesToUtf8(base64UrlDecode(payloadB64))) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
    };

    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.aud !== projectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) return null;
    if (typeof payload.sub !== 'string' || !payload.sub.trim() || payload.sub.length > 128) {
      return null;
    }
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;

    return {
      uid: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : null,
      emailVerified: Boolean(payload.email_verified),
    };
  } catch {
    return null;
  }
}
