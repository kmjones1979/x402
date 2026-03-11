import { describe, it, expect } from "vitest";
import type { DeferredEvmPayload, DeferredVoucher } from "../../../src/deferred/types";
import { isDeferredPayload } from "../../../src/deferred/types";

describe("Deferred Types", () => {
  const validVoucher: DeferredVoucher = {
    id: "0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef",
    buyer: "0x1234567890123456789012345678901234567890",
    seller: "0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb0",
    valueAggregate: "100",
    asset: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
    timestamp: "1740672000",
    nonce: "0",
    escrow: "0x0000000000000000000000000000000000000420",
    chainId: "84532",
  };

  describe("DeferredEvmPayload", () => {
    it("should accept valid payload structure", () => {
      const payload: DeferredEvmPayload = {
        signature: "0xmocksignature",
        voucher: validVoucher,
      };
      expect(payload.signature).toBeDefined();
      expect(payload.voucher.buyer).toMatch(/^0x[0-9a-fA-F]{40}$/);
      expect(payload.voucher.nonce).toBe("0");
      expect(payload.voucher.valueAggregate).toBe("100");
    });

    it("should accept payload with optional depositAuthorization", () => {
      const payload: DeferredEvmPayload = {
        signature: "0xmocksignature",
        voucher: validVoucher,
        depositAuthorization: { somePermitField: "value" },
      };
      expect(payload.depositAuthorization).toBeDefined();
    });
  });

  describe("isDeferredPayload", () => {
    it("should return true for valid deferred payload", () => {
      const payload = {
        signature: "0xab",
        voucher: validVoucher,
      };
      expect(isDeferredPayload(payload)).toBe(true);
    });

    it("should return false for payload missing signature", () => {
      const payload = { voucher: validVoucher };
      expect(isDeferredPayload(payload)).toBe(false);
    });

    it("should return false for payload missing voucher", () => {
      const payload = { signature: "0xab" };
      expect(isDeferredPayload(payload)).toBe(false);
    });

    it("should return false for payload with invalid voucher shape", () => {
      const payload = {
        signature: "0xab",
        voucher: { buyer: "0x123", seller: "0x456" },
      };
      expect(isDeferredPayload(payload)).toBe(false);
    });

    it("should return false when voucher is missing id", () => {
      const { id: _, ...voucherNoId } = validVoucher;
      const payload = { signature: "0xab", voucher: voucherNoId };
      expect(isDeferredPayload(payload)).toBe(false);
    });

    it("should return false when voucher is missing timestamp", () => {
      const { timestamp: _, ...voucherNoTs } = validVoucher;
      const payload = { signature: "0xab", voucher: voucherNoTs };
      expect(isDeferredPayload(payload)).toBe(false);
    });

    it("should return false for exact-style payload", () => {
      const payload = {
        signature: "0xab",
        authorization: {
          from: "0x1234567890123456789012345678901234567890",
          to: "0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb0",
          value: "100",
          validAfter: "0",
          validBefore: "9999999999",
          nonce: "0x00",
        },
      };
      expect(isDeferredPayload(payload)).toBe(false);
    });
  });
});
