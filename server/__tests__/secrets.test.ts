import { describe, expect, it } from "vitest";
import { resolveSecrets, SecretsConfigError } from "../lib/secrets.js";

const live = {
  JWT_SECRET: "a-real-secret-from-the-deploy-environment",
  PAYTM_MID: "REALMID12345678",
  PAYTM_MERCHANT_KEY: "real-merchant-key",
};

describe("resolveSecrets in production", () => {
  const production = { NODE_ENV: "production" };

  it("accepts real credentials and uses the live provider", () => {
    const secrets = resolveSecrets({ ...production, ...live });
    expect(secrets.jwtSecret).toBe(live.JWT_SECRET);
    expect(secrets.paytm).toEqual({ mode: "live", mid: live.PAYTM_MID, merchantKey: live.PAYTM_MERCHANT_KEY });
  });

  it("refuses a missing, empty or placeholder JWT secret", () => {
    for (const JWT_SECRET of [undefined, "", "   ", "change-me-in-production", "development-only-secret"]) {
      expect(() => resolveSecrets({ ...production, ...live, JWT_SECRET })).toThrow(SecretsConfigError);
    }
  });

  it("refuses to fall back to the mock payment provider", () => {
    expect(() => resolveSecrets({ ...production, ...live, PAYTM_MID: undefined })).toThrow(/PAYTM_MID/);
    expect(() => resolveSecrets({ ...production, ...live, PAYTM_MERCHANT_KEY: "" })).toThrow(/PAYTM_MERCHANT_KEY/);
    expect(() =>
      resolveSecrets({ ...production, ...live, PAYTM_MERCHANT_KEY: "mock-merchant-key0" }),
    ).toThrow(SecretsConfigError);
  });

  it("refuses the development opt-in", () => {
    expect(() => resolveSecrets({ ...production, ...live, ALLOW_DEV_SECRETS: "true" })).toThrow(
      /ALLOW_DEV_SECRETS/,
    );
  });
});

describe("resolveSecrets outside production", () => {
  it("requires the explicit opt-in before using development secrets", () => {
    expect(() => resolveSecrets({ NODE_ENV: "development" })).toThrow(/JWT_SECRET/);
    expect(() => resolveSecrets({ NODE_ENV: "test", JWT_SECRET: "local" })).toThrow(/Paytm/);
  });

  it("uses the dev secret and mock provider when opted in", () => {
    const secrets = resolveSecrets({ NODE_ENV: "development", ALLOW_DEV_SECRETS: "true" });
    expect(secrets.jwtSecret).toBe("development-only-secret");
    expect(secrets.paytm.mode).toBe("mock");
  });

  it("prefers configured values over development defaults", () => {
    const secrets = resolveSecrets({ NODE_ENV: "development", ALLOW_DEV_SECRETS: "true", ...live });
    expect(secrets.jwtSecret).toBe(live.JWT_SECRET);
    expect(secrets.paytm.mode).toBe("live");
  });

  it("refuses half-configured Paytm credentials", () => {
    expect(() =>
      resolveSecrets({ ALLOW_DEV_SECRETS: "true", PAYTM_MID: "REALMID12345678" }),
    ).toThrow(/both/);
  });
});
