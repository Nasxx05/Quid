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
});
