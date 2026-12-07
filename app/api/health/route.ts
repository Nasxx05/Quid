import { NextResponse } from 'next/server';
import { getLiveProviderCapabilities } from '../_lib/runtime';

export async function GET() {
  const caps = getLiveProviderCapabilities();
  const liveReady = caps.liveConfigured && caps.liveProvidersImplemented;

  return NextResponse.json(
    {
      status: 'ok',
      liveConfigured: caps.liveConfigured,
      liveProvidersImplemented: caps.liveProvidersImplemented,
      defaultMode: liveReady ? 'live' : 'fixture',
      missingEnvVars: caps.missingEnvVars,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
