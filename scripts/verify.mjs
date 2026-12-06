import { chromium } from 'playwright';
import { mkdir, readFile } from 'node:fs/promises';

const base = process.env.BASE_URL || 'http://127.0.0.1:41723/';
const out = '/tmp/tree-shots';
await mkdir(out, { recursive: true });

const browser = await chromium.launch({
  executablePath: '/usr/local/bin/google-chrome',
  headless: true,
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
  ],
});

const failures = [];

function watch(page, label) {
  page.on('pageerror', (error) => failures.push(`${label} pageerror: ${error.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') failures.push(`${label} console: ${msg.text()}`);
  });
  page.on('dialog', () => failures.push(`${label} unexpected dialog`));
}

async function shot(page, name) {
  await page.screenshot({ path: `${out}/${name}.png` });
}

const mobile = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  hasTouch: true,
  isMobile: true,
});
const page = await mobile.newPage();
watch(page, 'mobile');
await page.goto(base, { waitUntil: 'networkidle' });
await page.waitForSelector('[data-screen="creator"]');
await page.waitForTimeout(800);
const placeholder = await page.locator('input[name="to"]').getAttribute('placeholder');
const filled = await page.locator('input[name="to"]').inputValue();
if (placeholder !== '比如：小鹿') failures.push(`placeholder: ${placeholder}`);
if (filled !== '') failures.push('称呼框不该有预填文字');
const generateBox = await page.locator('[data-action="generate"]').boundingBox();
if (!generateBox || generateBox.y + generateBox.height > 844) {
  failures.push(`生成按钮不在首屏: ${JSON.stringify(generateBox)}`);
}
await shot(page, 'creator-mobile');

await page.locator('input[name="to"]').fill('小鹿');
await page.locator('textarea[name="message"]').fill('愿你被星光与温柔包围\n圣诞快乐');
await page.locator('input[name="from"]').fill('阿北');
await page.locator('[data-action="generate"]').click();
await page.waitForFunction(() => {
  const input = document.querySelector('[data-link]');
  return input instanceof HTMLInputElement && input.value.includes('#w1');
});
const link = await page.locator('[data-link]').inputValue();
if (!link.includes('#w1')) failures.push(`share link missing token: ${link}`);
await shot(page, 'creator-link');

const viewer = await mobile.newPage();
watch(viewer, 'viewer');
await viewer.goto(link, { waitUntil: 'networkidle' });
await viewer.waitForSelector('[data-action="start"]');
await viewer.waitForTimeout(800);
await shot(viewer, 'viewer-gate');
await viewer.locator('[data-action="start"]').click();
await viewer.waitForFunction(() => {
  const node = document.querySelector('.wish');
  return node?.getAttribute('data-typed') === 'done' && (node.textContent || '').includes('愿你被星光与温柔包围');
}, null, { timeout: 12000 });
await viewer.waitForTimeout(1600);
const who = await viewer.locator('.who').evaluate((node) => node.textContent || '');
const wish = await viewer.locator('.wish').evaluate((node) => node.textContent || '');
const sign = await viewer.locator('.sign').evaluate((node) => node.textContent || '');
const collapsed = await viewer.locator('.card').evaluate((node) => node.classList.contains('is-collapsed'));
const strip = await viewer.locator('.card-toggle-who').innerText();
if (!collapsed) failures.push('手机上的卡片没有收起');
if (!strip.includes('小鹿')) failures.push(`收起条称呼不对: ${strip}`);
if (who !== '小鹿') failures.push(`name mismatch: ${who}`);
if (!wish.includes('愿你被星光与温柔包围') || !wish.includes('圣诞快乐')) failures.push(`wish mismatch: ${wish}`);
if (!sign.includes('阿北')) failures.push(`sign mismatch: ${sign}`);
if (await viewer.locator('[data-action="gesture"]').isVisible()) failures.push('触屏上不该显示手势按钮');
await shot(viewer, 'viewer-mobile');
await viewer.touchscreen.tap(190, 300);
await viewer.waitForTimeout(90);
await viewer.touchscreen.tap(190, 300);
await viewer.waitForFunction(() => document.querySelector('[data-screen="viewer"]')?.getAttribute('data-gathered') === '0', null, { timeout: 4000 });
await viewer.waitForTimeout(1400);
await shot(viewer, 'viewer-mobile-scattered');

const png = await readFile('/tmp/rose.png');
await viewer.locator('[data-action="photos"]').click();
await viewer.locator('input[type="file"]').setInputFiles({
  name: 'memory.png',
  mimeType: 'image/png',
  buffer: png,
});
await viewer.waitForFunction(() => document.body.innerText.includes('已挂上 1 张'), null, { timeout: 8000 });
await viewer.waitForTimeout(600);
await shot(viewer, 'viewer-photo');
await viewer.locator('[data-action="close-photos"]').click();

await mobile.close();

const xss = await browser.newContext({ viewport: { width: 390, height: 844 } });
const xssPage = await xss.newPage();
let dialog = false;
xssPage.on('dialog', async (d) => {
  dialog = true;
  await d.dismiss();
});
await xssPage.goto(base);
const payload = '<img src=x onerror=1>';
await xssPage.locator('input[name="to"]').fill(payload);
await xssPage.locator('textarea[name="message"]').fill('<script>alert(1)</script>');
await xssPage.locator('[data-action="generate"]').click();
await xssPage.waitForFunction(() => {
  const input = document.querySelector('[data-link]');
  return input instanceof HTMLInputElement && input.value.includes('#w1');
});
const xssLink = await xssPage.locator('[data-link]').inputValue();
await xssPage.goto(xssLink);
await xssPage.locator('[data-action="start"]').click();
await xssPage.waitForFunction(() => document.querySelector('.wish')?.getAttribute('data-typed') === 'done');
const shown = await xssPage.locator('.who').evaluate((node) => node.textContent || '');
const shownWish = await xssPage.locator('.wish').evaluate((node) => node.textContent || '');
if (shown !== payload) failures.push(`xss name rendered wrong: ${shown}`);
if (!shownWish.includes('<script>')) failures.push(`xss message rendered wrong: ${shownWish}`);
if (dialog) failures.push('xss dialog fired');
await xss.close();

const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const desk = await desktop.newPage();
watch(desk, 'desktop');
await desk.goto(link, { waitUntil: 'networkidle' });
await desk.locator('[data-action="start"]').click();
await desk.waitForSelector('.wish[data-typed="done"]');
await desk.waitForTimeout(1600);
await shot(desk, 'viewer-desktop');
const gesture = desk.locator('[data-action="gesture"]');
if (await gesture.count() !== 1 || await gesture.isHidden()) failures.push('gesture button missing on desktop');
const gestureLabel = await gesture.innerText();
if (!gestureLabel.includes('手势互动')) failures.push(`手势按钮文案: ${gestureLabel}`);
await gesture.click();
const status = desk.locator('.gesture-status');
await status.waitFor();
const immediate = await status.innerText();
if (!immediate.includes('正在')) failures.push(`gesture did not show loading: ${immediate}`);
await desk.waitForFunction(() => {
  const text = document.querySelector('.gesture-status')?.textContent || '';
  return /正在寻找|已识别|失败|没有|权限|不支持|中断|占用|无法|不能|读不到/.test(text);
}, null, { timeout: 30000 });
await shot(desk, 'viewer-gesture');
const finalStatus = await status.innerText();
console.log('gesture status:', finalStatus);
await desktop.close();

const broken = await browser.newContext({ viewport: { width: 390, height: 844 } });
const brokenPage = await broken.newPage();
await brokenPage.goto(`${base}#w1.this-is-not-valid`);
await brokenPage.waitForSelector('[data-screen="creator"]');
const notice = await brokenPage.locator('[data-notice="hash"]').innerText();
if (!notice.includes('不完整')) failures.push(`坏链接没有回到写作页: ${notice}`);
await broken.close();

await browser.close();
if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log('ok', link);
