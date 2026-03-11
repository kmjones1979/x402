# Deferred Scheme (EVM): Escrow Contract

## Summary

The escrow contract holds ERC-20 funds that buyers allocate to specific sellers. Buyers **deposit** (directly or via **signed deposit authorization**); sellers **claim** against signed vouchers. Buyers can reduce their locked balance via **thaw** and **withdraw**. To keep the buyer experience gasless, the contract (or a relayer) can support a **flush** flow: the buyer signs a message authorizing thaw/withdraw, and a third party submits the transaction.

This document is part of the **deferred** scheme and is referenced from the [scheme overview](scheme_deferred.md#buyer-withdrawal-thaw--flush).

---

## 1. Core Functions

- **deposit(buyer, seller, asset, amount)**  
  Moves `amount` of `asset` from `buyer` to escrow, credited to the (buyer, seller, asset) account. May be called by the buyer directly or by a relayer using a **signed deposit authorization** (e.g. EIP-2612 permit + transferFrom).

- **claim(voucher, signature)**  
  Verifies the voucher signature, checks escrow balance ≥ voucher.valueAggregate for (voucher.buyer, voucher.seller, voucher.asset). The contract MUST track the **total previously claimed** per (buyer, seller, asset, voucherId) and transfer only the **delta** (`voucher.valueAggregate − previouslyClaimed`). After transfer, it updates the claimed counter to `voucher.valueAggregate`. This ensures that sequential claims on the same voucher ID (with increasing nonce and valueAggregate) pay the seller incrementally without double-paying. Each (voucherId, nonce) pair can only be claimed once; repeated calls with the same nonce MUST revert. Called by the seller or facilitator.

- **thaw(buyer, seller, asset, amount)**  
  Initiates or increases a “thawing” amount for the (buyer, seller, asset) account. After a thaw delay (e.g. time window), the buyer can **withdraw** that amount. Multiple thaw calls add to the thawing amount and typically reset the thaw timer. **Caller**: buyer (or an authorized relayer when using flush). This affects when the seller can no longer claim against that balance; see [scheme overview](scheme_deferred.md#buyer-withdrawal-thaw--flush).

- **withdraw(buyer, seller, asset, amount)**  
  Transfers `amount` from escrow back to `buyer` for the (buyer, seller, asset) account. Only allowed for balance that has been **thawed** and passed the thaw delay. **Caller**: buyer (or relayer for flush).

---

## 2. Flush (Gasless Thaw / Withdraw)

The buyer should not be forced to pay gas to thaw/withdraw. The contract (or a separate relayer contract) SHOULD support a **flush** flow:

- Buyer signs an EIP-712 message (or equivalent) that authorizes: “thaw and/or withdraw this amount for (buyer, seller, asset).”
- A relayer (e.g. facilitator or any authorized party) calls a function such as `flush(authorization, signature)` which:
  - Verifies the signature,
  - Applies thaw and/or withdraw as authorized,
  - Optionally pulls gas reimbursement from the withdrawn amount or from the signer.

Exact function names and signature format are implementation-defined; the important point is that the **top-level** deferred spec documents that buyers can withdraw via **thaw** (with gas) or **flush** (gasless). See [scheme overview](scheme_deferred.md#buyer-withdrawal-thaw--flush).

---

## 3. Thaw Delay and Balance Invariants

- **Thawing amount**: For each (buyer, seller, asset), the contract tracks a “thawing” amount and a timestamp (or block) after which that amount can be withdrawn. Calling `thaw` again adds to the thawing amount and resets the timer.
- **Invariant**: At all times, `balance >= thawingAmount` and `balance >= totalClaimedOrClaimable` for that account. Claims use the same balance; thaw limits how much can be withdrawn before the seller claims.

Implementations must define how “totalClaimedOrClaimable” is derived (e.g. from the maximum voucher valueAggregate ever accepted for that account, or from an explicit claimed counter). The EVM scheme verification rule “escrow balance ≥ voucher.valueAggregate” ensures that claim only succeeds when sufficient balance exists.

---

## 4. Reference Implementation

A reference implementation (e.g. `DeferredPaymentEscrow.sol`) would implement:

- Deposit (direct and with permit)
- Claim (voucher + signature verification)
- Thaw and withdraw
- Flush (signed thaw/withdraw)

Deployment addresses and exact ABI are chain-specific. The x402 deferred EVM spec references this escrow behavior; implementers may use their own audit and deployment.

---

## References

- [Deferred scheme overview](scheme_deferred.md)
- [Deferred EVM scheme](scheme_deferred_evm.md)
