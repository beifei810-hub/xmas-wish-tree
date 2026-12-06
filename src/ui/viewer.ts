import { assetUrl, maxPhotos, readTreeTheme, treeThemeNames, treeThemes } from '../config';
import { button, el, replaceKids } from '../dom';
import type { HandPose } from '../gesture/read';
import { runGesture } from '../gesture/session';
import { createMusic } from '../music';
import { frameTexture, polaroidTextureFromUrl, preparePhoto } from '../photos/frame';
import { openPhotoStore, type PhotoStore } from '../photos/store';
import { detectQuality, hasWebGL2, prefersReducedMotion } from '../quality';
import { bindPointer } from '../tree/pointer';
import type { AlbumChapter } from '../tree/halo';
import { createTree, type TreeHandle } from '../tree/scene';
import type { Wish } from '../wish';
import { mountTreetopGallery } from './treetop-gallery';
import { createStarFlight } from './star-flight';

export function mountViewer(app: HTMLElement, wish: Wish, token: string): () => void {
  const requestedAlbum = new URLSearchParams(location.search).get('album') === 'memories';
  let bundledAlbum = requestedAlbum;
  const reducedMotion = prefersReducedMotion();
  const chapterNames = ['出门走走', '在家日常'] as const;
  let chapter: AlbumChapter = 0;
  document.title = `给${wish.to}的圣诞树`;
  const stage = el('div', 'stage');
  stage.dataset.screen = 'viewer';
  stage.dataset.phase = 'gate';

  const vignette = el('div', 'vignette');
  const grain = el('div', 'grain');
  const treeGreeting = el('p', 'tree-greeting', 'Merry Christmas');
  treeGreeting.lang = 'en';

  const gate = el('div', 'gate');
  const gateWho = el('h1', 'gate-who');
  gateWho.textContent = `给 ${wish.to}`;
  const start = button('gate-cta', '点亮圣诞树');
  start.dataset.action = 'start';
  gate.append(gateWho, start);

  const toolbar = el('div', 'toolbar');
  toolbar.hidden = true;
  const musicBtn = button('pill', '音乐');
  musicBtn.dataset.action = 'music';
  const photoBtn = button('pill', bundledAlbum ? '回忆' : '照片');
  photoBtn.dataset.action = 'photos';
  const gatherBtn = button('pill', '散开');
  gatherBtn.dataset.action = 'gather';
  const replayBtn = button('pill', '重播');
  replayBtn.dataset.action = 'replay';
  replayBtn.setAttribute('aria-label', '重播开场');
  const themeBtn = button('pill', '');
  themeBtn.dataset.action = 'theme';
  let treeTheme = readTreeTheme(new URLSearchParams(location.search));
  stage.dataset.treeTheme = treeTheme;
  const syncThemeControls = (): void => {
    const name = treeThemeNames[treeTheme];
    themeBtn.textContent = name;
    themeBtn.setAttribute('aria-label', `切换主题，当前为${name}`);
    replayBtn.hidden = treeTheme !== 'aurora' || reducedMotion;
  };
  syncThemeControls();
  const gestureBtn = button('pill', '手势');
  gestureBtn.dataset.action = 'gesture';
  gestureBtn.setAttribute('aria-pressed', 'false');
  toolbar.append(musicBtn, photoBtn, gatherBtn, replayBtn, themeBtn, gestureBtn);

  const card = el('aside', 'card is-collapsed');
  card.hidden = true;
  const toggle = button('card-toggle', '');
  toggle.dataset.action = 'card';
  const toggleWho = el('span', 'card-toggle-who');
  toggleWho.textContent = `致 ${wish.to}`;
  const toggleHint = el('span', 'card-toggle-hint', '读信');
  toggle.append(toggleWho, toggleHint);
  const body = el('div', 'card-body');
  body.append(el('span', 'corner corner-tl'), el('span', 'corner corner-br'));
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
  const makeChapterPicker = (): { root: HTMLElement; buttons: HTMLButtonElement[] } => {
    const root = el('div', 'chapter-picker');
    root.setAttribute('role', 'group');
    root.setAttribute('aria-label', '回忆主题');
    const buttons = chapterNames.map((name, index) => {
      const choice = button('chapter-choice', name);
      choice.addEventListener('click', () => selectChapter(index as AlbumChapter));
      root.append(choice);
      return choice;
    });
    return { root, buttons };
  };
  let sceneChapters: { root: HTMLElement; buttons: HTMLButtonElement[] } | null = null;
  let sheetChapters: { root: HTMLElement; buttons: HTMLButtonElement[] } | null = null;
  const lightbox = el('div', 'lightbox');
  lightbox.hidden = true;
  const lightboxImg = el('img') as HTMLImageElement;
  lightboxImg.alt = '回忆照片';
  const lightboxVideo = el('video');
  lightboxVideo.controls = true;
  lightboxVideo.playsInline = true;
  lightboxVideo.preload = 'none';
  lightboxVideo.hidden = true;
  const lightboxClose = button('pill', '关闭预览');
  const lightboxGestureHint = el('p', 'lightbox-gesture-hint', '张开手掌，停半秒即可返回粒子');
  lightboxGestureHint.hidden = true;
  const lightboxActions = el('div', 'lightbox-actions');
  lightboxActions.append(lightboxClose, lightboxGestureHint);
  lightbox.append(lightboxImg, lightboxVideo, lightboxActions);

  const gesture = el('section', 'gesture');
  gesture.hidden = true;
  const video = el('video') as HTMLVideoElement;
  video.muted = true;
  video.autoplay = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  const gestureStatus = el('p', 'gesture-status', '正在打开摄像头…');
  gestureStatus.setAttribute('role', 'status');
  const gestureHelp = el('p', 'gesture-help', '张掌散开 · 握拳聚拢 · 移手转动 · 捏合拉近');
  const gestureClose = button('ghost', '关闭手势');
  gesture.append(video, gestureStatus, gestureHelp, gestureClose);

  const fallback = el('p', 'fallback');
  fallback.hidden = true;
  fallback.textContent = '当前设备暂时无法显示粒子。';
  const tapHint = el('p', 'tap-hint', '轻点切换散开，点照片拉近');
  tapHint.hidden = true;

  stage.append(vignette, grain, treeGreeting, gate, toolbar, card, fallback, tapHint, sheet.root, lightbox, gesture);
  app.append(stage);

  let tree: TreeHandle | null = null;
  let flight: ReturnType<typeof createStarFlight> | null = null;
  let treetop: ReturnType<typeof mountTreetopGallery> | null = null;
  let unbind = (): void => undefined;
  let started = false;
  let gathered = true;
  const setGathered = (next: boolean): void => {
    const scattering = gathered && !next;
    gathered = next;
    if (scattering) {
      tree?.focusPhoto(null);
      tree?.burst();
    }
    tree?.setFormTarget(gathered ? 1 : 0);
    gatherBtn.textContent = gathered ? '散开' : '聚拢';
    if (sceneChapters) sceneChapters.root.hidden = gathered;
    stage.dataset.gathered = gathered ? '1' : '0';
  };
  const dismissHint = (): void => {
    tapHint.hidden = true;
    try {
      localStorage.setItem('christmas-wish-tap-v2', '1');
    } catch {
      /* 隐私模式里记不住，下次再提示一次 */
    }
  };

  const applyAlbumMode = (useBundled: boolean): void => {
    bundledAlbum = useBundled;
    photoBtn.textContent = useBundled ? '回忆' : '照片';
    if (!useBundled) return;
    if (!sceneChapters || !sheetChapters) {
      sceneChapters = makeChapterPicker();
      sheetChapters = makeChapterPicker();
      sceneChapters.root.hidden = true;
      sceneChapters.root.classList.add('scene-chapters');
      sceneChapters.root.append(el('p', 'chapter-hint', '点照片拉近，再点空白收回'));
      sheet.title.textContent = '回忆';
      sheet.note.hidden = true;
      sheet.count.before(sheetChapters.root);
      stage.append(sceneChapters.root);
    }
    if (!reducedMotion && !flight) flight = createStarFlight(stage);
    if (!treetop) {
      treetop = mountTreetopGallery(stage, reducedMotion, {
        rotate: (radians) => tree?.spinTop(radians),
        reveal: (origin, complete) => {
          const burst = (): void => {
            tree?.burst();
            if (tree) setGathered(false);
          };
          if (tree && flight) flight.play(origin, burst, complete);
          else {
            burst();
            complete();
          }
        },
        restore: () => setGathered(true),
      });
    }
    if (!albumLoad) albumLoad = new AbortController();
  };

  const createTreeIfPossible = (): void => {
    if (tree || !hasWebGL2()) {
      if (!tree) {
        fallback.hidden = false;
        photoBtn.hidden = !bundledAlbum;
        gatherBtn.hidden = true;
        replayBtn.hidden = true;
        themeBtn.hidden = true;
        gestureBtn.hidden = true;
      }
      return;
    }
    try {
      const quality = detectQuality();
      tree = createTree(stage, {
        quality,
        form: reducedMotion ? 1 : 0.08,
        idleSpin: !reducedMotion,
        reducedMotion,
        theme: treeTheme,
        onTopPosition: treetop?.setPosition,
      });
      const handle = tree;
      unbind = bindPointer(
        stage.querySelector('canvas') ?? stage,
        handle,
        (id) => {
          if (!started || stage.dataset.starFlight || treetop?.isOpen()) return;
          if (id) {
            if (handle.focusedPhotoId() === id) handle.focusPhoto(null);
            else handle.focusPhoto(id);
            dismissHint();
            return;
          }
          if (handle.focusedPhotoId()) {
            handle.focusPhoto(null);
            dismissHint();
            return;
          }
          setGathered(!gathered);
          dismissHint();
        },
      );
    } catch {
      tree = null;
    }
    if (!tree) {
      fallback.hidden = false;
      photoBtn.hidden = !bundledAlbum;
      gatherBtn.hidden = true;
      replayBtn.hidden = true;
      themeBtn.hidden = true;
      gestureBtn.hidden = true;
    }
  };
  themeBtn.addEventListener('click', () => {
    treeTheme = treeThemes[(treeThemes.indexOf(treeTheme) + 1) % treeThemes.length];
    tree?.setTheme(treeTheme);
    syncThemeControls();
    const url = new URL(location.href);
    if (treeTheme !== 'original') url.searchParams.set('theme', treeTheme);
    else url.searchParams.delete('theme');
    history.replaceState(history.state, '', url);
  });
  replayBtn.addEventListener('click', () => {
    setGathered(true);
    tree?.playIntro();
  });

  let audioFailed = false;
  const music = createMusic();
  const media = new Map<string, { cover: string; video?: string; local: boolean; chapter?: AlbumChapter }>();
  let disposed = false;
  let viewing: string | null = null;
  let restoreMusic = false;
  let albumLoad: AbortController | null = requestedAlbum ? new AbortController() : null;
  const storeReady = openPhotoStore();
  let store: PhotoStore | null = null;
  let signal = { closed: true, stopTracks: (): void => undefined };
  let wasPinched = false;
  let photoPinched = false;
  let lastGesturePose: HandPose | null = null;
  let closeGestureAfter = 0;
  let palmOpenedAt: number | null = null;
  let waitForPalmRelease = false;
  let typingTimer = 0;
  let hintTimer = 0;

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
    musicBtn.textContent = music.muted ? '开音乐' : '关音乐';
    musicBtn.setAttribute('aria-pressed', music.muted ? 'true' : 'false');
  });

  gatherBtn.addEventListener('click', () => {
    setGathered(!gathered);
    dismissHint();
  });

  photoBtn.addEventListener('click', () => {
    sheet.root.hidden = false;
  });
  toggle.addEventListener('click', () => {
    const open = card.classList.toggle('is-open');
    card.classList.toggle('is-collapsed', !open);
    stage.dataset.letterOpen = open ? '1' : '0';
    toggleHint.textContent = open ? '收起' : '读信';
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
    if (bundledAlbum) {
      const url = new URL(location.href);
      url.searchParams.delete('album');
      history.replaceState(history.state, '', url);
    }
    location.hash = 'write';
  });
  sheet.card.addEventListener('dragover', (event) => {
    event.preventDefault();
  });
  sheet.card.addEventListener('drop', (event) => {
    event.preventDefault();
    photoChain = photoChain.then(() => addFiles(event.dataTransfer?.files ? [...event.dataTransfer.files] : null)).catch(() => undefined);
  });

  lightboxClose.addEventListener('click', closeLightbox);
  lightbox.addEventListener('click', (event) => {
    if (event.target === lightbox || event.target === lightboxImg) closeLightbox();
  });
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && !lightbox.hidden) closeLightbox();
  };
  window.addEventListener('keydown', onKeyDown);

  gestureBtn.addEventListener('click', () => {
    if (!gesture.hidden) {
      closeGesture();
      return;
    }
    stopGesture();
    signal = { closed: false, stopTracks: (): void => undefined };
    gesture.hidden = false;
    gestureBtn.setAttribute('aria-pressed', 'true');
    gestureStatus.textContent = '正在打开摄像头…';
    const current = signal;
    void runGesture({
      video,
      setStatus: (text) => {
        if (current === signal && !gesture.hidden) gestureStatus.textContent = text;
      },
      onReading: (reading) => {
        if (current !== signal || !tree || stage.dataset.starFlight || treetop?.isOpen()) return;
        if (!reading.present) {
          clearGestureFocus();
          if (current.closed) lightboxGestureHint.hidden = true;
          return;
        }
        const pinchBegan = reading.pinched && !wasPinched;
        wasPinched = reading.pinched;
        if (!lightbox.hidden) {
          lightboxGestureHint.hidden = false;
          lastGesturePose = reading.pose;
          if (reading.pose !== 'open') {
            palmOpenedAt = null;
            waitForPalmRelease = false;
            return;
          }
          const now = performance.now();
          if (waitForPalmRelease || now < closeGestureAfter) return;
          palmOpenedAt ??= now;
          if (now - palmOpenedAt >= 500) {
            closeLightbox();
            sheet.root.hidden = true;
            setGathered(false);
          }
          return;
        }
        if (!sheet.root.hidden) return;
        if (pinchBegan) photoPinched = true;
        if (photoPinched && reading.pinched) {
          tree.setPhotoFocus(true);
          return;
        }
        if (photoPinched) {
          photoPinched = false;
          tree.setPhotoFocus(false);
        }
        if (reading.pinched) return;
        if (reading.yawDelta) tree.spin(reading.yawDelta);
        if ((reading.pose === 'open' || reading.pose === 'fist') && lastGesturePose !== reading.pose) {
          setGathered(reading.pose === 'fist');
          dismissHint();
        }
        lastGesturePose = reading.pose;
      },
      signal: current,
    });
  });
  gestureClose.addEventListener('click', closeGesture);

  if (requestedAlbum) {
    applyAlbumMode(true);
    createTreeIfPossible();
    if (reducedMotion) begin(true);
  }

  void (async () => {
    let saved: Awaited<ReturnType<PhotoStore['list']>> = [];
    try {
      store = await storeReady;
      saved = await store.list(token);
    } catch (error) {
      if (!disposed) sheet.error.textContent = error instanceof Error ? error.message : '照片库打不开';
    }
    if (disposed) return;

    // Recipients and already-shared links have no local photos and often no album= param.
    // Only skip the bundled memories when this browser already has IndexedDB photos for the gift.
    if (!requestedAlbum) {
      applyAlbumMode(saved.length === 0);
      createTreeIfPossible();
      if (reducedMotion && !started) begin(true);
      else if (started) {
        if (bundledAlbum) selectChapter(chapter);
        setGathered(true);
        (tree as TreeHandle | null)?.playIntro();
      }
    }

    if (albumLoad) {
      try {
        await loadAlbum(albumLoad.signal);
      } catch {
        if (!disposed) sheet.error.textContent = '相册有内容未载入，请刷新页面重试。';
      }
    }
    if (disposed) return;
    for (const photo of saved) await hang(photo.id, photo.blob);
    renderThumbs();
  })();

  function showTapHint(): void {
    let seen = false;
    try {
      seen = localStorage.getItem('christmas-wish-tap-v2') === '1';
    } catch {
      seen = false;
    }
    if (seen) return;
    tapHint.hidden = false;
    hintTimer = window.setTimeout(dismissHint, 5200);
  }

  function begin(immediate: boolean): void {
    if (started) return;
    started = true;
    stage.dataset.phase = 'playing';
    gate.remove();
    toolbar.hidden = false;
    card.hidden = false;
    stage.dataset.gathered = '1';
    if (bundledAlbum) selectChapter(chapter);
    setGathered(true);
    tree?.playIntro();
    if (tree) showTapHint();
    if (immediate || reducedMotion) {
      wishText.textContent = wish.message;
      wishText.dataset.typed = 'done';
      sign.classList.add('is-in');
    } else {
      typeMessage(wish.message);
    }
    void startAudio();
  }

  async function startAudio(): Promise<void> {
    try {
      await music.start();
      audioFailed = false;
      musicBtn.textContent = music.muted ? '开音乐' : '关音乐';
    } catch {
      audioFailed = true;
      musicBtn.textContent = '开音乐';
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
    if (!files.length) return;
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
        await hang(saved.id, saved.blob);
      } catch (error) {
        sheet.error.textContent = error instanceof Error ? error.message : '这张照片没有放上去';
      }
    }
    renderThumbs();
  }

  function qualityMobile(): boolean {
    return window.matchMedia('(pointer: coarse)').matches || Math.min(window.innerWidth, window.innerHeight) < 820;
  }

  async function hang(id: string, blob: Blob): Promise<void> {
    if (disposed) return;
    const url = URL.createObjectURL(blob);
    media.set(id, { cover: url, local: true, chapter: bundledAlbum ? 1 : undefined });
    if (!tree) return;
    if (bundledAlbum && treeTheme !== 'aurora') return tree.addPhoto(id, null, 1);
    if (bundledAlbum) {
      tree.addPhoto(id, null, 1);
      try {
        const texture = await polaroidTextureFromUrl(url, qualityMobile());
        if (disposed) return texture.dispose();
        tree.setPhotoTexture(id, texture);
      } catch {
        /* 相框没做成时，回忆列表里仍然看得到这张 */
      }
      return;
    }
    const texture = await frameTexture(blob, qualityMobile());
    if (disposed) return texture.dispose();
    tree.addPhoto(id, texture);
  }

  async function loadAlbum(signal: AbortSignal): Promise<void> {
    const response = await fetch(assetUrl('memories/album.json'), { signal });
    if (!response.ok) throw new Error('Album index missing');
    const entries = await response.json() as Array<{ cover: string; video?: string; chapter: AlbumChapter }>;
    if (disposed) return;
    const cards = treeTheme === 'aurora' ? new Set(spreadEntries(entries, detectQuality().polaroidCards)) : null;
    const pending: { id: string; url: string }[] = [];
    for (const entry of entries) {
      const id = `album-${entry.cover}`;
      media.set(id, {
        cover: assetUrl(`memories/${entry.cover}`),
        video: entry.video ? assetUrl(`memories/${entry.video}`) : undefined,
        local: false,
        chapter: entry.chapter,
      });
      if (cards && !cards.has(entry)) continue;
      tree?.addPhoto(id, null, entry.chapter);
      if (cards) pending.push({ id, url: assetUrl(`memories/${entry.cover}`) });
    }
    renderThumbs();
    if (pending.length) void pumpPolaroids(pending);
  }

  async function pumpPolaroids(pending: { id: string; url: string }[]): Promise<void> {
    const queue = pending.slice();
    const workers = Math.min(2, queue.length);
    await Promise.all(Array.from({ length: workers }, async () => {
      while (queue.length && !disposed) {
        const item = queue.shift();
        if (!item) return;
        try {
          const texture = await polaroidTextureFromUrl(item.url, qualityMobile());
          if (disposed || !tree) {
            texture.dispose();
            return;
          }
          tree.setPhotoTexture(item.id, texture);
        } catch {
          /* 单张失败不影响其他卡片 */
        }
      }
    }));
  }

  function selectChapter(next: AlbumChapter): void {
    chapter = next;
    clearGestureFocus();
    closeLightbox();
    tree?.setAlbumChapter(next);
    stage.dataset.albumChapter = String(next);
    for (const picker of [sceneChapters, sheetChapters]) {
      picker?.buttons.forEach((choice, index) => choice.setAttribute('aria-pressed', String(index === next)));
    }
    renderThumbs();
  }

  function renderThumbs(): void {
    replaceKids(sheet.list);
    const entries = [...media].filter(([, entry]) => !bundledAlbum || entry.chapter === chapter);
    const count = entries.length;
    const clips = entries.filter(([, entry]) => entry.video).length;
    sheet.count.textContent = bundledAlbum ? `${count - clips} 张照片 · ${clips} 段视频` : `已挂上 ${count} 张`;
    sheet.empty.hidden = count > 0;
    let index = 0;
    for (const [id, entry] of entries) {
      index += 1;
      const item = el('li', 'thumb');
      const preview = button('thumb-preview', '');
      preview.setAttribute('aria-label', bundledAlbum ? `揭晓光晕 ${index}` : entry.video ? `播放视频 ${index}` : `查看照片 ${index}`);
      preview.addEventListener('click', () => openLightbox(id));
      if (bundledAlbum) {
        preview.classList.add('thumb-preview--halo');
      } else {
        const img = el('img');
        img.src = entry.cover;
        img.alt = '';
        img.loading = 'lazy';
        preview.append(img);
        if (entry.video) preview.append(el('span', 'thumb-play', '▶'));
      }
      item.append(preview);
      if (entry.local) {
        const remove = button('text-btn', '取下');
        remove.addEventListener('click', () => {
          void removePhoto(id);
        });
        item.append(remove);
      }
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
    if (viewing === id) closeLightbox();
    const entry = media.get(id);
    if (entry?.local) URL.revokeObjectURL(entry.cover);
    media.delete(id);
    renderThumbs();
  }

  function openLightbox(id: string): void {
    const entry = media.get(id);
    if (!entry || bundledAlbum && entry.chapter !== chapter) return;
    closeLightbox();
    viewing = id;
    stage.dataset.mediaOpen = '1';
    closeGestureAfter = performance.now() + 300;
    waitForPalmRelease = !wasPinched && lastGesturePose === 'open';
    lightboxGestureHint.hidden = signal.closed || video.readyState < 2;
    lightboxImg.hidden = Boolean(entry.video);
    lightboxVideo.hidden = !entry.video;
    lightbox.hidden = false;
    if (entry.video) {
      restoreMusic = !music.muted;
      if (restoreMusic) music.setMuted(true);
      lightboxVideo.poster = entry.cover;
      lightboxVideo.src = entry.video;
      void lightboxVideo.play().catch(() => undefined);
    } else {
      lightboxImg.src = entry.cover;
    }
  }

  function closeLightbox(): void {
    viewing = null;
    delete stage.dataset.mediaOpen;
    lightbox.hidden = true;
    lightboxGestureHint.hidden = true;
    palmOpenedAt = null;
    waitForPalmRelease = false;
    lightboxImg.removeAttribute('src');
    if (lightboxVideo.hasAttribute('src')) {
      lightboxVideo.pause();
      lightboxVideo.removeAttribute('src');
      lightboxVideo.removeAttribute('poster');
      lightboxVideo.load();
    }
    if (restoreMusic) music.setMuted(false);
    restoreMusic = false;
  }

  function clearGestureFocus(): void {
    wasPinched = false;
    photoPinched = false;
    lastGesturePose = null;
    palmOpenedAt = null;
    waitForPalmRelease = false;
    tree?.setPhotoFocus(false);
  }

  function stopGesture(): void {
    signal.closed = true;
    signal.stopTracks();
    lightboxGestureHint.hidden = true;
    clearGestureFocus();
  }

  function closeGesture(): void {
    stopGesture();
    gesture.hidden = true;
    gestureBtn.setAttribute('aria-pressed', 'false');
  }

  return () => {
    disposed = true;
    albumLoad?.abort();
    flight?.stop();
    treetop?.dispose();
    closeLightbox();
    window.clearTimeout(typingTimer);
    window.clearTimeout(hintTimer);
    window.removeEventListener('keydown', onKeyDown);
    stopGesture();
    unbind();
    tree?.dispose();
    music.dispose();
    for (const entry of media.values()) if (entry.local) URL.revokeObjectURL(entry.cover);
  };
}

