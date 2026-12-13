import { existsSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium, type Browser, type Locator, type Page } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';
import { THEMES, type Theme } from '../../src/appearance.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const output = join(root, 'docs', 'screenshots');
const editorViewport = { width: 1520, height: 920 };
const promoViewport = { width: 1728, height: 944 };
const promoName = 'edigraph-promo.png';

type Capture = {
  label: string;
  mode: 'Dark' | 'Light';
  camera: 'Flat' | 'Isometric' | '3D';
  orbit?: { x: number; y: number };
  zoom?: number;
};

const captures: Record<Theme, Capture> = {
  darkroom: { label: 'Darkroom', mode: 'Dark', camera: '3D', orbit: { x: 43, y: 26 }, zoom: -27 },
  workshop: { label: 'Workshop', mode: 'Light', camera: 'Flat', zoom: -10 },
  arcade: { label: 'Arcade', mode: 'Dark', camera: 'Isometric' },
};

async function launchBrowser() {
  const options = {
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    ignoreDefaultArgs: ['--hide-scrollbars'],
  };
  if (existsSync(chromium.executablePath())) return chromium.launch({ ...options, channel: 'chromium' });

  for (const channel of ['chrome', 'msedge']) {
    try {
      return await chromium.launch({ ...options, channel });
    } catch (error) {
      if (!(error instanceof Error) || !error.message.includes('is not found at')) throw error;
    }
  }
  throw new Error('Install Chromium with "npx playwright install chromium", or install Chrome or Edge.');
}

async function orbit(page: Page, canvas: Locator, delta: { x: number; y: number }) {
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('Cannot rotate a hidden viewport.');
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + delta.x, y + delta.y);
  await page.mouse.up();
}

async function captureThemes(browser: Browser, url: string, staging: string) {
  const page = await browser.newPage({ viewport: editorViewport, locale: 'en-US' });
  const pageErrors: Error[] = [];
  page.on('pageerror', error => pageErrors.push(error));
  const workspace = page.getByLabel('Voxel workspace', { exact: true });
  const printPreview = page.getByLabel('Rotatable print model', { exact: true });
  const settings = page.getByRole('button', { name: 'Settings', exact: true });
  const camera = page.getByRole('group', { name: 'Workspace camera', exact: true });
  const ready = page.locator('.preview-state.ready').filter({ hasText: 'Print-ready' });
  const saved = page.locator('.save-state.saved');

  try {
    await page.goto(url);
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('dialog', { name: 'New model', exact: true })
      .getByRole('button', { name: 'Alpine sunset', exact: true }).click();
    await page.waitForFunction(() => document.querySelector<HTMLInputElement>('.project-name')?.value === 'Alpine sunset');
    await ready.waitFor();

    for (const theme of THEMES) {
      const capture = captures[theme];
      console.log(`Capturing ${capture.label}`);
      await settings.click();
      const dialog = page.getByRole('dialog', { name: 'Settings', exact: true });
      const appearance = dialog.getByRole('tabpanel', { name: 'Appearance', exact: true });
      await appearance.getByRole('button', { name: capture.label, exact: true }).click();
      await appearance.getByRole('button', { name: capture.mode, exact: true }).click();
      await dialog.getByRole('button', { name: 'Close settings', exact: true }).click();
      await page.locator(`html[data-theme="${theme}"][data-mode="${capture.mode.toLowerCase()}"]`).waitFor();

      // The compact themes show an abbreviated camera label.
      await camera.locator('button').filter({ hasText: capture.camera }).click();
      await page.getByRole('button', { name: 'Fit', exact: true }).click();
      if (capture.orbit) {
        await page.keyboard.down('Alt');
        await orbit(page, workspace, capture.orbit);
        await page.keyboard.up('Alt');
      }
      if (capture.zoom) {
        await workspace.hover();
        await page.mouse.wheel(0, capture.zoom);
      }
      await page.getByRole('button', { name: 'Reset print camera', exact: true }).click();
      await orbit(page, printPreview, { x: 44, y: 13 });
      await page.mouse.wheel(0, -18);
      await page.mouse.move(3, 3);
      await ready.waitFor();
      await saved.waitFor({ state: 'attached' });
      await page.evaluate(async () => {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        await document.fonts.ready;
        // Let the canvas render the final camera position before capturing the page.
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      });
      await page.screenshot({ path: join(staging, `${theme}.png`), animations: 'disabled' });
    }
    if (pageErrors.length) throw new AggregateError(pageErrors, 'The editor raised errors during capture.');
  } finally {
    await page.close();
  }
}

async function composePromo(browser: Browser, staging: string) {
  const template = join(staging, 'promo.html');
  const font = import.meta.resolve('@fontsource-variable/inter/files/inter-latin-wght-normal.woff2');
  await Promise.all([
    copyFile(new URL('./promo.html', import.meta.url), template),
    copyFile(new URL('../../public/edigraph.svg', import.meta.url), join(staging, 'edigraph.svg')),
    copyFile(new URL(font), join(staging, 'inter.woff2')),
  ]);
  const page = await browser.newPage({ viewport: promoViewport });
  try {
    await page.goto(pathToFileURL(template).href);
    await page.evaluate(async () => {
      await Promise.all([...document.images].map(image => image.decode()));
      await document.fonts.ready;
    });
    await page.screenshot({ path: join(staging, promoName) });
  } finally {
    await page.close();
  }
}

const staging = await mkdtemp(join(tmpdir(), 'edigraph-screenshots-'));
let server: ViteDevServer | undefined;
let browser: Browser | undefined;
try {
  server = await createServer({
    root,
    logLevel: 'error',
    server: { host: '127.0.0.1', port: 4179, strictPort: false, watch: null, hmr: false, open: false },
  });
  await server.listen();
  const url = server.resolvedUrls?.local[0];
  if (!url) throw new Error('Vite did not provide a local URL.');
  browser = await launchBrowser();
  await captureThemes(browser, url, staging);
  await composePromo(browser, staging);

  await mkdir(output, { recursive: true });
  const images = [...THEMES.map(theme => `${theme}.png`), promoName];
  await Promise.all(images.map(image => copyFile(join(staging, image), join(output, image))));
  console.log('Updated the screenshots and README banner in docs/screenshots.');
} finally {
  await Promise.all([browser?.close(), server?.close(), rm(staging, { recursive: true, force: true })]);
}
