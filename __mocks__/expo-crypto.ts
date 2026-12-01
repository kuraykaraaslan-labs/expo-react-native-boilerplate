// expo-crypto is native; under Jest its two calls the app uses are backed by Node's crypto.
type NodeHash = { update: (data: Uint8Array) => NodeHash; digest: () => Uint8Array };
const nodeCrypto = jest.requireActual<{ createHash: (algorithm: string) => NodeHash; randomBytes: (size: number) => Uint8Array }>("crypto");

export enum CryptoDigestAlgorithm {
  SHA256 = "SHA-256",
}

export const getRandomBytes = jest.fn((byteCount: number) => new Uint8Array(nodeCrypto.randomBytes(byteCount)));

export const digest = jest.fn(async (_algorithm: CryptoDigestAlgorithm, data: Uint8Array) => {
  const out = new Uint8Array(nodeCrypto.createHash("sha256").update(data).digest());
  return out.buffer;
});
