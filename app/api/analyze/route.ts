import { NextRequest, NextResponse } from 'next/server';
import { redactAddressesForLog, validateSolanaAddress } from '@/core/address';
import { AnalyzeRequestSchema } from '@/core/types';
import {
  buildWholeFailedAnalysis,
  runWalletAnalysis,
  type AnalysisProgressEvent,
} from '@/providers';
import { parseApiPostBody, resolveModeAndProviders } from '../_lib/request';
import {
  getSharedQueue,
  readNumberEnv,
  readValuationConfigFromEnv,
} from '../_lib/runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const bodyResult = await parseApiPostBody(request, AnalyzeRequestSchema, {
    rateLimitMessage: 'Rate limit exceeded. Please wait before running another analysis.',
    invalidRequestMessage: 'Invalid analysis request.',
  });
  if ('errorResponse' in bodyResult) return bodyResult.errorResponse;

  const address = bodyResult.data.address.trim();
  const addressError = validateSolanaAddress(address);
  if (addressError) {
    return NextResponse.json({ error: addressError }, { status: 400 });
  }

  const providerResult = resolveModeAndProviders(bodyResult.data.mode, bodyResult.data.presetId);
  if ('errorResponse' in providerResult) return providerResult.errorResponse;

  const { mode: requestedMode, sources } = providerResult;
  const config = readValuationConfigFromEnv();
  const queue = getSharedQueue();
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: AnalysisProgressEvent) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          // Stream already closed by client
        }
      };

      const unpricedRouteCheckLimit =
        requestedMode === 'live'
          ? readNumberEnv(process.env.QUID_UNPRICED_ROUTE_CHECK_LIMIT, 20, true)
          : 0;

      try {
        await runWalletAnalysis({
          address,
          mode: requestedMode,
          presetId:
            requestedMode === 'fixture' ? bodyResult.data.presetId ?? 'illustrative' : undefined,
          balanceSource: sources.balanceSource,
          priceSource: sources.priceSource,
          quoteSource: sources.quoteSource,
          queue,
          config,
          unpricedRouteCheckLimit,
          signal: request.signal,
          onEvent: emit,
        });
      } catch (err) {
        const message = redactAddressesForLog(
          err instanceof Error ? err.message : 'Analysis pipeline failed unexpectedly.'
        );
        emit({
          type: 'error',
          message,
          analysis: buildWholeFailedAnalysis({
            id: `${requestedMode}-error`,
            mode: requestedMode,
            presetId: bodyResult.data.presetId,
            label: 'Analysis Failed',
            address,
            timestamp: 'Failed',
            failureReason: message,
          }),
        });
      } finally {
        try {
          controller.close();
        } catch {
          // Ignore double-close
        }
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, no-transform',
      Connection: 'keep-alive',
    },
  });
}
