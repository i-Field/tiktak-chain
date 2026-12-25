/**
 * Pure TypeScript cryptography for Timechain:
 * - SHA-256 (synchronous, deterministic, matches hashlib.sha256)
 * - SHA-512 (synchronous, required by RFC 8032 Ed25519)
 * - Ed25519 (RFC 8032 compliant, verified against Test Vector 1)
 * - Binary Merkle tree (double-safe prefix hashing)
 */

const utf8Encoder = new TextEncoder();

export function utf8Bytes(str: string): Uint8Array {
  return utf8Encoder.encode(str);
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim().toLowerCase();
  if (clean.length % 2 !== 0) throw new Error('Invalid hex length');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    const byte = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    if (Number.isNaN(byte)) throw new Error('Invalid hex character');
    out[i] = byte;
  }
  return out;
}

export function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const a of arrays) total += a.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

export function shortHex(hex: string, left = 6, right = 4): string {
  if (hex.length <= left + right + 2) return hex;
  return `${hex.slice(0, left)}…${hex.slice(-right)}`;
}

// ============================================================================
// SHA-256
// ============================================================================

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr32(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

export function sha256(data: Uint8Array): Uint8Array {
  const bitLen = data.length * 8;
  const padLen = (64 - ((data.length + 9) % 64)) % 64;
  const padded = new Uint8Array(data.length + 1 + padLen + 8);
  padded.set(data);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  const high = Math.floor(bitLen / 0x100000000);
  const low = bitLen >>> 0;
  view.setUint32(padded.length - 8, high, false);
  view.setUint32(padded.length - 4, low, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr32(w[i - 15], 7) ^ rotr32(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr32(w[i - 2], 17) ^ rotr32(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const ov = new DataView(out.buffer);
  ov.setUint32(0, h0, false);
  ov.setUint32(4, h1, false);
  ov.setUint32(8, h2, false);
  ov.setUint32(12, h3, false);
  ov.setUint32(16, h4, false);
  ov.setUint32(20, h5, false);
  ov.setUint32(24, h6, false);
  ov.setUint32(28, h7, false);
  return out;
}

export function sha256Hex(input: string | Uint8Array): string {
  const bytes = typeof input === 'string' ? utf8Bytes(input) : input;
  return bytesToHex(sha256(bytes));
}

// ============================================================================
// SHA-512 (for RFC 8032 Ed25519)
// ============================================================================

const MASK64 = 0xffffffffffffffffn;

const SHA512_K: bigint[] = [
  0x428a2f98d728ae22n, 0x7137449123ef65cdn, 0xb5c0fbcfec4d3b2fn, 0xe9b5dba58189dbbcn,
  0x3956c25bf348b538n, 0x59f111f1b605d019n, 0x923f82a4af194f9bn, 0xab1c5ed5da6d8118n,
  0xd807aa98a3030242n, 0x12835b0145706fben, 0x243185be4ee4b28cn, 0x550c7dc3d5ffb4e2n,
  0x72be5d74f27b896fn, 0x80deb1fe3b1696b1n, 0x9bdc06a725c71235n, 0xc19bf174cf692694n,
  0xe49b69c19ef14ad2n, 0xefbe4786384f25e3n, 0x0fc19dc68b8cd5b5n, 0x240ca1cc77ac9c65n,
  0x2de92c6f592b0275n, 0x4a7484aa6ea6e483n, 0x5cb0a9dcbd41fbd4n, 0x76f988da831153b5n,
  0x983e5152ee66dfabn, 0xa831c66d2db43210n, 0xb00327c898fb213fn, 0xbf597fc7beef0ee4n,
  0xc6e00bf33da88fc2n, 0xd5a79147930aa725n, 0x06ca6351e003826fn, 0x142929670a0e6e70n,
  0x27b70a8546d22ffcn, 0x2e1b21385c26c926n, 0x4d2c6dfc5ac42aedn, 0x53380d139d95b3dfn,
  0x650a73548baf63den, 0x766a0abb3c77b2a8n, 0x81c2c92e47edaee6n, 0x92722c851482353bn,
  0xa2bfe8a14cf10364n, 0xa81a664bbc423001n, 0xc24b8b70d0f89791n, 0xc76c51a30654be30n,
  0xd192e819d6ef5218n, 0xd69906245565a910n, 0xf40e35855771202an, 0x106aa07032bbd1b8n,
  0x19a4c116b8d2d0c8n, 0x1e376c085141ab53n, 0x2748774cdf8eeb99n, 0x34b0bcb5e19b48a8n,
  0x391c0cb3c5c95a63n, 0x4ed8aa4ae3418acbn, 0x5b9cca4f7763e373n, 0x682e6ff3d6b2b8a3n,
  0x748f82ee5defb2fcn, 0x78a5636f43172f60n, 0x84c87814a1f0ab72n, 0x8cc702081a6439ecn,
  0x90befffa23631e28n, 0xa4506cebde82bde9n, 0xbef9a3f7b2c67915n, 0xc67178f2e372532bn,
  0xca273eceea26619cn, 0xd186b8c721c0c207n, 0xeada7dd6cde0eb1en, 0xf57d4f7fee6ed178n,
  0x06f067aa72176fban, 0x0a637dc5a2c898a6n, 0x113f9804bef90daen, 0x1b710b35131c471bn,
  0x28db77f523047d84n, 0x32caab7b40c72493n, 0x3c9ebe0a15c9bebcn, 0x431d67c49c100d4cn,
  0x4cc5d4becb3e42b6n, 0x597f299cfc657e2an, 0x5fcb6fab3ad6faecn, 0x6c44198c4a475817n,
];

function rotr64(x: bigint, n: bigint): bigint {
  return ((x >> n) | (x << (64n - n))) & MASK64;
}

export function sha512(data: Uint8Array): Uint8Array {
  const bitLen = BigInt(data.length) * 8n;
  const padLen = (128 - ((data.length + 17) % 128)) % 128;
  const padded = new Uint8Array(data.length + 1 + padLen + 16);
  padded.set(data);
  padded[data.length] = 0x80;

  let rem = bitLen;
  for (let i = 0; i < 16; i++) {
    padded[padded.length - 1 - i] = Number(rem & 0xffn);
    rem >>= 8n;
  }

  let h0 = 0x6a09e667f3bcc908n;
  let h1 = 0xbb67ae8584caa73bn;
  let h2 = 0x3c6ef372fe94f82bn;
  let h3 = 0xa54ff53a5f1d36f1n;
  let h4 = 0x510e527fade682d1n;
  let h5 = 0x9b05688c2b3e6c1fn;
  let h6 = 0x1f83d9abfb41bd6bn;
  let h7 = 0x5be0cd19137e2179n;

  const w = new Array<bigint>(80).fill(0n);

  for (let offset = 0; offset < padded.length; offset += 128) {
    for (let i = 0; i < 16; i++) {
      let v = 0n;
      for (let j = 0; j < 8; j++) {
        v = (v << 8n) | BigInt(padded[offset + i * 8 + j]);
      }
      w[i] = v;
    }
    for (let i = 16; i < 80; i++) {
      const s0 = rotr64(w[i - 15], 1n) ^ rotr64(w[i - 15], 8n) ^ (w[i - 15] >> 7n);
      const s1 = rotr64(w[i - 2], 19n) ^ rotr64(w[i - 2], 61n) ^ (w[i - 2] >> 6n);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) & MASK64;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 80; i++) {
      const S1 = rotr64(e, 14n) ^ rotr64(e, 18n) ^ rotr64(e, 41n);
      const ch = (e & f) ^ ((~e & MASK64) & g);
      const temp1 = (h + S1 + ch + SHA512_K[i] + w[i]) & MASK64;
      const S0 = rotr64(a, 28n) ^ rotr64(a, 34n) ^ rotr64(a, 39n);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) & MASK64;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) & MASK64;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) & MASK64;
    }

    h0 = (h0 + a) & MASK64;
    h1 = (h1 + b) & MASK64;
    h2 = (h2 + c) & MASK64;
    h3 = (h3 + d) & MASK64;
    h4 = (h4 + e) & MASK64;
    h5 = (h5 + f) & MASK64;
    h6 = (h6 + g) & MASK64;
    h7 = (h7 + h) & MASK64;
  }

  const out = new Uint8Array(64);
  const hs = [h0, h1, h2, h3, h4, h5, h6, h7];
  for (let i = 0; i < 8; i++) {
    let v = hs[i];
    for (let j = 7; j >= 0; j--) {
      out[i * 8 + j] = Number(v & 0xffn);
      v >>= 8n;
    }
  }
  return out;
}

