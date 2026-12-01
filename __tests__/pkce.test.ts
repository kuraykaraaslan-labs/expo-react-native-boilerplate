import * as Crypto from "expo-crypto";
import { PKCE_VERIFIER_BYTES, base64UrlEncode, codeChallengeS256, createCodeVerifier, createPkcePair } from "@/libs/pkce";

// Node's own encoder and hash as the reference (the app code runs on Hermes, without them).
type NodeBuffer = { toString: (encoding: string) => string };
const { Buffer } = jest.requireActual<{ Buffer: { from: (data: Uint8Array | string, encoding?: string) => NodeBuffer } }>("buffer");
const { createHash } = jest.requireActual<{ createHash: (a: string) => { update: (d: string, e: string) => { digest: (e: string) => string } } }>("crypto");

describe("base64url", () => {
  it("matches Node's encoder for every padding length, without padding", () => {
    for (const length of [0, 1, 2, 3, 4, 5, 31, 32, 33]) {
      const bytes = Uint8Array.from({ length }, (_, i) => (i * 97 + 251) & 255);
      expect(base64UrlEncode(bytes)).toBe(Buffer.from(bytes).toString("base64url"));
    }
  });

  it("uses - and _ instead of + and /", () => {
    expect(base64UrlEncode(Uint8Array.from([0xfb, 0xff, 0xbf]))).toBe("-_-_");
  });
});

describe("verifier", () => {
  it("is base64url of 32 random bytes: 43 characters from the RFC 7636 alphabet", () => {
    const verifier = createCodeVerifier();
    expect(Crypto.getRandomBytes).toHaveBeenCalledWith(PKCE_VERIFIER_BYTES);
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("is fresh every time", () => {
    expect(createCodeVerifier()).not.toBe(createCodeVerifier());
  });
});

describe("S256 challenge", () => {
  it("is base64url(SHA-256(ASCII verifier))", async () => {
    const verifier = "dBjftJeZ4CVP-mJ92K27uhbUJU1p1r_wW1gFWFOEjXk";
    const expected = createHash("sha256").update(verifier, "ascii").digest("base64url");
    await expect(codeChallengeS256(verifier)).resolves.toBe(expected);
    expect(Crypto.digest).toHaveBeenCalledWith(Crypto.CryptoDigestAlgorithm.SHA256, expect.any(Uint8Array));
  });

  it("a pair's challenge is derived from its own verifier", async () => {
    const { verifier, challenge } = await createPkcePair();
    expect(challenge).toBe(await codeChallengeS256(verifier));
    expect(challenge).not.toBe(verifier);
  });
});
