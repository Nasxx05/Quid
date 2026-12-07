import { z } from 'zod';
import { USDC_MINT } from '@/core/address';
import { ProviderError, type PriceSource, type TokenPricePoint } from '../interfaces';
import { chunkArray } from './http';

const JUPITER_PRICE_V3_URL = 'https://api.jup.ag/price/v3';

const JupiterPriceV3Schema = z.record(
  z.string(),
  z
    .object({
      usdPrice: z.number().finite().nonnegative().optional(),
    })
    .nullable()
);

export interface JupiterPriceSourceOptions {
  apiKey: string;
  baseUrl?: string;
  batchSize?: number;
  fetchFn?: typeof fetch;
}

/**
 * Fallback price lookup using Jupiter Price API v3 (https://api.jup.ag/price/v3).
 */
export class JupiterPriceSource implements PriceSource {
  readonly name = 'Jupiter Price v3';
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly batchSize: number;
  private readonly fetchFn: typeof fetch;

  constructor(options: JupiterPriceSourceOptions) {
    const key = options.apiKey.trim();
    if (!key) {
      throw new ProviderError('auth_error', 'Jupiter Price v3', 'JUPITER_API_KEY is missing', false);
    }
    this.apiKey = key;
    this.baseUrl = (options.baseUrl ?? JUPITER_PRICE_V3_URL).replace(/\/+$/, '');
    this.batchSize = options.batchSize ?? 50;
    this.fetchFn = options.fetchFn ?? fetch;
  }

  async getPrices(
    mintAddresses: string[],
    signal?: AbortSignal
  ): Promise<Map<string, TokenPricePoint>> {
    const result = new Map<string, TokenPricePoint>();
    const uniqueMints = Array.from(new Set(mintAddresses)).filter((m) => m !== USDC_MINT);
    if (uniqueMints.length === 0) return result;

    const fetchedAt = new Date().toISOString();

    for (const batch of chunkArray(uniqueMints, this.batchSize)) {
      const url = `${this.baseUrl}?ids=${encodeURIComponent(batch.join(','))}`;
      const res = await this.fetchFn(url, {
        method: 'GET',
        headers: {
          'x-api-key': this.apiKey,
          Accept: 'application/json',
        },
        signal,
      });

      if (!res.ok) {
        // Non-fatal on fallback source: skip remaining fallback batches on 429/404/5xx
        continue;
      }

      const raw = await res.json().catch(() => null);
      const parsed = JupiterPriceV3Schema.safeParse(raw);
      if (!parsed.success) continue;

      for (const mint of batch) {
        const entry = parsed.data[mint];
        if (entry && entry.usdPrice !== undefined && Number.isFinite(entry.usdPrice)) {
          result.set(mint, {
            mintAddress: mint,
            unitPriceUsd: entry.usdPrice,
            priceSource: 'Jupiter Price v3 fallback',
            fetchedAt,
          });
        }
      }
    }

    return result;
  }
}

/**
 * Chains primary and fallback PriceSources; only queries fallback for mints missing from earlier sources.
 */
export class CompositePriceSource implements PriceSource {
  readonly name: string;
  private readonly primary: PriceSource;
  private readonly fallbacks: PriceSource[];

  constructor(primary: PriceSource, fallbacks: PriceSource[]) {
    this.primary = primary;
    this.fallbacks = fallbacks;
    this.name = [primary.name, ...fallbacks.map((f) => f.name)].join(' + ');
  }

  async getPrices(
    mintAddresses: string[],
    signal?: AbortSignal
  ): Promise<Map<string, TokenPricePoint>> {
    const merged = await this.primary.getPrices(mintAddresses, signal);

    for (const fb of this.fallbacks) {
      const missing = mintAddresses.filter((m) => m !== USDC_MINT && !merged.has(m));
      if (missing.length === 0) break;

      try {
        const fbMap = await fb.getPrices(missing, signal);
        for (const [mint, point] of fbMap.entries()) {
          if (!merged.has(mint)) {
            merged.set(mint, point);
          }
        }
      } catch {
        // Fallback failure should never discard primary CoinGecko prices
      }
    }

    return merged;
  }
}
