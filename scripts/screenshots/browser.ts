import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser } from 'playwright';
import { createServer } from 'vite';

export const root = fileURLToPath(new URL('../../', import.meta.url));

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

export async function withScreenshotBrowser<T>(run: (browser: Browser, url: string) => Promise<T>): Promise<T> {
  const server = await createServer({
    root,
    logLevel: 'error',
    server: { host: '127.0.0.1', port: 4179, strictPort: false, watch: null, hmr: false, open: false },
  });
  let browser: Browser | undefined;
  try {
    await server.listen();
    const url = server.resolvedUrls?.local[0];
    if (!url) throw new Error('Vite did not provide a local URL.');
    browser = await launchBrowser();
    return await run(browser, url);
  } finally {
    await Promise.all([browser?.close(), server.close()]);
  }
}
