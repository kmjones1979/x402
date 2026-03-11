import {
  PaymentPayload,
  PaymentRequirements,
  SchemeNetworkFacilitator,
  FacilitatorContext,
  SettleResponse,
  VerifyResponse,
} from "@x402/core/types";
import { getAddress } from "viem";
import { FacilitatorEvmSigner } from "../../signer";
import { getEvmChainId } from "../../utils";
import { DeferredEvmPayload, DeferredVoucher, isDeferredPayload } from "../types";
import { deferredVoucherTypes, DEFERRED_VOUCHER_DOMAIN_NAME, DEFERRED_VOUCHER_DOMAIN_VERSION, deferredEscrowABI } from "../constants";
import * as Errors from "./errors";

/**
 * EVM facilitator implementation for the Deferred payment scheme.
 * Verifies EIP-712 voucher signature and escrow balance; settles by calling escrow.claim().
 */
export class DeferredEvmScheme implements SchemeNetworkFacilitator {
  readonly scheme = "deferred";
  readonly caipFamily = "eip155:*";

  constructor(private readonly signer: FacilitatorEvmSigner) {}

  getExtra(_: string): Record<string, unknown> | undefined {
    return undefined;
  }

  getSigners(_: string): string[] {
    return [...this.signer.getAddresses()];
  }

  async verify(
    payload: PaymentPayload,
    requirements: PaymentRequirements,
    _context?: FacilitatorContext,
  ): Promise<VerifyResponse> {
    const raw = payload.payload as Record<string, unknown>;
    if (!isDeferredPayload(raw)) {
      return {
        isValid: false,
        invalidReason: Errors.ErrInvalidPayload,
        payer: (raw?.voucher as DeferredVoucher)?.buyer ?? undefined,
      };
    }

    const { signature, voucher } = raw as DeferredEvmPayload;
    const payer = voucher.buyer;

    if (payload.accepted.scheme !== "deferred" || requirements.scheme !== "deferred") {
      return { isValid: false, invalidReason: Errors.ErrInvalidScheme, payer };
    }

    const escrow = requirements.extra?.escrow as string | undefined;
    if (!escrow) {
      return { isValid: false, invalidReason: Errors.ErrMissingExtra, payer };
    }

    const chainId = getEvmChainId(requirements.network);
    if (voucher.chainId !== chainId.toString()) {
      return {
        isValid: false,
        invalidReason: Errors.ErrChainIdMismatch,
        payer,
      };
    }

    if (getAddress(voucher.escrow) !== getAddress(escrow)) {
      return {
        isValid: false,
        invalidReason: Errors.ErrEscrowMismatch,
        payer,
      };
    }

    if (getAddress(voucher.asset) !== getAddress(requirements.asset)) {
      return {
        isValid: false,
        invalidReason: Errors.ErrAssetMismatch,
        payer,
      };
    }

    if (getAddress(voucher.seller) !== getAddress(requirements.payTo)) {
      return {
        isValid: false,
        invalidReason: Errors.ErrSellerMismatch,
        payer,
      };
    }

    // New voucher: nonce 0, valueAggregate === amount
    const nonce = BigInt(voucher.nonce);
    if (nonce !== 0n) {
      return {
        isValid: false,
        invalidReason: Errors.ErrVoucherAggregation,
        payer,
      };
    }
    if (BigInt(voucher.valueAggregate) !== BigInt(requirements.amount)) {
      return {
        isValid: false,
        invalidReason: Errors.ErrVoucherAmount,
        payer,
      };
    }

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

    let isValid = false;
    try {
      isValid = await this.signer.verifyTypedData({
        address: voucher.buyer,
        domain,
        types: deferredVoucherTypes,
        primaryType: "DeferredVoucher",
        message,
        signature,
      });
    } catch {
      isValid = false;
    }

    if (!isValid) {
      return { isValid: false, invalidReason: Errors.ErrInvalidSignature, payer };
    }

    // On-chain: escrow balance >= valueAggregate
    try {
      const balance = (await this.signer.readContract({
        address: getAddress(escrow) as `0x${string}`,
        abi: deferredEscrowABI,
        functionName: "getBalance",
        args: [voucher.buyer, voucher.seller, voucher.asset],
      })) as bigint;

      if (balance < BigInt(voucher.valueAggregate)) {
        return {
          isValid: false,
          invalidReason: Errors.ErrInsufficientEscrow,
          payer,
        };
      }
    } catch (err) {
      return {
        isValid: false,
        invalidReason: `${Errors.ErrEscrowReadFailed}: ${(err as Error)?.message ?? "unknown"}`,
        payer,
      };
    }

    return { isValid: true, payer };
  }

  async settle(
    payload: PaymentPayload,
    requirements: PaymentRequirements,
    _context?: FacilitatorContext,
  ): Promise<SettleResponse> {
    const raw = payload.payload as Record<string, unknown>;
    if (!isDeferredPayload(raw)) {
      return {
        success: false,
        transaction: "",
        network: payload.accepted.network,
        errorReason: Errors.ErrInvalidPayload,
        payer: (raw?.voucher as DeferredVoucher)?.buyer ?? undefined,
      };
    }

    const { signature, voucher } = raw as DeferredEvmPayload;
    const payer = voucher.buyer;
    const network = payload.accepted.network;

    const verifyResult = await this.verify(payload, requirements, _context);
    if (!verifyResult.isValid) {
      return {
        success: false,
        transaction: "",
        network,
        errorReason: verifyResult.invalidReason ?? Errors.ErrInvalidScheme,
        payer,
      };
    }

    const escrow = requirements.extra?.escrow as string;
    if (!escrow) {
      return {
        success: false,
        transaction: "",
        network,
        errorReason: Errors.ErrMissingExtra,
        payer,
      };
    }

    try {
      const voucherStruct = {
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

      const tx = await this.signer.writeContract({
        address: getAddress(escrow) as `0x${string}`,
        abi: deferredEscrowABI,
        functionName: "claim",
        args: [voucherStruct, signature],
      });

      const receipt = await this.signer.waitForTransactionReceipt({ hash: tx });
      if (receipt.status !== "success") {
        return {
          success: false,
          transaction: tx,
          network,
          errorReason: "invalid_transaction_state",
          payer,
        };
      }

      return {
        success: true,
        transaction: tx,
        network,
        payer,
      };
    } catch (err) {
      return {
        success: false,
        transaction: "",
        network,
        errorReason: (err as Error)?.message ?? "unexpected_settle_error",
        payer,
      };
    }
  }
}
