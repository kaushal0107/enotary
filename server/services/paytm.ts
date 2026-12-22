import crypto from "node:crypto";
import { getSecrets } from "../lib/secrets.js";

const IV = "@@@@&&&&####$$$$";

/** True when real Paytm credentials are configured; false means the dev-only mock provider. */
export function isConfigured(): boolean {
  return getSecrets().paytm.mode === "live";
}

function normalisedKey(): Buffer {
  const { merchantKey } = getSecrets().paytm;
  return Buffer.from(merchantKey.padEnd(16, "0").slice(0, 16), "utf8");
}

function encrypt(plain: string): string {
  const cipher = crypto.createCipheriv("aes-128-cbc", normalisedKey(), Buffer.from(IV, "utf8"));
  return Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]).toString("base64");
}

function decrypt(encoded: string): string {
  const decipher = crypto.createDecipheriv("aes-128-cbc", normalisedKey(), Buffer.from(IV, "utf8"));
  return Buffer.concat([
    decipher.update(Buffer.from(encoded, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

function paramString(params: Record<string, string>): string {
  return Object.keys(params)
    .filter((key) => key !== "CHECKSUMHASH")
    .sort()
    .map((key) => (params[key] === undefined || params[key] === null ? "" : params[key]))
    .join("|");
}

export function generateChecksum(params: Record<string, string>): string {
  const salt = crypto.randomBytes(2).toString("hex");
  const base = `${paramString(params)}|${salt}`;
  const hash = crypto.createHash("sha256").update(base).digest("hex") + salt;
  return encrypt(hash);
}

export function verifyChecksum(params: Record<string, string>, checksum: string): boolean {
  try {
    const decrypted = decrypt(checksum);
    const salt = decrypted.slice(-4);
    const base = `${paramString(params)}|${salt}`;
    const expected = crypto.createHash("sha256").update(base).digest("hex") + salt;

    const a = Buffer.from(expected);
    const b = Buffer.from(decrypted);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function buildTransactionParams(input: {
  orderId: string;
  amountPaise: number;
  customerId: string;
  email: string;
  phone: string;
}): Record<string, string> {
  const params: Record<string, string> = {
    MID: getSecrets().paytm.mid,
    ORDER_ID: input.orderId,
    CUST_ID: input.customerId,
    INDUSTRY_TYPE_ID: "Retail",
    CHANNEL_ID: "WEB",
    TXN_AMOUNT: (input.amountPaise / 100).toFixed(2),
    WEBSITE: process.env.PAYTM_WEBSITE ?? "WEBSTAGING",
    CALLBACK_URL: process.env.PAYTM_CALLBACK_URL ?? "http://localhost:5174/payment/callback",
    EMAIL: input.email,
    MOBILE_NO: input.phone,
  };
  params.CHECKSUMHASH = generateChecksum(params);
  return params;
}
