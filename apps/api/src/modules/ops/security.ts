import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export function generateTotpCode(
  secretHex: string,
  nowMs: number = Date.now(),
  stepSec = 30,
): string {
  const counter = Math.floor(nowMs / 1000 / stepSec);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = createHmac("sha1", Buffer.from(secretHex, "hex")).update(buf).digest();
  const offset = (hmac[hmac.length - 1] ?? 0) & 0x0f;
  const binary =
    (((hmac[offset] ?? 0) & 0x7f) << 24) |
    (((hmac[offset + 1] ?? 0) & 0xff) << 16) |
    (((hmac[offset + 2] ?? 0) & 0xff) << 8) |
    ((hmac[offset + 3] ?? 0) & 0xff);
  return String(binary % 1_000_000).padStart(6, "0");
}

export function verifyTotpCode(
  secretHex: string,
  code: string,
  nowMs: number = Date.now(),
  windowSteps = 1,
): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  for (let w = -windowSteps; w <= windowSteps; w++) {
    const expected = generateTotpCode(secretHex, nowMs + w * 30_000);
    if (timingSafeEqual(Buffer.from(expected), Buffer.from(code))) {
      return true;
    }
  }
  return false;
}

export function signWebhookPayload(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

export function verifyWebhookSignature(
  payload: string,
  signatureHex: string,
  secret: string,
): boolean {
  if (!/^[0-9a-f]{64}$/i.test(signatureHex)) return false;
  const expected = signWebhookPayload(payload, secret);
  return timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(signatureHex, "hex"));
}

export function generateApiKeySecret(): {
  readonly rawKey: string;
  readonly prefix: string;
  readonly hash: string;
} {
  const token = randomBytes(24).toString("hex");
  const rawKey = `lass_${token}`;
  const prefix = rawKey.slice(0, 12);
  const hash = createHash("sha256").update(rawKey).digest("hex");
  return { rawKey, prefix, hash };
}

export class SlidingWindowRateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number,
  ) {}

  consume(key: string, nowMs: number = Date.now()): { allowed: boolean; remaining: number } {
    const cutoff = nowMs - this.windowMs;
    const list = (this.hits.get(key) ?? []).filter((ts) => ts > cutoff);
    if (list.length >= this.maxRequests) {
      this.hits.set(key, list);
      return { allowed: false, remaining: 0 };
    }
    list.push(nowMs);
    this.hits.set(key, list);
    return { allowed: true, remaining: Math.max(0, this.maxRequests - list.length) };
  }
}
