import { SOL_MINT } from '../../core/address';
import type { DatasetPresetId } from '../../core/types';
import type { RawBalanceInput } from '../../core/valuation';
import {
  ProviderError,
  type BalanceFetchResult,
  type BalanceSource,
  type PriceSource,
  type QuoteFetchResult,
  type QuoteRequest,
  type QuoteSource,
  type TokenPricePoint,
} from '../interfaces';
import {
  BASE_HOLDINGS,
  DUST_BONK_HOLDING,
  FIXTURE_MINTS,
  PRESET_ADDRESSES,
  UNPRICED_AIRDROP_HOLDING,
} from './data';

export interface FixtureOptions {
  presetId?: DatasetPresetId;
  /** Optional simulated timeout mints for deterministic testing. */
  failMints?: string[];
  nowIso?: string;
}

export class FixtureBalanceSource implements BalanceSource {
  readonly name = 'Fixture Helius Balances';
  private readonly options: FixtureOptions;

  constructor(options: FixtureOptions = {}) {
    this.options = options;
  }

  async getBalances(ownerAddress: string, _signal?: AbortSignal): Promise<BalanceFetchResult> {
    const preset = this.resolvePreset(ownerAddress);
    const fetchedAt = this.options.nowIso ?? new Date().toISOString();

    if (preset === 'whole-failed') {
      throw new ProviderError(
        'timeout',
        this.name,
        'Fixture RPC balance lookup timed out after 5,000 ms',
        true
      );
    }

    if (preset === 'empty-wallet') {
      return {
        balances: [],
        outOfScope: {
          nftsExcluded: 0,
          lpExcluded: 0,
          stakedExcluded: 0,
          note: 'NFTs, LP positions, and staked positions are out of scope.',
        },
        sourceName: this.name,
        fetchedAt,
      };
    }

    // Split SOL into native + wrapped SOL to exercise mergeSolAndDuplicateMints in the pipeline
    const balances: RawBalanceInput[] = [
      {
        mintAddress: SOL_MINT,
        symbol: 'SOL',
        name: 'Solana',
        rawAmount: '12000000000',
        decimals: 9,
        tokenProgram: 'native',
      },
      {
        mintAddress: SOL_MINT,
        symbol: 'wSOL',
        name: 'Wrapped SOL',
        rawAmount: '3000000000',
        decimals: 9,
        tokenProgram: 'spl',
      },
    ];

    for (const h of BASE_HOLDINGS) {
      if (h.mintAddress === SOL_MINT) continue;
      balances.push({
        mintAddress: h.mintAddress,
        symbol: h.symbol,
        name: h.name,
        rawAmount: h.rawAmount,
        decimals: h.decimals,
        tokenProgram: h.tokenProgram ?? 'spl',
      });
    }

    balances.push({
      mintAddress: DUST_BONK_HOLDING.mintAddress,
      symbol: DUST_BONK_HOLDING.symbol,
      name: DUST_BONK_HOLDING.name,
      rawAmount: DUST_BONK_HOLDING.rawAmount,
      decimals: DUST_BONK_HOLDING.decimals,
      tokenProgram: 'spl',
    });

    if (preset === 'unpriced-token') {
      balances.push({
        mintAddress: UNPRICED_AIRDROP_HOLDING.mintAddress,
        symbol: UNPRICED_AIRDROP_HOLDING.symbol,
        name: UNPRICED_AIRDROP_HOLDING.name,
        rawAmount: UNPRICED_AIRDROP_HOLDING.rawAmount,
        decimals: UNPRICED_AIRDROP_HOLDING.decimals,
        tokenProgram: 'spl',
      });
    }

    return {
      balances,
      outOfScope: {
        nftsExcluded: 2,
        lpExcluded: 1,
        stakedExcluded: 1,
        note: 'NFTs, LP positions, and staked SOL/tokens are out of scope and excluded from valuation.',
      },
      sourceName: this.name,
      fetchedAt,
    };
  }

  private resolvePreset(ownerAddress: string): DatasetPresetId {
    if (this.options.presetId) return this.options.presetId;
    for (const [id, addr] of Object.entries(PRESET_ADDRESSES) as Array<[DatasetPresetId, string]>) {
      if (addr === ownerAddress) return id;
    }
    return 'illustrative';
  }
}

export class FixturePriceSource implements PriceSource {
  readonly name = 'Fixture CoinGecko Pro';
  private readonly options: FixtureOptions;
  private readonly holdingsByMint = new Map(
    [...BASE_HOLDINGS, DUST_BONK_HOLDING].map((h) => [h.mintAddress, h] as const)
  );

  constructor(options: FixtureOptions = {}) {
    this.options = options;
  }

  async getPrices(mintAddresses: string[], _signal?: AbortSignal): Promise<Map<string, TokenPricePoint>> {
    const fetchedAt = this.options.nowIso ?? new Date().toISOString();
    const map = new Map<string, TokenPricePoint>();

    for (const mint of mintAddresses) {
      const match = this.holdingsByMint.get(mint);
      if (match && match.unitPriceUsd !== null) {
        map.set(mint, {
          mintAddress: mint,
          unitPriceUsd: match.unitPriceUsd,
          priceSource: match.priceSource,
          fetchedAt,
        });
      }
    }
    return map;
  }
}

export class FixtureQuoteSource implements QuoteSource {
  readonly name = 'Fixture Jupiter Swap v2';
  private readonly options: FixtureOptions;
  private readonly failMints: Set<string>;
  private readonly holdingsByMint = new Map(
    BASE_HOLDINGS.map((h) => [h.mintAddress, h] as const)
  );

  constructor(options: FixtureOptions = {}) {
    this.options = options;
    this.failMints = new Set(options.failMints ?? []);
    if (options.presetId === 'partial-failure') {
      this.failMints.add(FIXTURE_MINTS.JUP);
    }
  }

  async getQuote(request: QuoteRequest, _signal?: AbortSignal): Promise<QuoteFetchResult> {
    const fetchedAt = this.options.nowIso ?? new Date().toISOString();

    if (this.failMints.has(request.inputMint)) {
      throw new ProviderError(
        'timeout',
        this.name,
        'Fixture quote request timed out after 5,000 ms',
        true
      );
    }

    if (request.inputMint === FIXTURE_MINTS.NOVA) {
      throw new ProviderError(
        'no_route',
        this.name,
        'Jupiter returned 0 routes to USDC for NOVA',
        false
      );
    }

    const match = this.holdingsByMint.get(request.inputMint);
    const sizeQuote = match?.quotesBySize?.[request.sellSize];
    if (!match || !sizeQuote) {
      throw new ProviderError(
        'no_route',
        this.name,
        `No fixture quote available for ${request.inputMint}`,
        false
      );
    }

    const outUsdcRaw = BigInt(Math.round(sizeQuote.proceedsUsd * 1_000_000)).toString();
    return {
      inputMint: request.inputMint,
      sellSize: request.sellSize,
      inputRawAmount: request.rawAmount,
      outUsdcRawAmount: outUsdcRaw,
      routeSummary: sizeQuote.routeSummary,
      poolCount: sizeQuote.poolCount,
      priceImpactPct: sizeQuote.priceImpactPct,
      quoteSource: this.name,
      poolDepthUsd: match.poolDepthUsd,
      fetchedAt,
    };
  }
}
