# Extension: `deferred_voucher_store` (Recommended)

## Summary

The **deferred voucher store** is a **recommended** facilitator extension for the x402 `deferred` payment scheme. It allows facilitators to **persist** signed vouchers (e.g. by voucher id and nonce) so that resource servers can:

- Verify a payment with `extra.store: true` and have the facilitator retain the voucher.
- Later call **POST /settle** with **claim-by-reference** (e.g. voucher id + nonce) and optional or minimal `paymentRequirements`, so the facilitator resolves the voucher from storage and performs the on-chain claim.

This extension is **optional**. Servers can use the deferred scheme without it by storing vouchers themselves and always sending full `paymentPayload` and `paymentRequirements` to **POST /settle**. Making storage an extension preserves **facilitator portability**: a server is not locked to one facilitator by voucher data.

**Recommended** means: the behavior described here is a suggested pattern for implementers. Facilitators may store vouchers in any way they choose; the x402 protocol does not prescribe storage format or implementation. This document describes the **interface** (how verify/settle requests and responses interact with “stored” vouchers) so that servers and clients can rely on consistent behavior when the extension is advertised.

---

## When the Extension Is Used

- The facilitator lists `deferred_voucher_store` in **GET /supported** → `extensions`.
- The resource server sends **POST /verify** with deferred payload and `extra.store: true`. The facilitator, after successful verification, MAY persist the voucher (e.g. under voucher id + nonce).
- The resource server may later send **POST /settle** with a **voucher reference** in the payload (e.g. `{ voucherRef: { id, nonce } }`) and minimal or omitted `paymentRequirements`. The facilitator resolves the voucher from storage and performs the claim if valid.

Exact shape of “voucher reference” (e.g. `voucherRef.id`, `voucherRef.nonce`) is implementation-defined; the facilitator’s API documentation should specify how to reference a stored voucher.

---

## Storage and Implementation

Implementations are free to store vouchers in any backend (database, key-value store, etc.). The specification does not mandate schema, retention, or replication. The only requirement is that when the facilitator accepts `extra.store: true` and later accepts a claim-by-reference settle, it must have retained enough data to validate and execute the claim (voucher fields, signature, and any rules from the deferred EVM spec).

---

## References

- [Deferred scheme overview](../schemes/deferred/scheme_deferred.md)
- [Deferred facilitator behavior](../schemes/deferred/scheme_deferred_facilitator.md)
- [x402 specification v2](../x402-specification-v2.md) (extensions)
