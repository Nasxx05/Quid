import { expect, test } from '@playwright/test';

const SAMPLE_ADDRESS = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';

test.describe('Quid E2E', () => {
  test('main flow: validates address, streams progress, renders report, switches sell sizes, filters holdings, copies CA, inspects token, and compares scenarios', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await page.route('**/api/analyze', async (route) => {
      const req = route.request();
      const postData = req.postDataJSON() as { address?: string } | null;
      await route.continue({
        postData: JSON.stringify({
          address: postData?.address ?? SAMPLE_ADDRESS,
          mode: 'fixture',
          presetId: 'illustrative',
        }),
      });
    });

    await page.goto('/');

    // Footer shows read-only notice; no wallet connection UI
    await expect(page.getByText('Read-only · No wallet connection')).toBeVisible();
    await expect(page.getByRole('button', { name: /connect wallet/i })).toHaveCount(0);

    // Invalid address error + X clear button
    const input = page.getByLabel(/Solana wallet address/i);
    await input.fill('0x742d35Cc6634C0532925a3b844Bc454e4438f44e');
    await page.getByRole('button', { name: 'Analyze' }).click();
    await expect(page.locator('#wallet-address-error')).toContainText(/Ethereum/i);

    await page.getByRole('button', { name: /Clear wallet address/i }).click();
    await expect(input).toHaveValue('');
    await expect(page.locator('#wallet-address-error')).toHaveCount(0);

    // Valid address -> streaming progress -> report
    await input.fill(SAMPLE_ADDRESS);
    await page.getByRole('button', { name: 'Analyze' }).click();

    await expect(page.getByRole('heading', { name: /Analyzing/i })).toBeVisible();
    await expect(page.getByText('$5,240.30').first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('$4,742.18').first()).toBeVisible();
    await expect(page.getByText('−$498.12').first()).toBeVisible();

    // Address truncated on screen and never leaked in URL
    await expect(page.getByText('7xKXtg...osgAsU')).toBeVisible();
    expect(page.url()).not.toContain(SAMPLE_ADDRESS);

    // Evidence, dust, and out-of-scope disclosures visible
    await expect(page.getByText(/1 dust holding/i)).toBeVisible();
    await expect(page.getByText(/NFTs, LP positions, and staked/i).first()).toBeVisible();
    await expect(page.getByText(/no route does not always mean unsellable/i).first()).toBeVisible();

    // Sell size switching updates proceeds and gap
    await page.getByRole('radio', { name: /25%/i }).click();
    await expect(page.getByText('$1,268.70').first()).toBeVisible();
    await page.getByRole('radio', { name: /100%/i }).click();
    await expect(page.getByText('$4,742.18').first()).toBeVisible();

    // Holdings tab: search, copy contract address, inspect detail panel
    await page.getByRole('button', { name: 'Holdings', exact: true }).click();
    await expect(page.getByRole('heading', { name: /Holdings & exit quotes/i })).toBeVisible();
    await page.getByPlaceholder(/Search symbol/i).fill('MOSS');
    await expect(page.getByText('Moss Protocol').first()).toBeVisible();
    const copyCaBtn = page.getByRole('button', { name: /Copy MOSS contract address/i }).first();
    await expect(copyCaBtn).toBeVisible();
    await copyCaBtn.click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('button', { name: /Inspect MOSS route details/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByRole('dialog')).toContainText(/Exit impact by sell size/i);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Scenarios tab
    await page.getByRole('button', { name: 'Scenarios', exact: true }).click();
    await expect(page.getByRole('heading', { name: /Exit size scenarios/i })).toBeVisible();
    await expect(page.getByText('25% exit')).toBeVisible();
    await expect(page.getByText('100% exit')).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('partial failure & single-token retry recovers failed holding', async ({ page }) => {
    await page.route('**/api/analyze', async (route) => {
      const req = route.request();
      const postData = req.postDataJSON() as { address?: string } | null;
      await route.continue({
        postData: JSON.stringify({
          address: postData?.address ?? SAMPLE_ADDRESS,
          mode: 'fixture',
          presetId: 'partial-failure',
        }),
      });
    });

    await page.goto('/');
    await page.getByLabel(/Solana wallet address/i).fill(SAMPLE_ADDRESS);
    await page.getByRole('button', { name: 'Analyze' }).click();

    await expect(
      page.getByRole('alert').filter({ hasText: /1 quote failed \(JUP\)/i })
    ).toBeVisible({ timeout: 15_000 });

    await page.getByRole('button', { name: /Retry JUP/i }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: /1 quote failed \(JUP\)/i })
    ).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByText('$4,742.18').first()).toBeVisible();
  });

  test('360px mobile viewport renders cleanly without horizontal overflow', async ({ page }) => {
    await page.route('**/api/analyze', async (route) => {
      const req = route.request();
      const postData = req.postDataJSON() as { address?: string } | null;
      await route.continue({
        postData: JSON.stringify({
          address: postData?.address ?? SAMPLE_ADDRESS,
          mode: 'fixture',
          presetId: 'illustrative',
        }),
      });
    });

    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/');

    const landingOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(landingOverflow).toBe(false);

    await page.getByLabel(/Solana wallet address/i).fill(SAMPLE_ADDRESS);
    await page.getByRole('button', { name: 'Analyze' }).click();
    await expect(page.getByText('$4,742.18').first()).toBeVisible({ timeout: 15_000 });

    const reportOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(reportOverflow).toBe(false);

    await page.getByRole('button', { name: 'Holdings', exact: true }).click();
    await expect(page.getByRole('heading', { name: /Holdings & exit quotes/i })).toBeVisible();
    const holdingsOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(holdingsOverflow).toBe(false);
  });

  test('sequential wallet searches clear previous tokens, disable stale tabs before completion, and omit forced fixture mode', async ({
    page,
  }) => {
    const SECOND_ADDRESS = '9mNv4RkQ8pLx2WzT5bJ7cYdH3fK1sG6aQeU4rNo8Vx3P';
    const seenBodies: Array<{ address?: string; mode?: string; presetId?: string }> = [];

    await page.route('**/api/analyze', async (route) => {
      const postData = route.request().postDataJSON() as {
        address?: string;
        mode?: string;
        presetId?: string;
      };
      seenBodies.push(postData);

      if (postData.address === SECOND_ADDRESS) {
        const secondAnalysis = {
          id: 'live-second',
          mode: 'live',
          label: 'Live Solana Snapshot',
          address: SECOND_ADDRESS,
          timestampIso: '2026-12-07T22:00:00.000Z',
          timestamp: 'Dec 7, 2026 · 22:00 UTC',
          isIllustrative: false,
          isStale: false,
          holdings: [
            {
              id: 'ray-4k3dyj',
              symbol: 'RAY',
              name: 'Raydium',
              mintAddress: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R',
              tokenProgram: 'spl',
              rawAmount: '500000000',
              balance: 500,
              decimals: 6,
              unitPriceUsd: 5,
              referenceUsd: 2500,
              liquidity: 'Deep',
              fragmented: false,
              quoteStatus: 'Quoted',
              priceSource: 'CoinGecko Pro spot',
              quoteSource: 'Jupiter Swap v2',
              quoteTimestamp: '2026-12-07T22:00:00.000Z',
              quotesBySize: {
                100: {
                  sellSize: 100,
                  inputRawAmount: '500000000',
                  referenceUsd: 2500,
                  proceedsUsd: 2495,
                  gapUsd: 5,
                  gapPct: 0.2,
                  routeSummary: 'RAY → USDC via Raydium CLMM',
                  poolCount: 1,
                  priceImpactPct: 0.2,
                  fetchedAt: '2026-12-07T22:00:00.000Z',
                },
              },
            },
          ],
          dust: { count: 0, totalReferenceUsd: 0, symbols: [], holdings: [] },
          outOfScope: {
            nftsExcluded: 0,
            lpExcluded: 0,
            stakedExcluded: 0,
            note: 'NFTs, LP positions, and staked positions are out of scope.',
          },
          coverageNote: '1 of 1 holding quoted',
        };
        const sse =
          `data: ${JSON.stringify({ type: 'stage', stage: 'balances' })}\n\n` +
          `data: ${JSON.stringify({ type: 'complete', analysis: secondAnalysis })}\n\n`;
        await route.fulfill({
          status: 200,
          headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
          body: sse,
        });
        return;
      }

      await route.continue({
        postData: JSON.stringify({
          address: postData.address ?? SAMPLE_ADDRESS,
          mode: 'fixture',
          presetId: 'illustrative',
        }),
      });
    });

    await page.goto('/');
    // Before any scan, Report / Holdings / Scenarios tabs must be disabled (no fake pre-seeded report)
    await expect(page.getByRole('button', { name: 'Report', exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Holdings', exact: true })).toBeDisabled();

    // First search: SAMPLE_ADDRESS
    await page.getByLabel(/Solana wallet address/i).fill(SAMPLE_ADDRESS);
    await page.getByRole('button', { name: 'Analyze' }).click();
    await expect(page.getByText('7xKXtg...osgAsU')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('$4,742.18').first()).toBeVisible();

    // Client did not force mode: 'fixture'
    expect(seenBodies[0]?.mode).toBeUndefined();

    // Navigate back to Search (input is cleared automatically) and enter SECOND_ADDRESS
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.getByLabel(/Solana wallet address/i)).toHaveValue('');
    await page.getByLabel(/Solana wallet address/i).fill(SECOND_ADDRESS);
    await page.getByRole('button', { name: 'Analyze' }).click();

    // Report must show SECOND_ADDRESS and RAY ($2,495.00), NOT SAMPLE_ADDRESS tokens
    await expect(page.getByText('9mNv4R...o8Vx3P')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('$2,495.00').first()).toBeVisible();
    await expect(page.getByText('7xKXtg...osgAsU')).toHaveCount(0);

    await page.getByRole('button', { name: 'Holdings', exact: true }).click();
    await expect(page.getByText('Raydium').first()).toBeVisible();
    await expect(page.getByText('Moss Protocol')).toHaveCount(0);
  });
});
