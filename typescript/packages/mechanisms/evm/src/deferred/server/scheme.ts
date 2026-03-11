import {
  AssetAmount,
  Network,
  PaymentRequirements,
  Price,
  SchemeNetworkServer,
  MoneyParser,
} from "@x402/core/types";
import { getEvmChainId } from "../../utils";

/**
 * Default escrow contract addresses per network (optional).
 * Servers can override by setting extra.escrow in payment requirements before calling enhancePaymentRequirements.
 * If no default exists for a network, extra.escrow must be set by the server.
 */
const DEFAULT_ESCROW_BY_NETWORK: Record<string, string> = {
  // Add deployed escrow addresses per network when available.
  // "eip155:84532": "0x...",  // Base Sepolia
  // "eip155:8453": "0x...",   // Base mainnet
};

/**
 * EVM server implementation for the Deferred payment scheme.
 * Parses price to amount/asset; enhances payment requirements with extra.escrow, extra.chainId, extra.name, extra.version for voucher and permit signing.
 */
export class DeferredEvmScheme implements SchemeNetworkServer {
  readonly scheme = "deferred";
  private moneyParsers: MoneyParser[] = [];

  registerMoneyParser(parser: MoneyParser): DeferredEvmScheme {
    this.moneyParsers.push(parser);
    return this;
  }

  async parsePrice(price: Price, network: Network): Promise<AssetAmount> {
    if (typeof price === "object" && price !== null && "amount" in price) {
      if (!price.asset) {
        throw new Error(`Asset address must be specified for AssetAmount on network ${network}`);
      }
      return {
        amount: price.amount,
        asset: price.asset,
        extra: price.extra || {},
      };
    }

    const amount = this.parseMoneyToDecimal(price as string | number);
    for (const parser of this.moneyParsers) {
      const result = await parser(amount, network);
      if (result !== null) return result;
    }

    return this.defaultMoneyConversion(amount, network);
  }

  /**
   * Ensures payment requirements include deferred-specific extra: escrow, chainId, name, version.
   * Uses DEFAULT_ESCROW_BY_NETWORK if extra.escrow is not set.
   */
  async enhancePaymentRequirements(
    paymentRequirements: PaymentRequirements,
    supportedKind: {
      x402Version: number;
      scheme: string;
      network: Network;
      extra?: Record<string, unknown>;
    },
    _extensionKeys: string[],
  ): Promise<PaymentRequirements> {
    const network = supportedKind.network;
    const extra = { ...paymentRequirements.extra };

    if (!extra.escrow) {
      const defaultEscrow = DEFAULT_ESCROW_BY_NETWORK[network];
      if (defaultEscrow) extra.escrow = defaultEscrow;
      else throw new Error(`Deferred scheme requires extra.escrow for network ${network}; no default configured.`);
    }
    if (extra.chainId == null) {
      extra.chainId = getEvmChainId(network);
    }
    if (!extra.name || !extra.version) {
      const chainId = typeof extra.chainId === "number" ? extra.chainId : getEvmChainId(network);
      const tokenDefaults = this.getTokenDefaults(chainId);
      if (!extra.name) extra.name = tokenDefaults.name;
      if (!extra.version) extra.version = tokenDefaults.version;
    }

    return { ...paymentRequirements, extra };
  }

  private getTokenDefaults(chainId: number): { name: string; version: string } {
    const TOKEN_DEFAULTS: Record<number, { name: string; version: string }> = {
      84532: { name: "USDC", version: "2" },
      8453: { name: "USD Coin", version: "2" },
    };
    const defaults = TOKEN_DEFAULTS[chainId];
    if (!defaults) {
      throw new Error(`No default token name/version for chainId ${chainId}; set extra.name and extra.version explicitly.`);
    }
    return defaults;
  }

  private parseMoneyToDecimal(money: string | number): number {
    if (typeof money === "number") return money;
    const cleanMoney = (money as string).replace(/^\$/, "").trim();
    const amount = parseFloat(cleanMoney);
    if (isNaN(amount)) throw new Error(`Invalid money format: ${money}`);
    return amount;
  }

  private defaultMoneyConversion(amount: number, network: Network): AssetAmount {
    const chainId = getEvmChainId(network);
    const decimals = 6;
    const [intPart, decPart = ""] = String(amount).split(".");
    const paddedDec = decPart.padEnd(decimals, "0").slice(0, decimals);
    const tokenAmount = (intPart + paddedDec).replace(/^0+/, "") || "0";

    const assets: Record<number, { address: string; name: string; version: string }> = {
      84532: {
        address: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
        name: "USDC",
        version: "2",
      },
      8453: {
        address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
        name: "USD Coin",
        version: "2",
      },
    };

    const assetInfo = assets[chainId];
    if (!assetInfo) {
      throw new Error(`No default asset configured for network ${network} (chainId ${chainId})`);
    }

    return {
      amount: tokenAmount,
      asset: assetInfo.address,
      extra: {
        name: assetInfo.name,
        version: assetInfo.version,
      },
    };
  }
}
