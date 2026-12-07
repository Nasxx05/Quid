import { z } from 'zod';
import { USDC_MINT } from '@/core/address';
import {
  ProviderError,
  type QuoteFetchResult,
  type QuoteRequest,
  type QuoteSource,
} from '../interfaces';

const JUPITER_ORDER_ENDPOINT = 'https://api.jup.ag/swap/v2/order';

const JupiterRouteStepSchema = z.object({
  swapInfo: z
    .object({
      ammKey: z.string().optional(),
      label: z.string().optional(),
    })
    .optional(),
  percent: z.number().optional(),
});

const JupiterOrderResponseSchema = z.object({
  inputMint: z.string().optional(),
  outputMint: z.string().optional(),
  inAmount: z.string().optional(),
  outAmount: z.string().regex(/^\d+$/).optional(),
  priceImpactPct: z.union([z.string(), z.number()]).optional(),
  priceImpact: z.union([z.string(), z.number()]).optional(),
  routePlan: z.array(JupiterRouteStepSchema).optional(),
  errorCode: z.union([z.string(), z.number()]).optional(),
  errorMessage: z.string().optional(),
  error: z.string().optional(),
});

export interface JupiterQuoteSourceOptions {
  apiKey: string;
  orderUrl?: string;
  fetchFn?: typeof fetch;
}

export class JupiterQuoteSource implements QuoteSource {
  readonly name = 'Jupiter Swap v2';
  private readonly apiKey: string;
  private readonly orderUrl: string;
  private readonly fetchFn: typeof fetch;

  constructor(options: JupiterQuoteSourceOptions) {
    const key = options.apiKey.trim();
    if (!key) {
      throw new ProviderError('auth_error', 'Jupiter Swap v2', 'JUPITER_API_KEY is missing', false);
    }
    this.apiKey = key;
    this.orderUrl = options.orderUrl ?? JUPITER_ORDER_ENDPOINT;
    this.fetchFn = options.fetchFn ?? fetch;
  }

  async getQuote(request: QuoteRequest, signal?: AbortSignal): Promise<QuoteFetchResult> {
    // Call /swap/v2/order WITHOUT taker parameter (read-only quote only; never call execute/build).
    const url = new URL(this.orderUrl);
    url.searchParams.set('inputMint', request.inputMint);
    url.searchParams.set('outputMint', USDC_MINT);
    url.searchParams.set('amount', request.rawAmount);

    const response = await this.fetchFn(url.toString(), {
      method: 'GET',
      headers: {
        'x-api-key': this.apiKey,
        Accept: 'application/json',
      },
      signal,
    });

    if (response.status === 429) {
      const retryHeader = response.headers.get('retry-after');
      const parsedSec = retryHeader ? Number(retryHeader) : NaN;
      const retryAfterMs =
        Number.isFinite(parsedSec) && parsedSec > 0
          ? Math.min(11_000, parsedSec * 1000)
          : 2_500;
      throw new ProviderError(
        'rate_limited',
        this.name,
        'Jupiter API rate limit exceeded (429)',
        true,
        retryAfterMs
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new ProviderError('auth_error', this.name, `Jupiter API key rejected (${response.status})`, false);
    }

    const rawText = await response.text();
    let parsedJson: unknown = null;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      parsedJson = null;
    }

    if (!response.ok) {
      const lowerBody = rawText.toLowerCase();
      if (
        (response.status === 400 || response.status === 404) &&
        (lowerBody.includes('no route') ||
          lowerBody.includes('no_routes_found') ||
          lowerBody.includes('could_not_find_any_route') ||
          lowerBody.includes('route not found') ||
          lowerBody.includes('failed to get quotes') ||
          lowerBody.includes('not tradable'))
      ) {
        throw new ProviderError('no_route', this.name, 'No DEX route found to USDC', false);
      }

      throw new ProviderError(
        'upstream_error',
        this.name,
        `Jupiter HTTP ${response.status}`,
        response.status >= 500
      );
    }

    const parsed = JupiterOrderResponseSchema.safeParse(parsedJson);
    if (!parsed.success) {
      throw new ProviderError(
        'invalid_response',
        this.name,
        'Unexpected response schema from Jupiter /swap/v2/order',
        false
      );
    }

    const data = parsed.data;
    if (!data.outAmount || (data.routePlan && data.routePlan.length === 0)) {
      const errMsg = `${data.errorMessage ?? ''} ${data.error ?? ''}`.toLowerCase();
      if (errMsg.includes('route') || !data.outAmount) {
        throw new ProviderError('no_route', this.name, 'Jupiter returned zero swap routes to USDC', false);
      }
    }

    const routeSteps = data.routePlan ?? [];
    const distinctPools = new Set<string>();
    const labels: string[] = [];

    for (const step of routeSteps) {
      const poolKey = step.swapInfo?.ammKey ?? step.swapInfo?.label;
      if (poolKey) distinctPools.add(poolKey);
      const label = step.swapInfo?.label?.trim();
      if (label && !labels.includes(label)) labels.push(label);
    }

    const poolCount = distinctPools.size > 0 ? distinctPools.size : routeSteps.length;
    const routeSummary =
      labels.length > 0
        ? `Routed to USDC via ${labels.join(' + ')} (${poolCount} ${poolCount === 1 ? 'pool' : 'pools'})`
        : 'Routed to USDC via Jupiter Swap v2';

    const impactRaw = Number(data.priceImpactPct ?? data.priceImpact ?? 0);
    const priceImpactPct = Number.isFinite(impactRaw) ? impactRaw : 0;

    return {
      inputMint: request.inputMint,
      sellSize: request.sellSize,
      inputRawAmount: request.rawAmount,
      outUsdcRawAmount: data.outAmount!,
      routeSummary,
      poolCount,
      priceImpactPct,
      quoteSource: this.name,
      fetchedAt: new Date().toISOString(),
    };
  }
}
