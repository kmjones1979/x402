import { x402Client } from "@x402/core/client";
import { Network } from "@x402/core/types";
import { ClientEvmSigner } from "../../signer";
import { DeferredEvmScheme } from "./scheme";

/**
 * Configuration for registering the Deferred EVM scheme on an x402Client.
 */
export interface DeferredEvmClientConfig {
  signer: ClientEvmSigner;
  /** Optional: specific networks. If omitted, registers eip155:* */
  networks?: Network[];
}

/**
 * Registers the Deferred EVM scheme on an x402Client.
 * Clients can then create payment payloads for requirements with scheme "deferred".
 */
export function registerDeferredEvmScheme(client: x402Client, config: DeferredEvmClientConfig): x402Client {
  const scheme = new DeferredEvmScheme(config.signer);
  if (config.networks?.length) {
    config.networks.forEach(network => client.register(network, scheme));
  } else {
    client.register("eip155:*", scheme);
  }
  return client;
}
