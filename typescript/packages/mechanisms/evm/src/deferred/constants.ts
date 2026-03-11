/**
 * EIP-712 types and ABI for the deferred scheme.
 * Voucher structure matches specs/schemes/deferred/scheme_deferred_evm.md.
 */

/** EIP-712 type definition for DeferredVoucher (must match escrow contract). */
export const deferredVoucherTypes = {
  DeferredVoucher: [
    { name: "id", type: "bytes32" },
    { name: "buyer", type: "address" },
    { name: "seller", type: "address" },
    { name: "valueAggregate", type: "uint256" },
    { name: "asset", type: "address" },
    { name: "timestamp", type: "uint64" },
    { name: "nonce", type: "uint256" },
    { name: "escrow", type: "address" },
    { name: "chainId", type: "uint256" },
  ],
} as const;

/** EIP-712 domain name for deferred escrow voucher signing. */
export const DEFERRED_VOUCHER_DOMAIN_NAME = "x402-deferred-escrow";

/** EIP-712 domain version for deferred escrow voucher signing. */
export const DEFERRED_VOUCHER_DOMAIN_VERSION = "1";

/**
 * Minimal ABI for a deferred payment escrow contract.
 * Implementations must expose at least: getBalance(buyer, seller, asset), claim(voucher, signature).
 * Exact function signatures may vary; this is a reference for the reference implementation.
 */
export const deferredEscrowABI = [
  {
    type: "function",
    name: "getBalance",
    inputs: [
      { name: "buyer", type: "address" },
      { name: "seller", type: "address" },
      { name: "asset", type: "address" },
    ],
    outputs: [{ type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "claim",
    inputs: [
      { name: "voucher", type: "tuple", components: [
        { name: "id", type: "bytes32" },
        { name: "buyer", type: "address" },
        { name: "seller", type: "address" },
        { name: "valueAggregate", type: "uint256" },
        { name: "asset", type: "address" },
        { name: "timestamp", type: "uint64" },
        { name: "nonce", type: "uint256" },
        { name: "escrow", type: "address" },
        { name: "chainId", type: "uint256" },
      ]},
      { name: "signature", type: "bytes" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
] as const;
