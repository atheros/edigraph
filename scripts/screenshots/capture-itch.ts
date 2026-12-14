/**
 * Generate 1920 × 1080 PNG screenshots for the Edigraph itch.io store page.
 * Run npm run screenshots:itch from the repository root.
 *
 * Use English, Arcade, dark mode, and the built-in Christmas tree project by default.
 * Capture these views:
 * - docs/itch.io/pixelgift.edigraph open in the editor.
 * - The project picker with Examples selected and the Christmas tree behind it.
 * - The 3MF export options for pixelgift.edigraph.
 * - The Appearance tab in Settings with the Christmas tree open.
 * - The Christmas tree in light and dark mode for Darkroom, Workshop, and Arcade.
 *   Join each theme's two screenshots with a diagonal through the center, tilted
 *   20° from vertical, with light on the left and dark on the right.
 *
 * Write all seven PNGs to dist-itch/screenshots.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Browser, Page } from 'playwright';
import { THEMES, type Theme } from '../../src/appearance.ts';
import { root, withScreenshotBrowser } from './browser.ts';

const output = join(root, 'dist-itch', 'screenshots');
const projectFile = join(root, 'docs', 'itch.io', 'pixelgift.edigraph');
const viewport = { width: 1920, height: 1080 };
const splitAngle = 20;
const themeLabels: Record<Theme, string> = { darkroom: 'Darkroom', workshop: 'Workshop', arcade: 'Arcade' };

async function waitForProject(page: Page, name: string) {
  await page.getByRole('textbox', { name: 'Project name', exact: true })
    .and(page.locator(`[value="${name}"]`)).waitFor();
  await page.getByText('Print-ready', { exact: true }).waitFor();
}

async function screenshot(page: Page) {
  await page.mouse.move(0, 0);
  await page.evaluate(async () => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    await document.fonts.ready;
    await Promise.all([...document.images].map(image => image.decode()));
    // Let both viewports render after the last project or appearance change.
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
  return page.screenshot({ animations: 'disabled', scale: 'css' });
}

async function joinModes(page: Page, light: Buffer, dark: Buffer) {
  const png = await page.evaluate(async ({ light, dark, width, height, angle }) => {
    const images = await Promise.all([light, dark].map(async source => {
      const image = new Image();
      image.src = `data:image/png;base64,${source}`;
      await image.decode();
      return image;
    }));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Cannot compose the theme screenshot.');

    const offset = Math.tan(angle * Math.PI / 180) * height / 2;
    context.drawImage(images[0], 0, 0);
    context.beginPath();
    context.moveTo(width / 2 - offset, 0);
    context.lineTo(width, 0);
    context.lineTo(width, height);
    context.lineTo(width / 2 + offset, height);
    context.closePath();
    context.clip();
    context.drawImage(images[1], 0, 0);
    return canvas.toDataURL('image/png').split(',')[1];
  }, { light: light.toString('base64'), dark: dark.toString('base64'), ...viewport, angle: splitAngle });
  return Buffer.from(png, 'base64');
}

async function captureStoreScreenshots(browser: Browser, url: string) {
  const page = await browser.newPage({ viewport, locale: 'en-US' });
  const composition = await browser.newPage();
  const pageErrors: Error[] = [];
  page.on('pageerror', error => pageErrors.push(error));
  const picker = page.getByRole('dialog', { name: 'New model', exact: true });
  const settings = page.getByRole('dialog', { name: 'Settings', exact: true });
  const appearance = settings.getByRole('tabpanel', { name: 'Appearance', exact: true });
  const openSettings = page.getByRole('button', { name: 'Settings', exact: true });
  const closeSettings = settings.getByRole('button', { name: 'Close settings', exact: true });
  const images = new Map<string, Buffer>();

  async function setAppearance(theme: Theme, mode: 'Light' | 'Dark') {
    await openSettings.click();
    await appearance.getByRole('button', { name: themeLabels[theme], exact: true }).click();
    await appearance.getByRole('button', { name: mode, exact: true }).click();
    await closeSettings.click();
    await page.locator(`html[data-theme="${theme}"][data-mode="${mode.toLowerCase()}"]`).waitFor();
  }

  async function captureTree(theme: Theme, mode: 'Light' | 'Dark') {
    await setAppearance(theme, mode);
    await page.getByRole('button', { name: 'Fit', exact: true }).click();
    await page.getByRole('button', { name: 'Reset print camera', exact: true }).click();
    return screenshot(page);
  }

  await page.goto(url);
  const welcome = page.getByRole('dialog', { name: 'Welcome to Edigraph', exact: true });
  await welcome.getByLabel('Language', { exact: true }).selectOption('en');
  await welcome.getByRole('button', { name: 'Arcade', exact: true }).click();
  await welcome.getByRole('button', { name: 'Dark', exact: true }).click();
  await welcome.getByRole('button', { name: 'Continue', exact: true }).click();
  await picker.getByRole('button', { name: 'Christmas tree', exact: true }).click();
  await waitForProject(page, 'Christmas tree');
  await page.locator('html[data-theme="arcade"][data-mode="dark"][lang="en"]').waitFor();

  await page.getByRole('button', { name: 'New project', exact: true }).click();
  await picker.getByRole('tab', { name: 'Examples', exact: true }).click();
  await picker.getByRole('tabpanel', { name: 'Examples', exact: true }).waitFor();
  images.set('02-example-projects.png', await screenshot(page));
  await picker.getByRole('button', { name: 'Close model picker', exact: true }).click();

  await openSettings.click();
  await appearance.waitFor();
  images.set('04-appearance.png', await screenshot(page));
  await closeSettings.click();

  for (const [index, theme] of THEMES.entries()) {
    console.log(`Capturing Christmas tree in ${themeLabels[theme]}`);
    const light = await captureTree(theme, 'Light');
    const dark = await captureTree(theme, 'Dark');
    images.set(`0${index + 5}-christmas-tree-${theme}.png`, await joinModes(composition, light, dark));
  }

  await setAppearance('arcade', 'Dark');
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Open project (Ctrl+O)', exact: true }).click(),
  ]);
  await chooser.setFiles(projectFile);
  await waitForProject(page, 'pixelgift');
  images.set('01-pixelgift.png', await screenshot(page));

  await page.getByRole('button', { name: /^Export\b/ }).click();
  await page.getByRole('menuitem', { name: /^3MF\b/ }).click();
  await page.getByRole('dialog', { name: 'Export 3MF', exact: true }).waitFor();
  images.set('03-pixelgift-3mf-export.png', await screenshot(page));

  if (pageErrors.length) throw new AggregateError(pageErrors, 'The editor raised errors during capture.');
  return images;
}

const images = await withScreenshotBrowser(captureStoreScreenshots);
await mkdir(output, { recursive: true });
await Promise.all([...images].map(([name, png]) => writeFile(join(output, name), png)));
console.log(`Wrote ${images.size} screenshots to ${output}`);
