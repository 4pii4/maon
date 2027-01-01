const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { chromium, expect } = require('@playwright/test');

test('English app, audio, saved voices, sampler, and export work end to end', async t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'yura-test-'));
  const stateFile = path.join(temp, 'state.json');
  fs.copyFileSync(path.join(__dirname, '..', 'data', 'state.json'), stateFile);
  const server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js'), '--port', '3101'], {
    env: { ...process.env, YURA_STATE_FILE: stateFile },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve);
    server.once('error', reject);
  });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => {
    await browser.close();
    server.kill();
    fs.rmSync(temp, { recursive: true, force: true });
  });

  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'ja-JP' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://localhost:3101', { waitUntil: 'networkidle' });
  await expect(page).toHaveTitle('Yura Voice Simulator');
  await expect(page.getByRole('combobox', { name: 'Language' })).toHaveValue('en');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await expect(page.getByText('Irodori-TTS v5 Small · Recorded audio')).toBeVisible();

  await page.getByRole('button', { name: 'Lusha', exact: true }).click();
  await page.getByRole('button', { name: 'Whisper', exact: true }).first().click();
  await page.getByRole('button', { name: 'Voice Tuning' }).click();
  await expect(page.getByText('Pitch', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Voice Tuning' }).click();
  await page.getByRole('button', { name: 'Save This Voice' }).click();
  await expect(page.getByText('Voice saved', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Saved Voices', exact: true }).click();
  await expect(page.getByText('Lusha Whisper 6.3', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Delete Lusha Whisper 6.3', exact: true }).click();
  await expect(page.getByText('Lusha Whisper 6.3', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Close saved voices' }).click();

  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => window.__yuraEngine.playing), true);
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save Last 10s' }).click();
  const download = await downloadPromise;
  assert.match(download.suggestedFilename(), /^yura-.*\.wav$/);

  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('button', { name: /^Pad Q / }).click();
  await expect(page.getByRole('button', { name: 'Empty pad Q', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('button', { name: 'Empty pad Q', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Pad Q Whisper/ })).toBeVisible({ timeout: 5000 });
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.getByRole('button', { name: /^Pad Q Whisper/ })).toBeVisible();
  assert.deepEqual(errors, []);

  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
});