// ============================================================================
// RFC 8032 Ed25519
// ============================================================================

const P = (1n << 255n) - 19n;
const L = (1n << 252n) + 27742317777372353535851937790883648493n;

function mod(a: bigint, m: bigint): bigint {
  const r = a % m;
  return r >= 0n ? r : r + m;
}

function modPow(base: bigint, exp: bigint, m: bigint): bigint {
  let result = 1n;
  let b = mod(base, m);
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % m;
    e >>= 1n;
    b = (b * b) % m;
  }
  return result;
}

function modInv(a: bigint, m: bigint): bigint {
  return modPow(a, m - 2n, m);
}

const D = mod(-121665n * modInv(121666n, P), P);
const I_SQRT = modPow(2n, (P - 1n) / 4n, P);

type ExtPoint = readonly [bigint, bigint, bigint, bigint]; // (X, Y, Z, T)

const NEUTRAL: ExtPoint = [0n, 1n, 1n, 0n];

function recoverX(y: bigint, sign: bigint): bigint | null {
  if (y >= P) return null;
  const y2 = (y * y) % P;
  const x2 = mod((y2 - 1n) * modInv(mod(D * y2 + 1n, P), P), P);
  if (x2 === 0n) return sign ? null : 0n;
  let x = modPow(x2, (P + 3n) / 8n, P);
  if (mod(x * x - x2, P) !== 0n) {
    x = mod(x * I_SQRT, P);
  }
  if (mod(x * x - x2, P) !== 0n) return null;
  if ((x & 1n) !== sign) x = P - x;
  return x;
}

