import { mkdir } from 'node:fs/promises';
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

// Current main line (after 12-04): aurora theme + bundled memories album.
// Recipient was changed to kagi on 12-06.
const wish = { t: 'kagi', m: '愿你被星光与温柔包围\n圣诞快乐！', f: '阿北' };
preview.searchParams.set('theme', 'aurora');
preview.searchParams.set('album', 'memories');
preview.hash = 'w1.' + Buffer.from(JSON.stringify(wish)).toString('base64url');

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

const viewports = {
  mobile: {
    ...(() => {
      const { defaultBrowserType, ...phone } = devices['Pixel 7'];
      return phone;
    })(),
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  },
  desktop: {
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    isMobile: false,
    hasTouch: false,
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  },
};

const press = async (page, locator) => {
  if (page.viewportSize()?.width === 390) await locator.tap();
  else await locator.click();
};

async function capture(kind, options) {
  const dir = join(output, kind);
  await mkdir(dir, { recursive: true });
  const context = await browser.newContext({
    ...options,
    locale: 'zh-CN',
    serviceWorkers: 'block',
    reducedMotion: 'no-preference',
  });
  await context.route('**/*', (route) =>
    new URL(route.request().url()).origin === preview.origin ? route.continue() : route.abort(),
  );
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  const shot = (name) => page.screenshot({ path: join(dir, name + '.png'), scale: 'device' });
  const notes = [];

  await page.goto(preview.href);
  await page.locator('[data-screen="viewer"][data-phase="gate"]').waitFor({ state: 'visible' });
  await page.locator('[data-action="start"]').waitFor({ state: 'visible' });
  await page.waitForFunction(() => document.fonts && document.fonts.status === 'loaded').catch(() => undefined);
  await page.waitForTimeout(800);
  await shot('01-intro-gate');

  await press(page, page.locator('[data-action="start"]'));
  await page.locator('[data-screen="viewer"][data-phase="playing"]').waitFor();
  await page.locator('[data-screen="viewer"] canvas').first().waitFor({ state: 'visible' });

  // Aurora intro lasts about 5.4s (dataset.treeIntro = playing).
  try {
    await page.locator('[data-tree-intro="playing"]').waitFor({ state: 'attached', timeout: 3000 });
    await page.waitForTimeout(1800);
    await shot('02-intro-opening');
    await page.locator('[data-tree-intro="playing"]').waitFor({ state: 'detached', timeout: 8000 });
  } catch {
    notes.push(`${kind}: aurora intro marker was not observed; captured mid-start as 02-intro-opening`);
    await page.waitForTimeout(1800);
    await shot('02-intro-opening');
  }

  await page.locator('.wish[data-typed="done"]').waitFor({ state: 'attached', timeout: 15000 });
  await page.waitForTimeout(2000);
  await shot('03-aurora-settled');

  // On phones the letter is collapsed behind a "读信" toggle.
  // On desktop (>=801px) the letter body is already visible beside the tree
  // and the toggle is display:none until the tree is scattered.
  const letterToggle = page.locator('[data-action="card"]');
  if (await letterToggle.isVisible()) {
    await press(page, letterToggle);
    await page.locator('[data-letter-open="1"]').waitFor();
  }
  if (
    (await page.locator('.who').innerText()) !== wish.t ||
    (await page.locator('.wish').textContent()) !== wish.m ||
    !(await page.locator('.sign').innerText()).includes(wish.f)
  ) {
    throw new Error('The viewer did not render the example wish.');
  }
  await page.waitForTimeout(600);
  await shot('04-letter');

  if (await letterToggle.isVisible() && await page.locator('[data-letter-open="1"]').count()) {
    await press(page, letterToggle);
    await page.locator('[data-letter-open="0"]').waitFor();
  }

  await press(page, page.locator('[data-action="gather"]'));
  await page.locator('[data-screen="viewer"][data-gathered="0"]').waitFor();
  await page.waitForTimeout(2800);
  await shot('05-scattered');

  await press(page, page.locator('[data-action="photos"]'));
  await page.locator('.sheet:not([hidden])').waitFor({ state: 'visible' });
  try {
    await page.locator('.sheet-card').getByText(/张照片/).waitFor({ timeout: 8000 });
  } catch {
    notes.push(`${kind}: memories sheet opened but album count text was not seen in time`);
  }
  await page.waitForTimeout(800);
  await shot('06-memories');

  await press(page, page.locator('[data-action="close-photos"]'));
  await page.locator('.sheet[hidden]').waitFor({ state: 'attached' });

  // Return to a gathered tree so the treetop star is clickable, then capture
  // the aurora star-flight and the photo-orb sky.
  await press(page, page.locator('[data-action="gather"]'));
  await page.locator('[data-screen="viewer"][data-gathered="1"]').waitFor();
  await page.waitForTimeout(2000);
  const star = page.locator('[data-action="treetop"]');
  try {
    await star.waitFor({ state: 'visible', timeout: 8000 });
    await page.waitForFunction(() => {
      const node = document.querySelector('[data-action="treetop"]');
      return node && node.getAttribute('data-projected') === '1';
    }, { timeout: 8000 });
    await press(page, star);
    try {
      await page.locator('[data-star-flight="orbit"]').waitFor({ state: 'attached', timeout: 3000 });
      await page.waitForTimeout(800);
      await shot('07-aurora-flight');
    } catch {
      notes.push(`${kind}: star-flight orbit marker missing; skipped 07-aurora-flight`);
    }
    await page.locator('[data-photo-orbs="1"]').waitFor({ state: 'attached', timeout: 8000 });
    await page.waitForTimeout(1500);
    await shot('08-photo-sky');
  } catch (error) {
    notes.push(`${kind}: treetop star / photo sky not captured: ${error.message}`);
  }

  if (errors.length) throw new Error(`${kind} page errors:\n${errors.join('\n')}`);
  await context.close();
  return notes;
}

try {
  const notes = [];
  notes.push(...await capture('mobile', viewports.mobile));
  notes.push(...await capture('desktop', viewports.desktop));
  console.log(preview.href);
  if (notes.length) console.log(notes.join('\n'));
} finally {
  await browser.close();
}