function spreadEntries<T extends { chapter: AlbumChapter }>(entries: T[], cap: number): T[] {
  const groups = new Map<AlbumChapter, T[]>();
  for (const entry of entries) {
    const list = groups.get(entry.chapter) ?? [];
    list.push(entry);
    groups.set(entry.chapter, list);
  }
  const chosen: T[] = [];
  for (const list of groups.values()) {
    const count = Math.min(cap, list.length);
    for (let index = 0; index < count; index += 1) {
      chosen.push(list[Math.floor((index + 0.5) * list.length / count)]);
    }
  }
  return chosen;
}

function buildPhotoSheet(): {
  root: HTMLElement;
  card: HTMLElement;
  title: HTMLElement;
  note: HTMLElement;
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
  const title = el('h2', 'sheet-title', '树上的照片');
  const close = button('text-btn', '关闭');
  close.dataset.action = 'close-photos';
  head.append(title, close);
  const note = el('p', 'hint', '你添加的照片仅保存在当前浏览器。');
  const count = el('p', 'count', '已挂上 0 张');
  count.dataset.photoCount = '0';
  const empty = el('p', 'empty', '还没有照片。');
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
  const anew = button('text-btn', '写一封圣诞信');
  anew.dataset.action = 'write';
  card.append(head, note, count, empty, list, pick, input, error, anew);
  root.append(card);
  return { root, card, title, note, close, pick, input, list, count, empty, error, anew };
}
