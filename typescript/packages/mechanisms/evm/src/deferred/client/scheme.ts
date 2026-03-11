import {
  SchemeNetworkClient,
  PaymentRequirements,
  PaymentPayloadResult,
  PaymentPayloadContext,
} from "@x402/core/types";
import { getAddress } from "viem";
import { ClientEvmSigner } from "../../signer";
import { getEvmChainId, createNonce } from "../../utils";
import { DeferredEvmPayload, DeferredVoucher } from "../types";
import { deferredVoucherTypes, DEFERRED_VOUCHER_DOMAIN_NAME, DEFERRED_VOUCHER_DOMAIN_VERSION } from "../constants";

/**
 * EVM client implementation for the Deferred payment scheme.
 * Creates signed vouchers (EIP-712); supports new vouchers (nonce 0) only in this implementation.
 * Aggregation (nonce > 0) requires the client to track previous voucher state and pass it in context or a future extension.
 */
export class DeferredEvmScheme implements SchemeNetworkClient {
  readonly scheme = "deferred";

  constructor(private readonly signer: ClientEvmSigner) {}

  /**
   * Creates a payment payload for the Deferred scheme.
   * Builds a new voucher (nonce 0, valueAggregate = amount) and signs it with EIP-712.
   * Requires paymentRequirements.extra.escrow and paymentRequirements.extra.chainId (or derived from network).
   *
   * @param x402Version - The x402 protocol version
   * @param paymentRequirements - The payment requirements (must include extra.escrow; extra.chainId optional if network is eip155:*)
   * @param _context - Optional context (unused for base flow)
   * @returns Promise resolving to a payment payload result
   */
  async createPaymentPayload(
    x402Version: number,
    paymentRequirements: PaymentRequirements,
    _context?: PaymentPayloadContext,
  ): Promise<PaymentPayloadResult> {
    if (paymentRequirements.scheme !== "deferred") {
      throw new Error(`DeferredEvmScheme expects scheme "deferred", got "${paymentRequirements.scheme}"`);
    }

    const escrow = paymentRequirements.extra?.escrow as string | undefined;
    if (!escrow) {
      throw new Error("Deferred scheme requires paymentRequirements.extra.escrow");
    }

    const chainId = getEvmChainId(paymentRequirements.network);
    const timestamp = Math.floor(Date.now() / 1000);

    const voucher: DeferredVoucher = {
      id: createNonce(), // new voucher: random id; aggregation would reuse id
      buyer: this.signer.address,
      seller: getAddress(paymentRequirements.payTo) as `0x${string}`,
      valueAggregate: paymentRequirements.amount,
      asset: getAddress(paymentRequirements.asset) as `0x${string}`,
      timestamp: timestamp.toString(),
      nonce: "0", // new voucher
      escrow: getAddress(escrow) as `0x${string}`,
      chainId: chainId.toString(),
    };

    const domain = {
      name: DEFERRED_VOUCHER_DOMAIN_NAME,
      version: DEFERRED_VOUCHER_DOMAIN_VERSION,
      chainId,
      verifyingContract: getAddress(escrow) as `0x${string}`,
    };

    const message = {
      id: voucher.id,
      buyer: voucher.buyer,
      seller: voucher.seller,
      valueAggregate: BigInt(voucher.valueAggregate),
      asset: voucher.asset,
      timestamp: BigInt(voucher.timestamp),
      nonce: BigInt(voucher.nonce),
      escrow: voucher.escrow,
      chainId: BigInt(voucher.chainId),
    };

    const signature = await this.signer.signTypedData({
      domain,
      types: deferredVoucherTypes,
      primaryType: "DeferredVoucher",
      message,
    });

    const payload: DeferredEvmPayload = {
      signature,
      voucher,
    };

    return {
      x402Version,
      payload,
    };
  }
}
