import { z } from 'zod';
import { USDC_MINT } from '@/core/address';
import { ProviderError, type PriceSource, type TokenPricePoint } from '../interfaces';
import { assertHttpOk, chunkArray } from './http';

const COINGECKO_PRO_BASE = 'https://pro-api.coingecko.com/api/v3';

const SimpleTokenPriceSchema = z.record(
  z.string(),
  z.object({
    usd: z.number().finite().nonnegative().optional(),
    last_updated_at: z.number().optional(),
  })
);

const OnchainTokenPriceSchema = z.object({
  data: z
    .object({
      attributes: z
        .object({
          token_prices: z.record(z.string(), z.union([z.string(), z.number()]).nullable()).optional(),
        })
        .optional(),
    })
    .optional(),
});

export interface CoinGeckoPriceSourceOptions {
  apiKey: string;
  baseUrl?: string;
  simpleBatchSize?: number;
  onchainBatchSize?: number;
  fetchFn?: typeof fetch;
}

export class CoinGeckoPriceSource implements PriceSource {
  readonly name = 'CoinGecko Pro API';
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly simpleBatchSize: number;
  private readonly onchainBatchSize: number;
  private readonly fetchFn: typeof fetch;

  constructor(options: CoinGeckoPriceSourceOptions) {
    const key = options.apiKey.trim();
    if (!key) {
      throw new ProviderError('auth_error', 'CoinGecko Pro', 'COINGECKO_PRO_API_KEY is missing', false);
    }
    this.apiKey = key;
    this.baseUrl = (options.baseUrl ?? COINGECKO_PRO_BASE).replace(/\/+$/, '');
    // /simple/token_price/solana supports up to 515 addresses; 100 keeps URLs compact.
    this.simpleBatchSize = options.simpleBatchSize ?? 100;
    // Analyst plan /onchain/simple/networks/solana/token_price supports up to 100 addresses.
    this.onchainBatchSize = options.onchainBatchSize ?? 50;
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

    // 1. Primary batch lookup: /simple/token_price/solana
    for (const batch of chunkArray(uniqueMints, this.simpleBatchSize)) {
      const url = `${this.baseUrl}/simple/token_price/solana?contract_addresses=${encodeURIComponent(
        batch.join(',')
      )}&vs_currencies=usd&include_last_updated_at=true`;

      const res = await this.fetchFn(url, {
        method: 'GET',
        headers: {
          'x-cg-pro-api-key': this.apiKey,
          Accept: 'application/json',
        },
        signal,
      });

      assertHttpOk(res, this.name, 'CoinGecko Pro simple/token_price');

      const raw = await res.json().catch(() => null);
      const parsed = SimpleTokenPriceSchema.safeParse(raw);
      if (!parsed.success) {
        throw new ProviderError(
          'invalid_response',
          this.name,
          'Invalid schema from CoinGecko /simple/token_price/solana',
          false
        );
      }

      const lowerLookup = new Map<string, number>();
      for (const [key, entry] of Object.entries(parsed.data)) {
        if (entry.usd !== undefined) {
          lowerLookup.set(key.toLowerCase(), entry.usd);
        }
      }

      for (const mint of batch) {
        const direct = parsed.data[mint]?.usd ?? lowerLookup.get(mint.toLowerCase());
        if (direct !== undefined && Number.isFinite(direct) && direct >= 0) {
          result.set(mint, {
            mintAddress: mint,
            unitPriceUsd: direct,
            priceSource: 'CoinGecko Pro spot',
            fetchedAt,
          });
        }
      }
    }

    // 2. Fallback for unindexed mints: /onchain/simple/networks/solana/token_price/{addresses}
    const missingMints = uniqueMints.filter((m) => !result.has(m));
    if (missingMints.length > 0) {
      for (const batch of chunkArray(missingMints, this.onchainBatchSize)) {
        const joined = batch.map((m) => encodeURIComponent(m)).join(',');
        const url = `${this.baseUrl}/onchain/simple/networks/solana/token_price/${joined}`;

        const res = await this.fetchFn(url, {
          method: 'GET',
          headers: {
            'x-cg-pro-api-key': this.apiKey,
            Accept: 'application/json',
          },
          signal,
        });

        if (res.status === 404) {
          // On-chain endpoint returns 404 if none of the tokens have indexed pools
          continue;
        }
        assertHttpOk(res, this.name, 'CoinGecko Pro onchain token_price');

        const raw = await res.json().catch(() => null);
        const parsed = OnchainTokenPriceSchema.safeParse(raw);
        if (!parsed.success) {
          continue;
        }

        const pricesObj = parsed.data.data?.attributes?.token_prices ?? {};
        const normalized = new Map<string, number>();
        for (const [k, v] of Object.entries(pricesObj)) {
          if (v === null || v === undefined) continue;
          const num = typeof v === 'number' ? v : Number(v);
          if (!Number.isFinite(num) || num < 0) continue;
          const cleanKey = k.startsWith('solana:') ? k.slice('solana:'.length) : k;
          normalized.set(cleanKey.toLowerCase(), num);
        }

        for (const mint of batch) {
          const val = normalized.get(mint.toLowerCase());
          if (val !== undefined) {
            result.set(mint, {
              mintAddress: mint,
              unitPriceUsd: val,
              priceSource: 'CoinGecko Pro on-chain fallback',
              fetchedAt,
            });
          }
        }
      }
    }

    return result;
  }
}
