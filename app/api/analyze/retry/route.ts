import { NextRequest, NextResponse } from 'next/server';
import { redactAddressesForLog, validateSolanaAddress } from '@/core/address';
import { RetryTokenRequestSchema } from '@/core/types';
import { retrySingleHolding } from '@/providers';
import { parseApiPostBody, resolveModeAndProviders } from '../../_lib/request';
import { getSharedQueue, readValuationConfigFromEnv } from '../../_lib/runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const bodyResult = await parseApiPostBody(request, RetryTokenRequestSchema, {
    rateLimitMessage: 'Rate limit exceeded. Please wait before retrying.',
    invalidRequestMessage: 'Invalid retry request.',
  });
  if ('errorResponse' in bodyResult) return bodyResult.errorResponse;

  const { data } = bodyResult;
  const addrErr = validateSolanaAddress(data.address);
  if (addrErr) {
    return NextResponse.json({ error: addrErr }, { status: 400 });
  }

  const mintErr = validateSolanaAddress(data.mintAddress);
  if (mintErr) {
    return NextResponse.json({ error: 'Invalid token mint address.' }, { status: 400 });
  }

  // On retry in fixture mode, allow recovery using healthy fixture quote source unless whole-failed
  const effectivePreset =
    data.presetId === 'partial-failure' ? 'illustrative' : data.presetId;
  const providerResult = resolveModeAndProviders(data.mode, effectivePreset);
  if ('errorResponse' in providerResult) return providerResult.errorResponse;

  try {
    const holding = await retrySingleHolding({
      mintAddress: data.mintAddress,
      rawAmount: data.rawAmount,
      decimals: data.decimals,
      symbol: data.symbol,
      name: data.name,
      unitPriceUsd: data.unitPriceUsd,
      quoteSource: providerResult.sources.quoteSource,
      queue: getSharedQueue(),
      mode: providerResult.mode,
      presetId: data.presetId,
      config: readValuationConfigFromEnv(),
      signal: request.signal,
    });

    return NextResponse.json(
      { holding },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    const safeMessage = redactAddressesForLog(
      err instanceof Error ? err.message : 'Unable to retry token quote.'
    );
    return NextResponse.json({ error: safeMessage }, { status: 500 });
  }
}
