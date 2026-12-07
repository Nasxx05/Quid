import type { OutOfScopeSummary, SellSize } from '../core/types';
import type { RawBalanceInput } from '../core/valuation';

export type ProviderErrorCode =
  | 'timeout'
  | 'rate_limited'
  | 'no_route'
  | 'upstream_error'
  | 'auth_error'
  | 'invalid_response';

export class ProviderError extends Error {
  readonly code: ProviderErrorCode;
  readonly provider: string;
  readonly retryable: boolean;
  readonly retryAfterMs?: number;

  constructor(
    code: ProviderErrorCode,
    provider: string,
    message: string,
    retryable = code === 'timeout' || code === 'rate_limited' || code === 'upstream_error',
    retryAfterMs?: number
  ) {
    super(message);
    this.name = 'ProviderError';
    this.code = code;
    this.provider = provider;
    this.retryable = retryable;
    this.retryAfterMs = retryAfterMs;
  }
}

export interface BalanceFetchResult {
  balances: RawBalanceInput[];
  outOfScope: OutOfScopeSummary;
  sourceName: string;
  fetchedAt: string;
}

export interface TokenPricePoint {
  mintAddress: string;
  unitPriceUsd: number;
  priceSource: string;
  fetchedAt: string;
}

export interface QuoteRequest {
  inputMint: string;
  rawAmount: string;
  decimals: number;
  sellSize: SellSize;
}

export interface QuoteFetchResult {
  inputMint: string;
  sellSize: SellSize;
  inputRawAmount: string;
  outUsdcRawAmount: string;
  routeSummary: string;
  poolCount: number;
  priceImpactPct: number;
  quoteSource: string;
  poolDepthUsd?: number;
  fetchedAt: string;
}

export interface BalanceSource {
  readonly name: string;
  getBalances(ownerAddress: string, signal?: AbortSignal): Promise<BalanceFetchResult>;
}

export interface PriceSource {
  readonly name: string;
  getPrices(
    mintAddresses: string[],
    signal?: AbortSignal
  ): Promise<Map<string, TokenPricePoint>>;
}

export interface QuoteSource {
  readonly name: string;
  getQuote(request: QuoteRequest, signal?: AbortSignal): Promise<QuoteFetchResult>;
}
