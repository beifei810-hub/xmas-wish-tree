import { maxPhotos } from '../config';
import { button, el, replaceKids } from '../dom';
import { formFromOpenness } from '../gesture/read';
import { releaseGestureModel, runGesture } from '../gesture/session';
import { createMusic } from '../music';
import { frameTexture, preparePhoto } from '../photos/frame';
import { openPhotoStore, type PhotoStore } from '../photos/store';
import { desktopGestureAvailable, detectQuality, hasWebGL2, prefersReducedMotion } from '../quality';
import { bindPointer } from '../tree/pointer';
import { createTree, type TreeHandle } from '../tree/scene';
import type { Wish } from '../wish';

export function mountViewer(app: HTMLElement, wish: Wish, token: string): () => void {
  document.title = `给${wish.to}的圣诞树`;
  const stage = el('div', 'stage');
  stage.dataset.screen = 'viewer';
  stage.dataset.phase = 'gate';

  const vignette = el('div', 'vignette');
  const grain = el('div', 'grain');

  const gate = el('div', 'gate');
  const gateKicker = el('p', 'kicker', '圣诞心愿');
  const gateWho = el('p', 'gate-who');
  gateWho.textContent = `给 ${wish.to}`;
  const start = button('gate-cta', '轻触点亮');
  start.dataset.action = 'start';
  const gateHint = el('p', 'gate-hint', '点亮后可以用手指转动，也可以把自己的照片挂上去');
  gate.append(gateKicker, gateWho, start, gateHint);

  const toolbar = el('div', 'toolbar');
  toolbar.hidden = true;
  const musicBtn = button('pill', '音乐');
  musicBtn.dataset.action = 'music';
  const photoBtn = button('pill', '照片');
  photoBtn.dataset.action = 'photos';
  const gatherBtn = button('pill', '散开粒子');
  gatherBtn.dataset.action = 'gather';
  const gestureBtn = button('pill', '手势互动（电脑）');
  gestureBtn.dataset.action = 'gesture';
  gestureBtn.hidden = !desktopGestureAvailable();
  toolbar.append(musicBtn, photoBtn, gatherBtn, gestureBtn);

  const card = el('aside', 'card is-collapsed');
  card.hidden = true;
  const toggle = button('card-toggle', '');
  toggle.dataset.action = 'card';
  const toggleWho = el('span', 'card-toggle-who');
  toggleWho.textContent = `致 ${wish.to}`;
  const toggleHint = el('span', 'card-toggle-hint', '轻触展开');
  toggle.append(toggleWho, toggleHint);
  const body = el('div', 'card-body');
  body.append(el('span', 'corner corner-tl'), el('span', 'corner corner-br'), el('p', 'kicker', '只为你'));
  const toRow = el('p', 'to-row');
  const toLabel = el('span', 'to-label', '致');
  const colon = el('span', 'colon', '：');
  const who = el('span', 'who');
  who.textContent = wish.to;
  toRow.append(toLabel, colon, who);
  const rule = el('div', 'rule');
  rule.append(el('i'), el('em', '', '✦'), el('i'));
  const wishText = el('p', 'wish');
  const sign = el('p', 'sign');
  if (wish.from) sign.textContent = `—— ${wish.from}`;
  else sign.hidden = true;
  body.append(toRow, rule, wishText, sign);
  card.append(toggle, body);

  const sheet = buildPhotoSheet();
  const lightbox = el('div', 'lightbox');
  lightbox.hidden = true;
  const lightboxImg = el('img') as HTMLImageElement;
  lightboxImg.alt = '挂在树上的照片';
  const lightboxHint = el('p', 'lightbox-hint', '轻触关闭');
  lightbox.append(lightboxImg, lightboxHint);

  const gesture = el('section', 'gesture');
  gesture.hidden = true;
  const video = el('video') as HTMLVideoElement;
  video.muted = true;
  video.autoplay = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  const gestureStatus = el('p', 'gesture-status', '正在打开摄像头…');
  const gestureClose = button('ghost', '关闭手势');
  gesture.append(video, gestureStatus, gestureClose);

  const fallback = el('p', 'fallback');
  fallback.hidden = true;
  fallback.textContent = '这台设备显示不了光点，祝福可以照常阅读。';
  const tapHint = el('p', 'tap-hint', '双击树可以散开');
  tapHint.hidden = true;

  stage.append(vignette, grain, gate, toolbar, card, fallback, tapHint, sheet.root, lightbox, gesture);
  app.append(stage);

  let tree: TreeHandle | null = null;
  let unbind = (): void => undefined;
  let started = false;
  let gathered = true;
  const setGathered = (next: boolean): void => {
    gathered = next;
    tree?.setFormTarget(gathered ? 1 : 0.12);
    gatherBtn.textContent = gathered ? '散开粒子' : '聚拢成树';
    stage.dataset.gathered = gathered ? '1' : '0';
  };
  const dismissHint = (): void => {
    tapHint.hidden = true;
    try {
      localStorage.setItem('christmas-wish-double-tap', '1');
    } catch {
      /* 隐私模式里记不住，下次再提示一次 */
    }
  };
  if (hasWebGL2()) {
    try {
      const quality = detectQuality();
      const formed = prefersReducedMotion();
      tree = createTree(stage, { quality, form: formed ? 1 : 0.08, idleSpin: true });
      unbind = bindPointer(
        stage.querySelector('canvas') ?? stage,
        tree,
        (id) => openLightbox(id),
        () => {
          if (!started) return;
          setGathered(!gathered);
          dismissHint();
        },
      );
    } catch {
      tree = null;
    }
  }
  if (!tree) {
    fallback.hidden = false;
    photoBtn.hidden = true;
    gatherBtn.hidden = true;
    gestureBtn.hidden = true;
  }

  let audioFailed = false;
  const music = createMusic();
  const urls = new Map<string, string>();
  const storeReady = openPhotoStore();
  let store: PhotoStore | null = null;
  let signal = { closed: true, stopTracks: (): void => undefined };
  let typingTimer = 0;
  let hintTimer = 0;

  const onResize = (): void => {
    gestureBtn.hidden = !tree || !desktopGestureAvailable();
  };
  window.addEventListener('resize', onResize);

  start.addEventListener('click', () => begin(false));
  gate.addEventListener('click', (event) => {
    if (event.target === start) return;
    begin(false);
  });

  musicBtn.addEventListener('click', () => {
    if (audioFailed) {
      void startAudio();
      return;
    }
    music.setMuted(!music.muted);
    musicBtn.textContent = music.muted ? '打开音乐' : '静音';
    musicBtn.setAttribute('aria-pressed', music.muted ? 'true' : 'false');
  });

  gatherBtn.addEventListener('click', () => {
    setGathered(!gathered);
  });

  photoBtn.addEventListener('click', () => {
    sheet.root.hidden = false;
  });
  toggle.addEventListener('click', () => {
    const open = card.classList.toggle('is-open');
    card.classList.toggle('is-collapsed', !open);
    toggleHint.textContent = open ? '轻触收起' : '轻触展开';
  });
  sheet.close.addEventListener('click', () => {
    sheet.root.hidden = true;
  });
  sheet.root.addEventListener('click', (event) => {
    if (event.target === sheet.root) sheet.root.hidden = true;
  });
  sheet.pick.addEventListener('click', () => sheet.input.click());
  let photoChain = Promise.resolve();
  sheet.input.addEventListener('change', () => {
    const files = [...(sheet.input.files ?? [])];
    sheet.input.value = '';
    photoChain = photoChain.then(() => addFiles(files)).catch(() => undefined);
  });
  sheet.anew.addEventListener('click', () => {
    location.hash = 'write';
  });
  sheet.card.addEventListener('dragover', (event) => {
    event.preventDefault();
  });
  sheet.card.addEventListener('drop', (event) => {
    event.preventDefault();
    photoChain = photoChain.then(() => addFiles(event.dataTransfer?.files ? [...event.dataTransfer.files] : null)).catch(() => undefined);
  });

  lightbox.addEventListener('click', () => {
    lightbox.hidden = true;
    lightboxImg.removeAttribute('src');
  });

  gestureBtn.addEventListener('click', () => {
    signal.closed = true;
    signal.stopTracks();
    signal = { closed: false, stopTracks: (): void => undefined };
    gesture.hidden = false;
    gestureStatus.textContent = '正在打开摄像头…';
    const current = signal;
    void runGesture({
      video,
      setStatus: (text) => {
        gestureStatus.textContent = text;
      },
      onReading: (reading) => {
        if (!reading.present || !tree) return;
        const next = formFromOpenness(reading.openness);
        tree.setFormTarget(next);
        tree.spin(reading.yawDelta);
        gathered = next > 0.55;
        gatherBtn.textContent = gathered ? '散开粒子' : '聚拢成树';
        stage.dataset.gathered = gathered ? '1' : '0';
      },
      signal: current,
    });
  });
  gestureClose.addEventListener('click', () => {
    signal.closed = true;
    signal.stopTracks();
    gesture.hidden = true;
  });

  void (async () => {
    try {
      store = await storeReady;
      const saved = await store.list(token);
      for (const photo of saved) await hang(photo.id, photo.blob, false);
      renderThumbs();
    } catch (error) {
      sheet.error.textContent = error instanceof Error ? error.message : '照片库打不开';
    }
  })();

  if (prefersReducedMotion()) begin(true);

  function showTapHint(): void {
    const touch = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 820;
    let seen = false;
    try {
      seen = localStorage.getItem('christmas-wish-double-tap') === '1';
    } catch {
      seen = false;
    }
    if (!touch || seen) return;
    tapHint.hidden = false;
    hintTimer = window.setTimeout(dismissHint, 6500);
  }

  function begin(immediate: boolean): void {
    if (started) return;
    started = true;
    stage.dataset.phase = 'playing';
    gate.remove();
    toolbar.hidden = false;
    card.hidden = false;
    stage.dataset.gathered = '1';
    showTapHint();
    if (immediate || prefersReducedMotion()) {
      wishText.textContent = wish.message;
      wishText.dataset.typed = 'done';
      sign.classList.add('is-in');
    } else {
      typeMessage(wish.message);
    }
    tree?.setFormTarget(1);
    void startAudio();
  }

  async function startAudio(): Promise<void> {
    try {
      await music.start();
      audioFailed = false;
      musicBtn.textContent = music.muted ? '打开音乐' : '静音';
    } catch {
      audioFailed = true;
      musicBtn.textContent = '点我播放音乐';
    }
  }

  function typeMessage(text: string): void {
    const chars = Array.from(text);
    const gap = chars.length > 90 ? 26 : 44;
    let index = 0;
    const step = (): void => {
      wishText.textContent = chars.slice(0, index).join('');
      index += 1;
      if (index <= chars.length) typingTimer = window.setTimeout(step, gap);
      else {
        wishText.dataset.typed = 'done';
        sign.classList.add('is-in');
      }
    };
    step();
  }

  async function addFiles(list: Iterable<File> | null): Promise<void> {
    const files = [...(list ?? [])];
    if (!files.length || !tree) return;
    try {
      store = await storeReady;
    } catch (error) {
      sheet.error.textContent = error instanceof Error ? error.message : '照片库打不开';
      return;
    }
    sheet.error.textContent = '';
    for (const file of files) {
      try {
        const current = await store.list(token);
        if (current.length >= maxPhotos) {
          sheet.error.textContent = `最多挂 ${maxPhotos} 张照片`;
          break;
        }
        const blob = await preparePhoto(file, qualityMobile());
        const saved = await store.add(token, blob);
        await hang(saved.id, saved.blob, true);
      } catch (error) {
        sheet.error.textContent = error instanceof Error ? error.message : '这张照片没有放上去';
      }
    }
    renderThumbs();
  }

  function qualityMobile(): boolean {
    return window.matchMedia('(pointer: coarse)').matches || Math.min(window.innerWidth, window.innerHeight) < 820;
  }

  async function hang(id: string, blob: Blob, reveal: boolean): Promise<void> {
    const url = URL.createObjectURL(blob);
    urls.set(id, url);
    if (!tree) return;
    const texture = await frameTexture(blob, qualityMobile());
    tree.addPhoto(id, texture);
    if (reveal) tree.setFormTarget(1);
  }

  function renderThumbs(): void {
    replaceKids(sheet.list);
    const count = urls.size;
    sheet.count.textContent = `已挂上 ${count} 张`;
    sheet.empty.hidden = count > 0;
    for (const [id, url] of urls) {
      const item = el('li', 'thumb');
      const img = el('img') as HTMLImageElement;
      img.src = url;
      img.alt = '已添加的照片';
      const remove = button('text-btn', '取下');
      remove.addEventListener('click', () => {
        void removePhoto(id);
      });
      item.append(img, remove);
      sheet.list.append(item);
    }
  }

  async function removePhoto(id: string): Promise<void> {
    try {
      await store?.remove(token, id);
    } catch (error) {
      sheet.error.textContent = error instanceof Error ? error.message : '照片没有取下';
      return;
    }
    tree?.removePhoto(id);
    const url = urls.get(id);
    if (url) URL.revokeObjectURL(url);
    urls.delete(id);
    if (lightboxImg.src === url) lightbox.hidden = true;
    renderThumbs();
  }

  function openLightbox(id: string): void {
    const url = urls.get(id);
    if (!url) return;
    lightboxImg.src = url;
    lightbox.hidden = false;
  }

  return () => {
    window.clearTimeout(typingTimer);
    window.clearTimeout(hintTimer);
    window.removeEventListener('resize', onResize);
    signal.closed = true;
    signal.stopTracks();
    unbind();
    tree?.dispose();
    music.dispose();
    releaseGestureModel();
    for (const url of urls.values()) URL.revokeObjectURL(url);
  };
}

