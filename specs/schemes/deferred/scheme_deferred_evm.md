# Scheme: `deferred` on EVM

## Summary

The `deferred` scheme on EVM uses **EIP-712 signed vouchers** as payment commitments from buyer to seller. The buyer first deposits funds (in a specific ERC-20) into an on-chain **escrow** for the seller; each voucher authorizes a payment against that escrow. Funds are deposited primarily via **signed deposit authorization** (gasless); direct `deposit()` is allowed but not the default. Settlement (claim) happens on-chain when the seller (or facilitator) calls the escrow contract.

This spec aligns with **x402 v2**: same `PaymentRequired`, `PaymentPayload`, and facilitator **POST /verify** and **POST /settle**; scheme-specific data is in `payload` and in `extra` of payment requirements.

---

## 1. PaymentRequirements (accepts.extra)

For the client to sign a **deposit authorization** (EIP-2612 permit or equivalent), the server MUST include token domain data in `extra`. The following are **required** when deposit-with-authorization is used:

| Field       | Type     | Required | Description                                |
| ----------- | -------- | -------- | ------------------------------------------ |
| `name`      | `string` | Yes      | ERC-20 token name (EIP-712 domain)         |
| `version`   | `string` | Yes      | ERC-20 domain version (EIP-712 domain)     |
| `escrow`    | `string` | Yes      | Escrow contract address                     |
| `chainId`   | `number` | Yes      | Chain ID (must match `network`)             |

Optional scheme-specific fields (e.g. `facilitator`) may be defined in the facilitator or escrow spec. The client uses `extra` to build the signed deposit authorization; without it, permit-based deposit is not possible.

**Note:** Deposit authorization is only supported for assets that implement **ERC-2612 (permit)**. For tokens without permit, the buyer must fund escrow via a direct `deposit()` call (on-chain, with gas).

---

## 2. Voucher Structure (EIP-712)