const GY = mod(4n * modInv(5n, P), P);
const GX = recoverX(GY, 0n)!;
const G_POINT: ExtPoint = [GX, GY, 1n, mod(GX * GY, P)];

function pointAdd(p: ExtPoint, q: ExtPoint): ExtPoint {
  const [x1, y1, z1, t1] = p;
  const [x2, y2, z2, t2] = q;
  const a = mod((y1 - x1) * (y2 - x2), P);
  const b = mod((y1 + x1) * (y2 + x2), P);
  const c = mod(t1 * 2n * D * t2, P);
  const d = mod(z1 * 2n * z2, P);
  const e = mod(b - a, P);
  const f = mod(d - c, P);
  const g = mod(d + c, P);
  const h = mod(b + a, P);
  return [mod(e * f, P), mod(g * h, P), mod(f * g, P), mod(e * h, P)];
}

function pointMul(s: bigint, p: ExtPoint): ExtPoint {
  let q: ExtPoint = NEUTRAL;
  let cur: ExtPoint = p;
  let k = s;
  while (k > 0n) {
    if (k & 1n) q = pointAdd(q, cur);
    cur = pointAdd(cur, cur);
    k >>= 1n;
  }
  return q;
}

function pointEqual(p: ExtPoint, q: ExtPoint): boolean {
  if (mod(p[0] * q[2] - q[0] * p[2], P) !== 0n) return false;
  if (mod(p[1] * q[2] - q[1] * p[2], P) !== 0n) return false;
  return true;
}

function bytesToBigIntLE(bytes: Uint8Array): bigint {
  let result = 0n;
  for (let i = bytes.length - 1; i >= 0; i--) {
    result = (result << 8n) | BigInt(bytes[i]);
  }
  return result;
}

function bigIntToBytesLE(n: bigint, length: number): Uint8Array {
  const out = new Uint8Array(length);
  let v = n;
  for (let i = 0; i < length; i++) {
    out[i] = Number(v & 0xffn);
    v >>= 8n;
  }
  return out;
}

function encodePoint(p: ExtPoint): Uint8Array {
  const zInv = modInv(p[2], P);
  const x = mod(p[0] * zInv, P);
  const y = mod(p[1] * zInv, P);
  const out = bigIntToBytesLE(y, 32);
  if (x & 1n) out[31] |= 0x80;
  return out;
}

function decodePoint(bytes: Uint8Array): ExtPoint | null {
  if (bytes.length !== 32) return null;
  const y = bytesToBigIntLE(bytes) & ((1n << 255n) - 1n);
  const sign = BigInt(bytes[31] >> 7);
  const x = recoverX(y, sign);
  if (x === null) return null;
  return [x, y, 1n, mod(x * y, P)];
}

function secretExpand(seed: Uint8Array): { scalar: bigint; prefix: Uint8Array } {
  const h = sha512(seed);
  const aBytes = h.slice(0, 32);
  aBytes[0] &= 248;
  aBytes[31] &= 127;
  aBytes[31] |= 64;
  return {
    scalar: bytesToBigIntLE(aBytes),
    prefix: h.slice(32, 64),
  };
}

export function ed25519PublicKeyFromSeed(seedHex: string): string {
  const seed = hexToBytes(seedHex);
  if (seed.length !== 32) throw new Error('Ed25519 seed must be 32 bytes');
  const { scalar } = secretExpand(seed);
  return bytesToHex(encodePoint(pointMul(scalar, G_POINT)));
}

