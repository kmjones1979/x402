import { x402ResourceServer } from "@x402/core/server";
import { Network } from "@x402/core/types";
import { DeferredEvmScheme } from "./scheme";

/**
 * Configuration for registering the Deferred EVM scheme on an x402ResourceServer.
 */
export interface DeferredEvmResourceServerConfig {
  networks?: Network[];
}

/**
 * Registers the Deferred EVM scheme on an x402ResourceServer.
 * Server can then parse prices and enhance payment requirements for scheme "deferred".
 */
export function registerDeferredEvmScheme(
  server: x402ResourceServer,
  config: DeferredEvmResourceServerConfig = {},
): x402ResourceServer {
  const scheme = new DeferredEvmScheme();
  if (config.networks?.length) {
    config.networks.forEach(network => server.register(network, scheme));
  } else {
    server.register("eip155:*", scheme);
  }
  return server;
}
