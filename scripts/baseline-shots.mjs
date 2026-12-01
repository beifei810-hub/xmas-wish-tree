import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, devices } from 'playwright';

const [url, output] = process.argv.slice(2);
if (!url || !output) {
  console.error('Usage: node scripts/baseline-shots.mjs <local-preview-url> <output-dir>');
  process.exit(1);
}
const preview = new URL(url);
if (preview.protocol !== 'http:' || preview.hostname !== '127.0.0.1') {
  throw new Error('Use a local preview at http://127.0.0.1.');
}
await mkdir(output, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

try {
  const { defaultBrowserType, ...phone } = devices['Pixel 7'];
  const context = await browser.newContext({
    ...phone,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    locale: 'zh-CN',
    serviceWorkers: 'block',
  });
  await context.route('**/*', (route) => new URL(route.request().url()).origin === preview.origin
    ? route.continue() : route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  // wish.ts encodes UTF-8 JSON with short keys as unpadded Base64URL.
  const wish = { t: '小鹿', m: '愿你被星光与温柔包围\n圣诞快乐！', f: '阿北' };
  preview.hash = 'w1.' + Buffer.from(JSON.stringify(wish)).toString('base64url');
  await page.goto(preview.href);
  await page.locator('[data-action="start"]').tap();
  await page.locator('.wish[data-typed="done"]').waitFor({ state: 'attached' });
  await page.locator('[data-screen="viewer"] canvas').first().waitFor({ state: 'visible' });
  await page.waitForTimeout(3500);
  const shot = (name) => page.screenshot({ path: join(output, name + '.png'), scale: 'device' });
  const tree = await shot('01-full-tree');

  await page.touchscreen.tap(195, 385);
  await page.touchscreen.tap(195, 385);
  await page.locator('[data-screen="viewer"][data-gathered="0"]').waitFor();
  await page.waitForTimeout(3000);
  await shot('03-scattered');

  await page.touchscreen.tap(195, 385);
  await page.touchscreen.tap(195, 385);
  await page.locator('[data-screen="viewer"][data-gathered="1"]').waitFor();
  await page.locator('[data-action="card"]').tap();
  if (await page.locator('.who').innerText() !== wish.t ||
      await page.locator('.wish').textContent() !== wish.m ||
      !(await page.locator('.sign').innerText()).includes(wish.f)) {
    throw new Error('The viewer did not render the example wish.');
  }
  await page.waitForTimeout(3500);
  await shot('04-hash-wish');

  // Crop the settled full-tree frame in device pixels without resampling.
  const crop = await page.evaluate(async (dataUrl) => {
    const image = new Image();
    image.src = dataUrl;
    await image.decode();
    const canvas = document.createElement('canvas');
    const scale = image.width / 390;
    canvas.width = 275 * scale;
    canvas.height = 130 * scale;
    canvas.getContext('2d').drawImage(image, 115 * scale, 465 * scale,
      canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL().split(',')[1];
  }, 'data:image/png;base64,' + tree.toString('base64'));
  await writeFile(join(output, '02-gifts.png'), Buffer.from(crop, 'base64'));

  if (errors.length) throw new Error(errors.join('\n'));
  console.log(preview.href);
} finally {
  await browser.close();
}
