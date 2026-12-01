import * as Crypto from "expo-crypto";

// ============================================================================
// PKCE (RFC 7636) with S256. The verifier stays on the device: only the
// challenge goes out when the flow starts, the verifier only with the code.
// ============================================================================

/** Random bytes behind a verifier: 32 bytes give the 43-character minimum of RFC 7636. */
export const PKCE_VERIFIER_BYTES = 32;

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** Unpadded base64url (RFC 4648 §5) of `bytes`. */
export function base64UrlEncode(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const n = (a << 16) | (b << 8) | c;
    out += ALPHABET[(n >> 18) & 63] + ALPHABET[(n >> 12) & 63];
    if (i + 1 < bytes.length) out += ALPHABET[(n >> 6) & 63];
    if (i + 2 < bytes.length) out += ALPHABET[n & 63];
  }
  return out;
}

/** A fresh high-entropy verifier: base64url of 32 random bytes (43 characters). */
export function createCodeVerifier(): string {
  return base64UrlEncode(Crypto.getRandomBytes(PKCE_VERIFIER_BYTES));
}

/** The S256 challenge: base64url(SHA-256(ASCII verifier)). */
export async function codeChallengeS256(verifier: string): Promise<string> {
  const ascii = Uint8Array.from(verifier, (ch) => ch.charCodeAt(0));
  const digest = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, ascii);
  return base64UrlEncode(new Uint8Array(digest));
}

export type PkcePair = { verifier: string; challenge: string };

export async function createPkcePair(): Promise<PkcePair> {
  const verifier = createCodeVerifier();
  return { verifier, challenge: await codeChallengeS256(verifier) };
}
