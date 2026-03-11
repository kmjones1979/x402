# Deferred Scheme: Facilitator Behavior

## Summary

The deferred scheme uses the same facilitator API as x402 v2: **POST /verify** and **POST /settle**. No scheme-specific endpoints are required. Deferred-specific behavior is expressed via:

- **paymentPayload.payload**: voucher (and optional depositAuthorization).
- **paymentRequirements.extra**: scheme-specific fields (`escrow`, `chainId`, `name`, `version`) defined in [scheme_deferred_evm.md](scheme_deferred_evm.md#1-paymentrequirements-extra).
- **paymentPayload.extra** (optional, top-level on `paymentPayload`): deferred-specific action hints (`deposit`, `claim`, `store`) used by the facilitator to determine which operations to perform at verify/settle time. These are **not** the same as `paymentRequirements.extra`.

Voucher **storage** is **not** required for facilitators. Servers may store vouchers themselves and still use any facilitator for verify/settle. Facilitators that wish to offer voucher persistence do so via the **deferred voucher store** extension (recommended). This keeps **facilitator portability**: a server is not locked to a single facilitator by voucher storage.

---

## 1. POST /verify

**Request:** Same as x402 v2: `x402Version`, `paymentPayload`, `paymentRequirements`.

- For deferred, `paymentPayload.payload` contains `signature`, `voucher`, and optionally `depositAuthorization`.
- Verification rules are per [scheme_deferred_evm.md](scheme_deferred_evm.md#4-verification-logic) (signature, chainId, escrow, seller, amount/aggregation, on-chain balance, deposit auth).

**Action hints via `paymentPayload.extra`:**

Action hints live in `paymentPayload.extra` (a top-level field on the `PaymentPayload` object alongside `payload` and `accepted`). They direct the facilitator's behavior for this scheme:

- **`paymentPayload.extra.deposit`**: If true, the facilitator should treat the payload as including a deposit authorization and, when verifying, consider the escrow balance **after** that deposit. This does not require the facilitator to perform deposit at verify time; it only affects balance checks.
- **`paymentPayload.extra.store`**: If true and the facilitator implements the [deferred voucher store](../../extensions/deferred_voucher_store.md) extension, the facilitator may **persist** the voucher (e.g. by voucher id + nonce) after verification. The server can later settle by reference (see [POST /settle](#2-post-settle)). If the facilitator does not support the extension, it MUST ignore this field.

**Response:** Standard VerifyResponse (`isValid`, `invalidReason`, `payer`). `payer` is the voucher's `buyer`.

---

## 2. POST /settle

**Request:** Same as x402 v2: `x402Version`, `paymentPayload`, `paymentRequirements`. Action hints in `paymentPayload.extra` drive the action:

- **`paymentPayload.extra.deposit`**: If true, the facilitator MUST execute the **deposit** (using `payload.depositAuthorization` if present) before or as part of settlement, so that escrow has sufficient balance for the claim.
- **`paymentPayload.extra.claim`**: If true, the facilitator MUST execute **on-chain claim** for the voucher in `paymentPayload.payload`. This is the normal "settle deferred payment" action. The facilitator submits the voucher and signature to the escrow contract's claim function.

Typical flows:

1. **Verify then settle (same request data)**
   Server calls **POST /verify** with paymentPayload + paymentRequirements. If valid, server does work, then calls **POST /settle** with the same payload and requirements, setting `paymentPayload.extra: { claim: true }` (and `deposit: true` if deposit was in the payload).

2. **Settle with deposit**
   If the payload includes `depositAuthorization` and the server wants the facilitator to perform the deposit at settle time, send **POST /settle** with `paymentPayload.extra: { deposit: true, claim: true }`.

3. **Claim by reference (optional)**
   When the facilitator supports the [deferred voucher store](../../extensions/deferred_voucher_store.md) extension and the server previously verified with `paymentPayload.extra.store: true`, the server may later call **POST /settle** with a **voucher reference** (e.g. voucher id + nonce) in the payload instead of the full voucher. In that case, **paymentRequirements may be omitted or minimal** (e.g. scheme, network, payTo), as long as the facilitator can resolve the voucher from storage and validate the claim. The facilitator MUST only accept claim-by-reference if it has the stored voucher and the claim is valid (signature, balance, etc.). This preserves facilitator portability: servers that store vouchers themselves always send full payload + paymentRequirements; only when using the facilitator's store can they use a reference and reduced/omitted requirements.

**Response:** Standard SettlementResponse (`success`, `transaction`, `network`, `payer`, `errorReason` if failed).

---

## 3. No Separate Endpoints

There is **no** separate `POST /vouchers` or `POST /vouchers/:id/:nonce/settle`. Voucher submission is part of the normal payment payload; settlement is always **POST /settle** with `paymentPayload.extra.claim: true`. This avoids spam surface: "posting" a voucher is equivalent to sending a payment payload that passes verification (and thus commits the client to funded escrow).

---

## 4. GET /supported

Facilitators that support deferred include in `kinds` an entry with `scheme: "deferred"` and the appropriate `network`. If they implement the optional voucher store, they list the extension (e.g. `deferred_voucher_store`) in `extensions`.

---

## References

- [x402 specification v2](../../x402-specification-v2.md) (facilitator interface)
- [Deferred EVM scheme](scheme_deferred_evm.md)
- [Deferred voucher store (recommended extension)](../../extensions/deferred_voucher_store.md)
