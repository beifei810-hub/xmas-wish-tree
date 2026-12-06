import { applyTheme } from './config';
import { replaceKids, setVh } from './dom';
import { mountCreator } from './ui/creator';
import { mountViewer } from './ui/viewer';
import { decodeWish, readHash } from './wish';

const previousGift = 'w1.eyJ0Ijoi5bCP6bm_IiwibSI6IuaEv-S9oOiiq-aYn-WFieS4jua4qeaflOWMheWbtFxu5Zyj6K-e5b-r5LmQ77yBIiwiZiI6IumYv-WMlyJ9';
const kagiGift = 'w1.eyJ0Ijoia2FnaSIsIm0iOiLmhL_kvaDooqvmmJ_lhYnkuI7muKnmn5TljIXlm7RcbuWco-ivnuW_q-S5kO-8gSIsImYiOiLpmL_ljJcifQ';

let stop: (() => void) | undefined;
let bootId = 0;
let booted = false;

function removeBoot(): void {
  const boot = document.getElementById('boot');
  if (boot && boot.parentNode) boot.parentNode.removeChild(boot);
}

function showFatal(message: string): void {
  const app = document.getElementById('app');
  if (!app) return;
  replaceKids(app);
  const note = document.createElement('p');
  note.className = 'boot';
  note.textContent = message;
  app.appendChild(note);
}

async function boot(): Promise<void> {
  const id = ++bootId;
  const hash = location.hash;
  const token = readHash();
  const isAlbumGift = new URLSearchParams(location.search).get('album') === 'memories' &&
    (token === previousGift || token === kagiGift);
  const wishToken = isAlbumGift ? kagiGift : token;
  let wish = null as Awaited<ReturnType<typeof decodeWish>>;
  try {
    wish = wishToken.indexOf('w1') === 0 ? await decodeWish(wishToken) : null;
  } catch {
    wish = null;
  }
  if (id !== bootId) return;
  if (stop) stop();
  stop = undefined;
  const app = document.querySelector('#app');
  if (!(app instanceof HTMLElement)) return;
  removeBoot();
  replaceKids(app);
  try {
    if (wish) {
      if (isAlbumGift && token !== wishToken) {
        const url = new URL(location.href);
        url.hash = wishToken;
        history.replaceState(history.state, '', url);
      }
      // Keep locally added photos keyed to the same gift when old links are opened.
      stop = mountViewer(app, wish, isAlbumGift ? previousGift : token);
    } else {
      const broken = hash.length > 1 && !wish && (token.indexOf('w1') === 0 || hash.indexOf('w1') === 1 || hash.length > 2048);
      const notice = broken ? '这条链接不完整，已回到写作页。可以重新写一棵。' : '';
      stop = mountCreator(app, notice);
    }
    booted = true;
  } catch {
    showFatal('页面没有打开，请刷新再试。');
  }
}

function onFatal(): void {
  if (booted) return;
  showFatal('页面没有打开，请刷新再试。');
}

window.addEventListener('error', onFatal);
window.addEventListener('unhandledrejection', onFatal);
applyTheme();
setVh();
let resizeTimer = 0;
window.addEventListener('resize', () => {
  window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(setVh, 150);
});
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(setVh, 150);
  });
}
window.addEventListener('hashchange', () => {
  boot().catch(onFatal);
});
boot().catch(onFatal);
