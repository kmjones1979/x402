import { describe, it, expect } from "vitest";
import { DeferredEvmScheme } from "../../../src/deferred/server/scheme";
import type { PaymentRequirements } from "@x402/core/types";

describe("DeferredEvmScheme (Server)", () => {
  const server = new DeferredEvmScheme();

  describe("parsePrice", () => {
    describe("Base Sepolia network", () => {
      const network = "eip155:84532";

      it("should parse dollar string prices", async () => {
        const result = await server.parsePrice("$0.10", network);
        expect(result.amount).toBe("100000");
        expect(result.asset).toBe("0x036CbD53842c5426634e7929541eC2318f3dCF7e");
        expect(result.extra).toEqual({ name: "USDC", version: "2" });
      });

      it("should parse number prices", async () => {
        const result = await server.parsePrice(0.1, network);
        expect(result.amount).toBe("100000");
        expect(result.asset).toBe("0x036CbD53842c5426634e7929541eC2318f3dCF7e");
      });

      it("should handle whole numbers", async () => {
        const result = await server.parsePrice("1", network);
        expect(result.amount).toBe("1000000");
      });
    });

    describe("Base mainnet network", () => {
      const network = "eip155:8453";

      it("should use Base mainnet USDC address", async () => {
        const result = await server.parsePrice("1.00", network);
        expect(result.asset).toBe("0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913");
        expect(result.amount).toBe("1000000");
        expect(result.extra).toEqual({ name: "USD Coin", version: "2" });
      });
    });

    describe("pre-parsed price objects", () => {
      it("should handle pre-parsed price objects with asset", async () => {
        const result = await server.parsePrice(
          {
            amount: "123456",
            asset: "0x1234567890123456789012345678901234567890",
            extra: { foo: "bar" },
          },
          "eip155:84532",
        );
        expect(result.amount).toBe("123456");
        expect(result.asset).toBe("0x1234567890123456789012345678901234567890");
        expect(result.extra).toEqual({ foo: "bar" });
      });
    });

    it("should throw for unknown network default asset", async () => {
      await expect(server.parsePrice("1", "eip155:99999")).rejects.toThrow(/No default asset/);
    });
  });

  describe("enhancePaymentRequirements", () => {
    const supportedKind = {
      x402Version: 2,
      scheme: "deferred",
      network: "eip155:84532" as const,
    };

    it("should add chainId when missing", async () => {
      const requirements: PaymentRequirements = {
        scheme: "deferred",
        network: "eip155:84532",
        amount: "100",
        asset: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
        payTo: "0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb0",
        maxTimeoutSeconds: 60,
        extra: {
          escrow: "0x0000000000000000000000000000000000000420",
        },
      };
      const result = await server.enhancePaymentRequirements(requirements, supportedKind, []);
      expect(result.extra?.chainId).toBe(84532);
      expect(result.extra?.escrow).toBe(requirements.extra?.escrow);
      expect(result.extra?.name).toBe("USDC");
      expect(result.extra?.version).toBe("2");
    });

    it("should preserve existing extra.escrow and add name/version", async () => {
      const requirements: PaymentRequirements = {
        scheme: "deferred",
        network: "eip155:84532",
        amount: "100",
        asset: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
        payTo: "0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb0",
        maxTimeoutSeconds: 60,
        extra: {
          escrow: "0x0000000000000000000000000000000000000421",
        },
      };
      const result = await server.enhancePaymentRequirements(requirements, supportedKind, []);
      expect(result.extra?.escrow).toBe("0x0000000000000000000000000000000000000421");
      expect(result.extra?.name).toBe("USDC");
      expect(result.extra?.version).toBe("2");
    });

    it("should throw when extra.escrow is missing and no default for network", async () => {
      const requirements: PaymentRequirements = {
        scheme: "deferred",
        network: "eip155:84532",
        amount: "100",
        asset: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
        payTo: "0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb0",
        maxTimeoutSeconds: 60,
        extra: {},
      };
      await expect(
        server.enhancePaymentRequirements(requirements, supportedKind, []),
      ).rejects.toThrow(/extra\.escrow/);
    });
  });
});