function buildPhotoSheet(): {
  root: HTMLElement;
  card: HTMLElement;
  close: HTMLButtonElement;
  pick: HTMLButtonElement;
  input: HTMLInputElement;
  list: HTMLUListElement;
  count: HTMLElement;
  empty: HTMLElement;
  error: HTMLElement;
  anew: HTMLButtonElement;
} {
  const root = el('div', 'sheet');
  root.hidden = true;
  const card = el('div', 'sheet-card');
  const head = el('div', 'sheet-head');
  const title = el('h2', 'sheet-title', '挂在树上的照片');
  const close = button('text-btn', '关闭');
  close.dataset.action = 'close-photos';
  head.append(title, close);
  const note = el('p', 'hint', '照片只留在这台设备上，不会上传，也不会写进分享链接。换一台手机需要重新选。');
  const count = el('p', 'count', '已挂上 0 张');
  count.dataset.photoCount = '0';
  const empty = el('p', 'empty', '还没有照片。选几张只存在这台手机里的图片，它们会挂到枝头。');
  const list = el('ul', 'thumbs');
  const pick = button('primary', '从相册选择');
  pick.dataset.action = 'pick';
  const input = el('input') as HTMLInputElement;
  input.type = 'file';
  input.accept = 'image/*';
  input.multiple = true;
  input.hidden = true;
  const error = el('p', 'form-error');
  error.setAttribute('role', 'alert');
  const anew = button('text-btn', '也想送一棵？写一棵新的');
  anew.dataset.action = 'write';
  card.append(head, note, count, empty, list, pick, input, error, anew);
  root.append(card);
  return { root, card, close, pick, input, list, count, empty, error, anew };
}
