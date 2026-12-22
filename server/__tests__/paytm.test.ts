import { describe, expect, it, vi } from "vitest";
import { buildTransactionParams, generateChecksum, verifyChecksum } from "../services/paytm.js";

// Secrets resolve lazily on first use, so this pins the suite to the mock
// provider regardless of any local .env.
vi.stubEnv("NODE_ENV", "test");
vi.stubEnv("ALLOW_DEV_SECRETS", "true");
vi.stubEnv("JWT_SECRET", "paytm-unit-test-secret");
vi.stubEnv("PAYTM_MID", "");
vi.stubEnv("PAYTM_MERCHANT_KEY", "");

describe("paytm checksums", () => {
  const started = buildTransactionParams({
    orderId: "ENO1ABCDEF12",
    amountPaise: 25000,
    customerId: "1",
    email: "citizen@example.com",
    phone: "+91 91111 11111",
  });

  const callback: Record<string, string> = {
    ORDERID: started.ORDER_ID,
    TXNID: "SIM-1",
    STATUS: "TXN_SUCCESS",
    TXNAMOUNT: started.TXN_AMOUNT,
    RESPCODE: "01",
    RESPMSG: "Txn Success",
  };

  it("verifies the transaction request it signed", () => {
    expect(verifyChecksum(started, started.CHECKSUMHASH)).toBe(true);
  });

  it("does not let a transaction-request checksum sign a callback", () => {
    // The browser used to reuse this checksum for the simulated callback,
    // which the callback handler then rejected with 401.
    expect(verifyChecksum(callback, started.CHECKSUMHASH)).toBe(false);
  });

  it("verifies a callback signed over its own parameters, and rejects tampering", () => {
    const checksum = generateChecksum(callback);
    expect(verifyChecksum(callback, checksum)).toBe(true);
    expect(verifyChecksum({ ...callback, TXNAMOUNT: "1.00" }, checksum)).toBe(false);
  });
});
