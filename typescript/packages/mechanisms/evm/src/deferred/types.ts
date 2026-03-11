/**
 * Deferred scheme EVM payload and voucher types.
 * Aligns with specs/schemes/deferred/scheme_deferred_evm.md.
 */

/**
 * EIP-712 signed voucher for the deferred scheme.
 * No expiry field; valueAggregate is monotonically increasing per voucher id.
 */
export type DeferredVoucher = {
  id: `0x${string}`;
  buyer: `0x${string}`;
  seller: `0x${string}`;
  valueAggregate: string;
  asset: `0x${string}`;
  timestamp: string;
  nonce: string;
  escrow: `0x${string}`;
  chainId: string;
};

/**
 * Payment payload for the deferred scheme.
 * Contains signed voucher and optional deposit authorization (EIP-2612) to fund escrow.
 */
export type DeferredEvmPayload = {
  signature: `0x${string}`;
  voucher: DeferredVoucher;
  depositAuthorization?: Record<string, unknown>;
};

/**
 * Type guard for deferred payload.
 */
export function isDeferredPayload(payload: Record<string, unknown>): payload is DeferredEvmPayload {
  const v = payload?.voucher as DeferredVoucher | undefined;
  return (
    typeof payload?.signature === "string" &&
    v != null &&
    typeof v.id === "string" &&
    typeof v.buyer === "string" &&
    typeof v.seller === "string" &&
    typeof v.valueAggregate === "string" &&
    typeof v.asset === "string" &&
    typeof v.timestamp === "string" &&
    typeof v.nonce === "string" &&
    typeof v.escrow === "string" &&
    typeof v.chainId === "string"
  );
}
