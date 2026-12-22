/**
 * Signing secrets for JWTs and Paytm checksums.
 *
 * Fails closed: in production every secret must be supplied and real Paytm
 * credentials are mandatory. Built-in development secrets and the mock
 * payment provider are only available outside production, and only when
 * ALLOW_DEV_SECRETS=true is set explicitly.
 */

type Env = Record<string, string | undefined>;

export interface Secrets {
  jwtSecret: string;
  paytm: { mode: "live" | "mock"; mid: string; merchantKey: string };
}

const DEV_JWT_SECRET = "development-only-secret";
const MOCK_MID = "MOCKMID00000000000";
const MOCK_MERCHANT_KEY = "mock-merchant-key0";

/** Values that ship in this repository and must never sign anything in production. */
const PLACEHOLDERS = new Set([DEV_JWT_SECRET, "change-me-in-production", MOCK_MERCHANT_KEY]);

export class SecretsConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SecretsConfigError";
  }
}

function read(env: Env, name: string): string | undefined {
  const value = env[name]?.trim();
  return value ? value : undefined;
}

export function resolveSecrets(env: Env): Secrets {
  const production = env.NODE_ENV === "production";
  const devOptIn = env.ALLOW_DEV_SECRETS === "true";

  if (production && devOptIn) {
    throw new SecretsConfigError("ALLOW_DEV_SECRETS must not be set in production.");
  }

  const jwtSecret = read(env, "JWT_SECRET");
  const mid = read(env, "PAYTM_MID");
  const merchantKey = read(env, "PAYTM_MERCHANT_KEY");

  if (production) {
    if (!jwtSecret || PLACEHOLDERS.has(jwtSecret)) {
      throw new SecretsConfigError("JWT_SECRET must be set to a real secret in production.");
    }
    if (!mid || !merchantKey || PLACEHOLDERS.has(merchantKey)) {
      throw new SecretsConfigError(
        "PAYTM_MID and PAYTM_MERCHANT_KEY must be set in production; the mock payment provider is disabled.",
      );
    }
    return { jwtSecret, paytm: { mode: "live", mid, merchantKey } };
  }

  if (Boolean(mid) !== Boolean(merchantKey)) {
    throw new SecretsConfigError("Set both PAYTM_MID and PAYTM_MERCHANT_KEY, or neither.");
  }

  if (!jwtSecret && !devOptIn) {
    throw new SecretsConfigError("JWT_SECRET is not set. Set it, or set ALLOW_DEV_SECRETS=true for local development.");
  }

  if (mid && merchantKey) {
    return { jwtSecret: jwtSecret ?? DEV_JWT_SECRET, paytm: { mode: "live", mid, merchantKey } };
  }

  if (!devOptIn) {
    throw new SecretsConfigError(
      "Paytm credentials are not set. Set PAYTM_MID and PAYTM_MERCHANT_KEY, or set ALLOW_DEV_SECRETS=true to use the mock provider.",
    );
  }

  return {
    jwtSecret: jwtSecret ?? DEV_JWT_SECRET,
    paytm: { mode: "mock", mid: MOCK_MID, merchantKey: MOCK_MERCHANT_KEY },
  };
}

let cached: Secrets | undefined;

/** Resolves secrets from process.env once; throws SecretsConfigError if misconfigured. */
export function getSecrets(): Secrets {
  cached ??= resolveSecrets(process.env);
  return cached;
}
