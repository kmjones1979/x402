import { describe, it, expect, beforeEach, vi } from "vitest";
import { DeferredEvmScheme as DeferredFacilitator } from "../../../src/deferred/facilitator/scheme";
import { DeferredEvmScheme as DeferredClient } from "../../../src/deferred/client/scheme";
import type { ClientEvmSigner, FacilitatorEvmSigner } from "../../../src/signer";
import { PaymentPayload, PaymentRequirements } from "@x402/core/types";
import * as Errors from "../../../src/deferred/facilitator/errors";

describe("DeferredEvmScheme (Facilitator)", () => {
  let facilitator: DeferredFacilitator;
  let mockFacilitatorSigner: FacilitatorEvmSigner;
  let client: DeferredClient;
  let mockClientSigner: ClientEvmSigner;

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
    mockClientSigner = {
      address: "0x1234567890123456789012345678901234567890" as `0x${string}`,
      signTypedData: vi.fn().mockResolvedValue("0xmocksignature"),
    };
    client = new DeferredClient(mockClientSigner);

    mockFacilitatorSigner = {
      getAddresses: vi.fn().mockReturnValue(["0xFacilitator123456789012345678901234567890"]),
      readContract: vi.fn().mockResolvedValue(BigInt(1000)), // escrow balance >= 100
      verifyTypedData: vi.fn().mockResolvedValue(true),
      writeContract: vi.fn().mockResolvedValue("0xtxhash"),
      sendTransaction: vi.fn().mockResolvedValue("0xtxhash"),
      waitForTransactionReceipt: vi.fn().mockResolvedValue({ status: "success" }),
      getCode: vi.fn().mockResolvedValue("0x"),
    };
    facilitator = new DeferredFacilitator(mockFacilitatorSigner);
  });

  describe("Construction", () => {
    it("should create instance with signer", () => {
      expect(facilitator).toBeDefined();
      expect(facilitator.scheme).toBe("deferred");
      expect(facilitator.caipFamily).toBe("eip155:*");
    });

    it("should return signers from getSigners", () => {
      const signers = facilitator.getSigners("eip155:84532");
      expect(signers).toContain("0xFacilitator123456789012345678901234567890");
    });

    it("should return undefined from getExtra", () => {
      expect(facilitator.getExtra("eip155:84532")).toBeUndefined();
    });
  });

  describe("verify", () => {
    it("should return valid when signature and balance are ok", async () => {
      const paymentPayload = await client.createPaymentPayload(2, baseRequirements);
      const fullPayload: PaymentPayload = {
        ...paymentPayload,
        accepted: baseRequirements,
        resource: { url: "test", description: "", mimeType: "" },
      };

      const result = await facilitator.verify(fullPayload, baseRequirements);

      expect(result.isValid).toBe(true);
      expect(result.payer).toBe(mockClientSigner.address);
      expect(mockFacilitatorSigner.verifyTypedData).toHaveBeenCalled();
      expect(mockFacilitatorSigner.readContract).toHaveBeenCalledWith(
        expect.objectContaining({
          functionName: "getBalance",
          args: expect.arrayContaining([
            mockClientSigner.address,
            baseRequirements.asset,
          ]),
        }),
      );
      const readCall = (mockFacilitatorSigner.readContract as ReturnType<typeof vi.fn>).mock.calls[0][0];
      expect(readCall.args.length).toBe(3);
      expect(readCall.args[0]).toBe(mockClientSigner.address);
      expect(readCall.args[2].toLowerCase()).toBe(baseRequirements.asset.toLowerCase());
    });

    it("should reject if scheme does not match", async () => {
      const paymentPayload = await client.createPaymentPayload(2, baseRequirements);
      const fullPayload: PaymentPayload = {
        ...paymentPayload,
        accepted: { ...baseRequirements, scheme: "exact" },
        resource: { url: "", description: "", mimeType: "" },
      };
      const wrongRequirements: PaymentRequirements = { ...baseRequirements, scheme: "exact" };

      const result = await facilitator.verify(fullPayload, wrongRequirements);

      expect(result.isValid).toBe(false);
      expect(result.invalidReason).toBe(Errors.ErrInvalidScheme);
    });

    it("should reject when extra.escrow is missing", async () => {
      const paymentPayload = await client.createPaymentPayload(2, baseRequirements);
      const fullPayload: PaymentPayload = {
        ...paymentPayload,
        accepted: baseRequirements,
        resource: { url: "", description: "", mimeType: "" },
      };
      const requirementsNoEscrow: PaymentRequirements = {
        ...baseRequirements,
        extra: { name: "USDC", version: "2" },
      };

      const result = await facilitator.verify(fullPayload, requirementsNoEscrow);

      expect(result.isValid).toBe(false);
      expect(result.invalidReason).toBe(Errors.ErrMissingExtra);
    });

    it("should reject when verifyTypedData returns false", async () => {
      (mockFacilitatorSigner.verifyTypedData as ReturnType<typeof vi.fn>).mockResolvedValue(false);

      const paymentPayload = await client.createPaymentPayload(2, baseRequirements);
      const fullPayload: PaymentPayload = {
        ...paymentPayload,
        accepted: baseRequirements,
        resource: { url: "", description: "", mimeType: "" },
      };

      const result = await facilitator.verify(fullPayload, baseRequirements);

      expect(result.isValid).toBe(false);
      expect(result.invalidReason).toBe(Errors.ErrInvalidSignature);
    });

    it("should reject when escrow balance is insufficient", async () => {
      (mockFacilitatorSigner.readContract as ReturnType<typeof vi.fn>).mockResolvedValue(BigInt(50)); // 50 < 100

      const paymentPayload = await client.createPaymentPayload(2, baseRequirements);
      const fullPayload: PaymentPayload = {
        ...paymentPayload,
        accepted: baseRequirements,
        resource: { url: "", description: "", mimeType: "" },
      };

      const result = await facilitator.verify(fullPayload, baseRequirements);

      expect(result.isValid).toBe(false);
      expect(result.invalidReason).toBe(Errors.ErrInsufficientEscrow);
    });

    it("should reject invalid payload shape", async () => {
      const fullPayload: PaymentPayload = {
        x402Version: 2,
        payload: { signature: "0x", authorization: {} },
        accepted: baseRequirements,
        resource: { url: "", description: "", mimeType: "" },
      };

      const result = await facilitator.verify(fullPayload, baseRequirements);

      expect(result.isValid).toBe(false);
      expect(result.invalidReason).toBe(Errors.ErrInvalidPayload);
    });

    it("should reject when voucher chainId does not match requirements network", async () => {
      const paymentPayload = await client.createPaymentPayload(2, baseRequirements);
      const fullPayload: PaymentPayload = {
        ...paymentPayload,
        accepted: baseRequirements,
        resource: { url: "", description: "", mimeType: "" },
      };
      const wrongNetworkReqs: PaymentRequirements = {
        ...baseRequirements,
        network: "eip155:1",
        extra: { ...baseRequirements.extra, chainId: 1 },
      };

      const result = await facilitator.verify(fullPayload, wrongNetworkReqs);

      expect(result.isValid).toBe(false);
      expect(result.invalidReason).toBe(Errors.ErrChainIdMismatch);
    });

    it("should reject when voucher escrow does not match requirements", async () => {
      const paymentPayload = await client.createPaymentPayload(2, baseRequirements);
      const fullPayload: PaymentPayload = {
        ...paymentPayload,
        accepted: baseRequirements,
        resource: { url: "", description: "", mimeType: "" },
      };
      const wrongEscrowReqs: PaymentRequirements = {
        ...baseRequirements,
        extra: { ...baseRequirements.extra, escrow: "0x0000000000000000000000000000000000000999" },
      };

      const result = await facilitator.verify(fullPayload, wrongEscrowReqs);

      expect(result.isValid).toBe(false);
      expect(result.invalidReason).toBe(Errors.ErrEscrowMismatch);
    });

    it("should reject when voucher asset does not match requirements", async () => {
      const paymentPayload = await client.createPaymentPayload(2, baseRequirements);
      const fullPayload: PaymentPayload = {
        ...paymentPayload,
        accepted: baseRequirements,
        resource: { url: "", description: "", mimeType: "" },
      };
      const wrongAssetReqs: PaymentRequirements = {
        ...baseRequirements,
        asset: "0x0000000000000000000000000000000000000001",
      };

      const result = await facilitator.verify(fullPayload, wrongAssetReqs);

      expect(result.isValid).toBe(false);
      expect(result.invalidReason).toBe(Errors.ErrAssetMismatch);
    });

    it("should reject when voucher seller does not match requirements payTo", async () => {
      const paymentPayload = await client.createPaymentPayload(2, baseRequirements);
      const fullPayload: PaymentPayload = {
        ...paymentPayload,
        accepted: baseRequirements,
        resource: { url: "", description: "", mimeType: "" },
      };
      const wrongPayToReqs: PaymentRequirements = {
        ...baseRequirements,
        payTo: "0x0000000000000000000000000000000000000002",
      };

      const result = await facilitator.verify(fullPayload, wrongPayToReqs);

      expect(result.isValid).toBe(false);
      expect(result.invalidReason).toBe(Errors.ErrSellerMismatch);
    });

    it("should reject when voucher amount does not match requirements", async () => {
      const paymentPayload = await client.createPaymentPayload(2, baseRequirements);
      const fullPayload: PaymentPayload = {
        ...paymentPayload,
        accepted: baseRequirements,
        resource: { url: "", description: "", mimeType: "" },
      };
      const wrongAmountReqs: PaymentRequirements = {
        ...baseRequirements,
        amount: "999",
      };

      const result = await facilitator.verify(fullPayload, wrongAmountReqs);

      expect(result.isValid).toBe(false);
      expect(result.invalidReason).toBe(Errors.ErrVoucherAmount);
    });

    it("should return escrow read error when readContract throws", async () => {
      (mockFacilitatorSigner.readContract as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error("contract not deployed"),
      );

      const paymentPayload = await client.createPaymentPayload(2, baseRequirements);
      const fullPayload: PaymentPayload = {
        ...paymentPayload,
        accepted: baseRequirements,
        resource: { url: "", description: "", mimeType: "" },
      };

      const result = await facilitator.verify(fullPayload, baseRequirements);

      expect(result.isValid).toBe(false);
      expect(result.invalidReason).toContain(Errors.ErrEscrowReadFailed);
      expect(result.invalidReason).toContain("contract not deployed");
    });
  });

  describe("settle", () => {
    it("should call writeContract with claim after successful verify", async () => {
      const paymentPayload = await client.createPaymentPayload(2, baseRequirements);
      const fullPayload: PaymentPayload = {
        ...paymentPayload,
        accepted: baseRequirements,
        resource: { url: "test", description: "", mimeType: "" },
      };

      const result = await facilitator.settle(fullPayload, baseRequirements);

      expect(result.success).toBe(true);
      expect(result.transaction).toBe("0xtxhash");
      expect(result.network).toBe(baseRequirements.network);
      expect(result.payer).toBe(mockClientSigner.address);
      expect(mockFacilitatorSigner.writeContract).toHaveBeenCalledWith(
        expect.objectContaining({
          functionName: "claim",
        }),
      );
      const writeCall = (mockFacilitatorSigner.writeContract as ReturnType<typeof vi.fn>).mock.calls[0][0];
      expect(writeCall.args.length).toBe(2);
      expect(writeCall.args[0].buyer).toBe(mockClientSigner.address);
      expect(writeCall.args[0].valueAggregate).toBe(BigInt(100));
      expect(typeof writeCall.args[1]).toBe("string");
      expect(mockFacilitatorSigner.waitForTransactionReceipt).toHaveBeenCalledWith({
        hash: "0xtxhash",
      });
    });

    it("should return failure when verify fails", async () => {
      (mockFacilitatorSigner.verifyTypedData as ReturnType<typeof vi.fn>).mockResolvedValue(false);

      const paymentPayload = await client.createPaymentPayload(2, baseRequirements);
      const fullPayload: PaymentPayload = {
        ...paymentPayload,
        accepted: baseRequirements,
        resource: { url: "", description: "", mimeType: "" },
      };

      const result = await facilitator.settle(fullPayload, baseRequirements);

      expect(result.success).toBe(false);
      expect(result.transaction).toBe("");
      expect(result.errorReason).toBe(Errors.ErrInvalidSignature);
      expect(mockFacilitatorSigner.writeContract).not.toHaveBeenCalled();
    });

    it("should return failure when writeContract throws", async () => {
      (mockFacilitatorSigner.writeContract as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error("revert"),
      );

      const paymentPayload = await client.createPaymentPayload(2, baseRequirements);
      const fullPayload: PaymentPayload = {
        ...paymentPayload,
        accepted: baseRequirements,
        resource: { url: "", description: "", mimeType: "" },
      };

      const result = await facilitator.settle(fullPayload, baseRequirements);

      expect(result.success).toBe(false);
      expect(result.transaction).toBe("");
      expect(result.errorReason).toBeDefined();
    });

    it("should return failure when transaction receipt status is not success", async () => {
      (mockFacilitatorSigner.waitForTransactionReceipt as ReturnType<typeof vi.fn>).mockResolvedValue({
        status: "reverted",
      });

      const paymentPayload = await client.createPaymentPayload(2, baseRequirements);
      const fullPayload: PaymentPayload = {
        ...paymentPayload,
        accepted: baseRequirements,
        resource: { url: "", description: "", mimeType: "" },
      };

      const result = await facilitator.settle(fullPayload, baseRequirements);

      expect(result.success).toBe(false);
      expect(result.transaction).toBe("0xtxhash");
      expect(result.errorReason).toBe("invalid_transaction_state");
    });

    it("should return failure for invalid payload shape in settle", async () => {
      const fullPayload: PaymentPayload = {
        x402Version: 2,
        payload: { notAVoucher: true },
        accepted: baseRequirements,
        resource: { url: "", description: "", mimeType: "" },
      };

      const result = await facilitator.settle(fullPayload, baseRequirements);

      expect(result.success).toBe(false);
      expect(result.errorReason).toBe(Errors.ErrInvalidPayload);
    });
  });
});