Vouchers are EIP-712 signed structs. There is **no expiry** field; see [scheme overview](scheme_deferred.md#no-expiry-on-vouchers).

| Field           | Type     | Description |
| --------------- | -------- | ----------- |
| `id`            | `bytes32`| Unique voucher id (e.g. per buyer–seller–asset–escrow) |
| `buyer`         | `address`| Payer (payment initiator) |
| `seller`        | `address`| Recipient (payment recipient) |
| `valueAggregate`| `uint256`| Total outstanding amount; monotonically increasing |
| `asset`         | `address`| ERC-20 token address |
| `timestamp`     | `uint64` | Last aggregation timestamp |
| `nonce`         | `uint256`| Incremented with each aggregation |
| `escrow`        | `address`| Escrow contract address |
| `chainId`       | `uint256`| Network chain ID |

Aggregation rules:

- **New voucher**: Client sends a voucher with `nonce = 0` (or initial value) and `valueAggregate = paymentRequirements.amount`.
- **Aggregation**: Client sends a voucher with `nonce = previousNonce + 1` and `valueAggregate = previousValueAggregate + paymentRequirements.amount`. Verifier MUST have access to the previous voucher (or stored state) to validate.

---

## 3. Payment Payload (payload)

The `payload` field in `PaymentPayload` contains:

| Field       | Type     | Required | Description |
| ----------- | -------- | -------- | ----------- |
| `signature` | `string` | Yes      | EIP-712 signature of the voucher |
| `voucher`   | `object` | Yes      | Voucher fields (id, buyer, seller, valueAggregate, asset, timestamp, nonce, escrow, chainId) |
| `depositAuthorization` | `object` | No | If present, signed deposit auth (e.g. EIP-2612) to fund escrow for this payment. Required when escrow balance is insufficient and token supports permit. |

When **depositAuthorization** is present, `extra` in payment requirements MUST include token domain (`name`, `version`) and escrow/chainId so the client can construct the permit. See [PaymentRequirements](#1-paymentrequirements-acceptsextra).

---

## 4. Verification Logic

The facilitator (or server) performing verification MUST:

1. **Signature**: Verify EIP-712 signature of `voucher` recovers to `voucher.buyer`.
2. **Network**: Verify `voucher.chainId` matches the chain implied by `paymentRequirements.network` (e.g. CAIP-2 `eip155:<chainId>`).
3. **Escrow / asset**: Verify `voucher.escrow` and `voucher.asset` match payment requirements and that the escrow contract exists and is authorized.
4. **Seller / payTo**: Verify `voucher.seller` equals `paymentRequirements.payTo`.
5. **Amount**:
   - **New voucher** (e.g. nonce 0): `voucher.valueAggregate` MUST equal `paymentRequirements.amount` (or the first payment amount).
   - **Aggregation**: `voucher.nonce` MUST equal `previousNonce + 1` and `voucher.valueAggregate` MUST equal `previousValueAggregate + paymentRequirements.amount`. The verifier MUST have the previous voucher or equivalent state.
6. **On-chain state**: Escrow balance for `(buyer, seller, asset)` MUST be ≥ `voucher.valueAggregate` (after any deposit from `depositAuthorization` in this payload).
7. **Deposit auth** (if present): If `depositAuthorization` is present, verify it and simulate its effect so that the escrow balance would be sufficient after deposit.

**Race / parallelism:** Verification is **sequential per voucher id**. Only one “next” nonce is valid at a time. Concurrent requests that reuse the same voucher id and nonce will conflict; one will pass and others will fail validation. Clients that need **parallel** flows (e.g. multiple simultaneous tool calls) SHOULD use **multiple voucher ids**. See [scheme overview](scheme_deferred.md#voucher-aggregation-and-parallelism).

---

## 5. Settlement Logic

Settlement is performed via the standard **POST /settle** with scheme-specific `extra` (see [Deferred facilitator](scheme_deferred_facilitator.md)). The facilitator (or server) submits the voucher to the escrow contract’s **claim** (or equivalent) function, transferring `valueAggregate` (or the claimed amount) from escrow to the seller. If the payload included a **depositAuthorization**, the facilitator may first execute the deposit, then the claim, in one or two transactions as defined by the escrow contract.

---

## 6. Example PaymentPayload (aggregation)

```json
{
  "x402Version": 2,
  "resource": { "url": "https://api.example.com/usage", "description": "Usage API", "mimeType": "application/json" },
  "accepted": {
    "scheme": "deferred",
    "network": "eip155:84532",
    "amount": "100",
    "asset": "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
    "payTo": "0x209693Bc6afc0C5328bA36FaF03C514EF312287C",
    "maxTimeoutSeconds": 60,
    "extra": {
      "name": "USDC",
      "version": "2",
      "escrow": "0x...",
      "chainId": 84532
    }
  },
  "payload": {
    "signature": "0x...",
    "voucher": {
      "id": "0x...",
      "buyer": "0x857b06519E91e3A54538791bDbb0E22373e36b66",
      "seller": "0x209693Bc6afc0C5328bA36FaF03C514EF312287C",
      "valueAggregate": "500",
      "asset": "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
      "timestamp": 1740672000,
      "nonce": "4",
      "escrow": "0x...",
      "chainId": "84532"
    }
  }
}
```

---

## 7. Error Codes

In addition to the core x402 error codes, the deferred EVM scheme may use:

- **`invalid_deferred_evm_payload_signature`**: Voucher signature invalid or does not recover to buyer.
- **`invalid_deferred_evm_voucher_aggregation`**: Nonce or valueAggregate does not match previous state.
- **`invalid_deferred_evm_insufficient_escrow`**: Escrow balance (after any deposit in payload) is less than valueAggregate.
- **`invalid_deferred_evm_deposit_auth`**: Deposit authorization missing or invalid when required (e.g. insufficient balance and token supports permit).

---

## References

- [Deferred scheme overview](scheme_deferred.md)
- [Deferred EVM escrow](scheme_deferred_evm_escrow.md)
- [Deferred facilitator](scheme_deferred_facilitator.md)
- [x402 specification v2](../../x402-specification-v2.md)
