import { x402Facilitator } from "@x402/core/facilitator";
import { Network } from "@x402/core/types";
import { FacilitatorEvmSigner } from "../../signer";
import { DeferredEvmScheme } from "./scheme";

/**
 * Configuration for registering the Deferred EVM scheme on an x402Facilitator.
 */
export interface DeferredEvmFacilitatorConfig {
  signer: FacilitatorEvmSigner;
  networks: Network | Network[];
}

/**
 * Registers the Deferred EVM scheme on an x402Facilitator.
 * Facilitator will verify and settle deferred vouchers for the given networks.
 */
export function registerDeferredEvmScheme(
  facilitator: x402Facilitator,
  config: DeferredEvmFacilitatorConfig,
): x402Facilitator {
  const scheme = new DeferredEvmScheme(config.signer);
  facilitator.register(config.networks, scheme);
  return facilitator;
}
