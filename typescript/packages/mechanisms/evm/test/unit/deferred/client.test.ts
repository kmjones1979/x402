import { describe, it, expect, beforeEach, vi } from "vitest";
import { DeferredEvmScheme } from "../../../src/deferred/client/scheme";
import type { ClientEvmSigner } from "../../../src/signer";
import { PaymentRequirements } from "@x402/core/types";
import { isDeferredPayload } from "../../../src/deferred/types";

describe("DeferredEvmScheme (Client)", () => {
  let client: DeferredEvmScheme;
  let mockSigner: ClientEvmSigner;

  // Valid 20-byte (40 hex char) escrow address for tests
  const escrowAddress = "0x0000000000000000000000000000000000000420";
  const baseRequirements: PaymentRequirements = {
    scheme: "deferred",
    network: "eip155:84532",
    amount: "100",
    asset: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
    payTo: "0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb0",
    maxTimeoutSeconds: 60,
    extra: {
      escrow: escrowAddress,
      chainId: 84532,
      name: "USDC",
      version: "2",
    },
  };

  beforeEach(() => {
    mockSigner = {
      address: "0x1234567890123456789012345678901234567890" as `0x${string}`,
      signTypedData: vi.fn().mockResolvedValue("0xmocksignature123456789"),
    };
    client = new DeferredEvmScheme(mockSigner);
  });

  describe("Construction", () => {
    it("should create instance with signer", () => {
      expect(client).toBeDefined();
      expect(client.scheme).toBe("deferred");
    });
  });

  describe("createPaymentPayload", () => {
    it("should create payment payload with signature and voucher", async () => {
      const result = await client.createPaymentPayload(2, baseRequirements);

      expect(result.x402Version).toBe(2);
      expect(result.payload).toBeDefined();
      expect(isDeferredPayload(result.payload)).toBe(true);
      expect(result.payload.signature).toBe("0xmocksignature123456789");
      expect(result.payload.voucher).toBeDefined();
      expect(result.payload.voucher.buyer).toBe(mockSigner.address);
      expect(result.payload.voucher.seller.toLowerCase()).toBe(baseRequirements.payTo.toLowerCase());
      expect(result.payload.voucher.valueAggregate).toBe("100");
      expect(result.payload.voucher.nonce).toBe("0");
      expect(result.payload.voucher.asset.toLowerCase()).toBe(baseRequirements.asset.toLowerCase());
      expect(result.payload.voucher.escrow).toBeDefined();
      expect(result.payload.voucher.chainId).toBe("84532");
    });

    it("should use signer address as buyer", async () => {
      const result = await client.createPaymentPayload(2, baseRequirements);
      expect(result.payload.voucher.buyer).toBe(mockSigner.address);
    });

    it("should use requirements.payTo as seller", async () => {
      const result = await client.createPaymentPayload(2, baseRequirements);
      expect(result.payload.voucher.seller.toLowerCase()).toBe(baseRequirements.payTo.toLowerCase());
    });

    it("should use requirements.amount as valueAggregate", async () => {
      const result = await client.createPaymentPayload(2, { ...baseRequirements, amount: "500" });
      expect(result.payload.voucher.valueAggregate).toBe("500");
    });

    it("should set nonce to 0 for new voucher", async () => {
      const result = await client.createPaymentPayload(2, baseRequirements);
      expect(result.payload.voucher.nonce).toBe("0");
    });

    it("should call signTypedData on signer", async () => {
      await client.createPaymentPayload(2, baseRequirements);
      expect(mockSigner.signTypedData).toHaveBeenCalledTimes(1);
      const call = (mockSigner.signTypedData as ReturnType<typeof vi.fn>).mock.calls[0][0];
      expect(call.primaryType).toBe("DeferredVoucher");
      expect(call.domain.verifyingContract).toBeDefined();
      expect(call.message.valueAggregate).toBe(BigInt(100));
    });

    it("should generate unique voucher id per call", async () => {
      const result1 = await client.createPaymentPayload(2, baseRequirements);
      const result2 = await client.createPaymentPayload(2, baseRequirements);
      expect(result1.payload.voucher.id).not.toBe(result2.payload.voucher.id);
    });

    it("should throw when extra.escrow is missing", async () => {
      const requirementsWithoutEscrow: PaymentRequirements = {
        ...baseRequirements,
        extra: { name: "USDC", version: "2" },
      };
      await expect(client.createPaymentPayload(2, requirementsWithoutEscrow)).rejects.toThrow(
        /extra\.escrow/,
      );
    });

    it("should throw when scheme is not deferred", async () => {
      await expect(
        client.createPaymentPayload(2, { ...baseRequirements, scheme: "exact" }),
      ).rejects.toThrow(/deferred/);
    });
  });
});
