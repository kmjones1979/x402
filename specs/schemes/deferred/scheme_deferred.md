# Scheme: `deferred`

## Summary

The `deferred` scheme supports **trust-minimized micropayments**. Unlike the `exact` scheme, which requires immediate on-chain settlement, `deferred` lets clients issue **signed vouchers** (off-chain commitments) that can be aggregated and later redeemed by the seller. This enables payments smaller than the minimum feasible on-chain transaction cost.

**Flow (high level):**

1. **Fund escrow**: Buyer deposits funds into an on-chain escrow for a specific seller (typically via **signed deposit authorization**; see chain-specific spec).
2. **Pay with vouchers**: For each micropayment, the buyer sends a **signed voucher** in the payment payload. Vouchers can **aggregate**: multiple payments can increase the total owed on the same voucher id.
3. **Verify**: Server (or facilitator) verifies the voucher and optional deposit auth against payment requirements (see [Facilitator interface](scheme_deferred_facilitator.md)).
4. **Settle**: When economically viable, the seller **claims** the voucher on-chain via the standard **POST /settle** endpoint (with scheme-specific `extra`; see facilitator spec).

This scheme is designed for **small amounts**. For larger payments, clients should use `exact` (or `upto` where applicable). Implementations may **ignore deferred** when the required amount exceeds a small threshold (e.g. $0.01) so that large payments use exact settlement; see [Implementation notes](#implementation-notes).

---

## Use Cases

- **API monetization**: Per-call micropayments (e.g. per LLM token or per request) without on-chain settlement every time.
- **Agent / MCP**: Autonomous agents paying for many small resource accesses; vouchers aggregate and settle in batch.
- **Streaming or metered access**: Many tiny debits against a single escrow balance, settled periodically.

---

## Buyer Withdrawal (Thaw / Flush)

Escrow locks funds for the seller until vouchers are claimed or the buyer withdraws. To avoid lock-in and gas burden on the buyer:

- **Thaw**: The buyer initiates a thaw of a given amount (and optionally later withdraws). This is an on-chain call and requires gas.
- **Flush (gasless)**: The buyer signs a **flush** message; a relayer (or the facilitator) submits the thaw/withdraw on their behalf. This keeps the flow gasless for the buyer.

Chain-specific escrow specs (e.g. [EVM escrow](scheme_deferred_evm_escrow.md)) define thaw and flush in detail. The **top-level** flow is: buyer may withdraw via thaw (with gas) or via signed flush (gasless). Servers should be aware that balances can decrease after a thaw period.

---

## Voucher Aggregation and Parallelism

- **Aggregation**: Multiple payments can apply to the same voucher **id** by incrementing **nonce** and **valueAggregate** in a monotonic way. Verification enforces `nonce == previousNonce + 1` and `valueAggregate == previousValueAggregate + paymentRequirements.amount` (or equivalent).
- **Parallelism**: The base design is **sequential per voucher id** (one accepted nonce per id at a time). For **parallel** tool calls or concurrent requests, clients should use **multiple voucher ids** (e.g. one per logical stream or request batch). Implementations and docs should note that agents doing parallel tool calls may need multiple voucher ids.

---

## No Expiry on Vouchers

Vouchers in this scheme **do not** carry an expiry field. Expiry was considered for predictable buyer balances but, with small amounts and deposit-with-auth as the primary funding path, it was removed to reduce adversarial use (e.g. forcing last-minute claims). Sellers can still claim when it is gas-efficient.

---

## Implementation Notes

- **Large-amount guidance**: The spec does not mandate a maximum escrow or voucher amount. It is **recommended** that clients (e.g. `selectPaymentRequirements`) treat deferred as suitable only for small amounts (e.g. ≤ $0.01) and use `exact` (or `upto`) for larger payments. This keeps escrow funding low-friction and avoids large locked balances in deferred.
- **Storage**: Servers may store vouchers themselves. Facilitators that support deferred implement **verify** and **settle**; **voucher storage** is an optional facilitator extension (see [deferred voucher store](../../extensions/deferred_voucher_store.md)).

---

## References

- [Deferred EVM scheme](scheme_deferred_evm.md) — voucher format, deposit auth, verification, settlement.
- [Deferred EVM escrow](scheme_deferred_evm_escrow.md) — deposit, thaw, withdraw, flush.
- [Deferred facilitator behavior](scheme_deferred_facilitator.md) — /verify, /settle, `extra.deposit`, `extra.claim`, optional paymentRequirements on claim-by-reference.
- [Deferred voucher store (recommended extension)](../../extensions/deferred_voucher_store.md).
