import { NextRequest, NextResponse } from 'next/server';
import type { z } from 'zod';
import { redactAddressesForLog } from '@/core/address';
import type { DataMode, DatasetPresetId } from '@/core/types';
import { analyzeRateLimiter, getClientIdentifier } from './rateLimit';
import { getLiveProviderCapabilities, resolveProvidersForMode } from './runtime';

/**
 * Enforce rate limiting, parse JSON, and validate request payload with Zod.
 */
export async function parseApiPostBody<T extends z.ZodTypeAny>(
  request: NextRequest,
  schema: T,
  options: { rateLimitMessage: string; invalidRequestMessage: string }
): Promise<{ data: z.infer<T> } | { errorResponse: NextResponse }> {
  const clientId = getClientIdentifier(request.headers);
  const limit = analyzeRateLimiter.check(clientId);

  if (!limit.allowed) {
    return {
      errorResponse: NextResponse.json(
        { error: options.rateLimitMessage },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } }
      ),
    };
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return {
      errorResponse: NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 }),
    };
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return {
      errorResponse: NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? options.invalidRequestMessage },
        { status: 400 }
      ),
    };
  }

  return { data: parsed.data };
}

/**
 * Resolve effective DataMode and instantiate live or fixture providers, returning a 503 JSON response if live keys are missing.
 */
export function resolveModeAndProviders(
  requestedMode: DataMode | undefined,
  presetId?: DatasetPresetId
):
  | {
      mode: DataMode;
      sources: ReturnType<typeof resolveProvidersForMode>;
    }
  | { errorResponse: NextResponse } {
  const caps = getLiveProviderCapabilities();
  const mode: DataMode =
    requestedMode ?? (caps.liveConfigured && caps.liveProvidersImplemented ? 'live' : 'fixture');

  try {
    return {
      mode,
      sources: resolveProvidersForMode(mode, presetId),
    };
  } catch (err) {
    return {
      errorResponse: NextResponse.json(
        { error: redactAddressesForLog(err instanceof Error ? err.message : 'Live mode unavailable') },
        { status: 503 }
      ),
    };
  }
}