export function ed25519Sign(seedHex: string, message: string | Uint8Array): string {
  const seed = hexToBytes(seedHex);
  if (seed.length !== 32) throw new Error('Ed25519 seed must be 32 bytes');
  const msgBytes = typeof message === 'string' ? utf8Bytes(message) : message;
  const { scalar, prefix } = secretExpand(seed);
  const pubBytes = encodePoint(pointMul(scalar, G_POINT));

  const rHash = sha512(concatBytes(prefix, msgBytes));
  const r = mod(bytesToBigIntLE(rHash), L);
  const R = encodePoint(pointMul(r, G_POINT));

  const kHash = sha512(concatBytes(R, pubBytes, msgBytes));
  const k = mod(bytesToBigIntLE(kHash), L);
  const s = mod(r + k * scalar, L);

  return bytesToHex(concatBytes(R, bigIntToBytesLE(s, 32)));
}

export function ed25519Verify(
  publicKeyHex: string,
  message: string | Uint8Array,
  signatureHex: string,
): boolean {
  try {
    const pubBytes = hexToBytes(publicKeyHex);
    const sigBytes = hexToBytes(signatureHex);
    if (pubBytes.length !== 32 || sigBytes.length !== 64) return false;
    const msgBytes = typeof message === 'string' ? utf8Bytes(message) : message;

    const A = decodePoint(pubBytes);
    const RBytes = sigBytes.slice(0, 32);
    const R = decodePoint(RBytes);
    if (!A || !R) return false;

    const s = bytesToBigIntLE(sigBytes.slice(32, 64));
    if (s >= L) return false;

    const kHash = sha512(concatBytes(RBytes, pubBytes, msgBytes));
    const k = mod(bytesToBigIntLE(kHash), L);

    const lhs = pointMul(s, G_POINT);
    const rhs = pointAdd(R, pointMul(k, A));
    return pointEqual(lhs, rhs);
  } catch {
    return false;
  }
}

export interface Rfc8032CheckResult {
  passed: boolean;
  seedHex: string;
  expectedPub: string;
  actualPub: string;
  expectedSig: string;
  actualSig: string;
  verifyOk: boolean;
  tamperedRejected: boolean;
  elapsedMs: number;
}

/**
 * Verifies our pure-TS Ed25519 implementation against RFC 8032 Section 7.1 Test Vector 1.
 */
export function runRfc8032SelfTest(): Rfc8032CheckResult {
  const t0 = performance.now();
  const seedHex = '9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60';
  const expectedPub = 'd75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a';
  const expectedSig =
    'e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b';

  const actualPub = ed25519PublicKeyFromSeed(seedHex);
  const actualSig = ed25519Sign(seedHex, '');
  const verifyOk = ed25519Verify(actualPub, '', actualSig);
  const tamperedRejected = !ed25519Verify(actualPub, 'x', actualSig);
  const elapsedMs = Math.round((performance.now() - t0) * 10) / 10;

  return {
    passed:
      actualPub === expectedPub &&
      actualSig === expectedSig &&
      verifyOk &&
      tamperedRejected,
    seedHex,
    expectedPub,
    actualPub,
    expectedSig,
    actualSig,
    verifyOk,
    tamperedRejected,
    elapsedMs,
  };
}

// ============================================================================
// Binary Merkle Tree
// ============================================================================

export function computeMerkleRoot(txIds: string[]): string {
  if (txIds.length === 0) {
    return sha256Hex('EMPTY_MERKLE');
  }
  let level = txIds.map((id) => sha256Hex(`L:${id}`));
  while (level.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i];
      const right = level[i + 1] ?? left;
      next.push(sha256Hex(`N:${left}:${right}`));
    }
    level = next;
  }
  return level[0];
}

export function buildMerkleLevels(txIds: string[]): string[][] {
  if (txIds.length === 0) {
    return [[sha256Hex('EMPTY_MERKLE')]];
  }
  const levels: string[][] = [txIds.map((id) => sha256Hex(`L:${id}`))];
  while (levels[levels.length - 1].length > 1) {
    const prev = levels[levels.length - 1];
    const next: string[] = [];
    for (let i = 0; i < prev.length; i += 2) {
      const left = prev[i];
      const right = prev[i + 1] ?? left;
      next.push(sha256Hex(`N:${left}:${right}`));
    }
    levels.push(next);
  }
  return levels;
}

export function deterministicSeed(label: string): string {
  return sha256Hex(`timechain-seed-v1:${label}`);
}
