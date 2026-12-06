import { assetUrl, maxPhotos, readTreeTheme, treeThemeNames, treeThemes } from '../config';
import { button, el, replaceKids } from '../dom';
import type { HandPose } from '../gesture/read';
import { runGesture } from '../gesture/session';
import { createMusic } from '../music';
import { frameTexture, preparePhoto } from '../photos/frame';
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
  const letterBtn = button('pill', '手写信');
  letterBtn.dataset.action = 'letter';
  letterBtn.setAttribute('aria-label', '查看手写信');
  letterBtn.setAttribute('aria-pressed', 'false');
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
  const guideBtn = button('pill', '说明');
  guideBtn.dataset.action = 'guide';
  guideBtn.setAttribute('aria-label', '打开使用说明');
  guideBtn.setAttribute('aria-pressed', 'false');
  toolbar.append(musicBtn, photoBtn, letterBtn, gatherBtn, replayBtn, themeBtn, gestureBtn, guideBtn);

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

  const letterModal = el('div', 'letter-modal');
  letterModal.hidden = true;
  letterModal.setAttribute('role', 'dialog');
  letterModal.setAttribute('aria-modal', 'true');
  letterModal.setAttribute('aria-label', '手写信');
  const letterFrame = el('div', 'letter-modal-frame');
  const letterImg = el('img', 'letter-modal-img') as HTMLImageElement;
  letterImg.alt = '手写信照片';
  letterImg.decoding = 'async';
  letterFrame.append(letterImg);
  const letterClose = button('pill', '收起信笺');
  const letterHint = el('p', 'letter-modal-hint', '轻点照片可放大查看');
  const letterActions = el('div', 'letter-modal-actions');
  letterActions.append(letterClose, letterHint);
  letterModal.append(letterFrame, letterActions);

  const guideModal = buildGuideModal();

  const gesture = el('section', 'gesture');
  gesture.hidden = true;
  const video = el('video') as HTMLVideoElement;
  video.muted = true;
  video.autoplay = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  const gestureStatus = el('p', 'gesture-status', '正在打开摄像头…');
  gestureStatus.setAttribute('role', 'status');
  const gestureHelp = el('p', 'gesture-help', '张掌散开 · 握拳聚拢 · 移手转动 · 捏合查看');
  const gestureClose = button('ghost', '关闭手势');
  gesture.append(video, gestureStatus, gestureHelp, gestureClose);

  const fallback = el('p', 'fallback');
  fallback.hidden = true;
  fallback.textContent = '当前设备暂时无法显示粒子。';
  const tapHint = el('p', 'tap-hint', '双击树，光点就会散开');
  tapHint.hidden = true;

  stage.append(vignette, grain, treeGreeting, gate, toolbar, card, fallback, tapHint, sheet.root, lightbox, letterModal, guideModal.root, gesture);
  app.append(stage);

  let tree: TreeHandle | null = null;
  let flight: ReturnType<typeof createStarFlight> | null = null;
  let treetop: ReturnType<typeof mountTreetopGallery> | null = null;
  let unbind = (): void => undefined;
  let started = false;
  let gathered = true;
  const setGathered = (next: boolean): void => {
    gathered = next;
    tree?.setFormTarget(gathered ? 1 : 0);
    gatherBtn.textContent = gathered ? '散开' : '聚拢';
    if (sceneChapters) sceneChapters.root.hidden = gathered;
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

  const applyAlbumMode = (useBundled: boolean): void => {
    bundledAlbum = useBundled;
    photoBtn.textContent = useBundled ? '回忆' : '照片';
    if (!useBundled) return;
    if (!sceneChapters || !sheetChapters) {
      sceneChapters = makeChapterPicker();
      sheetChapters = makeChapterPicker();
      sceneChapters.root.hidden = true;
      sceneChapters.root.classList.add('scene-chapters');
      sceneChapters.root.append(el('p', 'chapter-hint', '点一束光，翻看回忆'));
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
      unbind = bindPointer(
        stage.querySelector('canvas') ?? stage,
        tree,
        (id) => openLightbox(id),
        () => {
          if (!started || stage.dataset.starFlight) return;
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
  letterBtn.addEventListener('click', () => {
    if (!letterModal.hidden) closeLetterModal();
    else openLetterModal();
  });
  guideBtn.addEventListener('click', () => {
    if (!guideModal.root.hidden) closeGuideModal();
    else openGuideModal();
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
  letterClose.addEventListener('click', closeLetterModal);
  letterModal.addEventListener('click', (event) => {
    if (event.target === letterModal) closeLetterModal();
  });
  letterImg.addEventListener('click', () => {
    const zoomed = letterFrame.classList.toggle('is-zoomed');
    letterHint.textContent = zoomed ? '再次轻点恢复原大小' : '轻点照片可放大查看';
  });
  guideModal.close.addEventListener('click', closeGuideModal);
  guideModal.done.addEventListener('click', closeGuideModal);
  guideModal.root.addEventListener('click', (event) => {
    if (event.target === guideModal.root) closeGuideModal();
  });
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return;
    if (!guideModal.root.hidden) closeGuideModal();
    else if (!letterModal.hidden) closeLetterModal();
    else if (!lightbox.hidden) closeLightbox();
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
        if (current !== signal || !tree || stage.dataset.starFlight || treetop?.isOpen() || !letterModal.hidden || !guideModal.root.hidden) return;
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
        if (pinchBegan && !gathered) photoPinched = true;
        if (photoPinched && reading.pinched) {
          const id = tree.setPhotoFocus(true);
          if (id && bundledAlbum) {
            photoPinched = false;
            tree.setPhotoFocus(false);
            openLightbox(id);
          }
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
    if (bundledAlbum) selectChapter(chapter);
    setGathered(true);
    tree?.playIntro();
    if (!bundledAlbum && tree) showTapHint();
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
    if (bundledAlbum) return tree.addPhoto(id, null, 1);
    const texture = await frameTexture(blob, qualityMobile());
    if (disposed) return texture.dispose();
    tree.addPhoto(id, texture);
  }

  async function loadAlbum(signal: AbortSignal): Promise<void> {
    const response = await fetch(assetUrl('memories/album.json'), { signal });
    if (!response.ok) throw new Error('Album index missing');
    const entries = await response.json() as Array<{ cover: string; video?: string; chapter: AlbumChapter }>;
    if (disposed) return;
    for (const entry of entries) {
      const id = `album-${entry.cover}`;
      media.set(id, {
        cover: assetUrl(`memories/${entry.cover}`),
        video: entry.video ? assetUrl(`memories/${entry.video}`) : undefined,
        local: false,
        chapter: entry.chapter,
      });
      tree?.addPhoto(id, null, entry.chapter);
    }
    renderThumbs();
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

  function openLetterModal(): void {
    closeGuideModal();
    closeLightbox();
    sheet.root.hidden = true;
    if (!letterImg.getAttribute('src')) letterImg.src = assetUrl('letter.jpg');
    letterFrame.classList.remove('is-zoomed');
    letterFrame.scrollTop = 0;
    letterFrame.scrollLeft = 0;
    letterHint.textContent = '轻点照片可放大查看';
    letterModal.hidden = false;
    stage.dataset.letterPhotoOpen = '1';
    letterBtn.setAttribute('aria-pressed', 'true');
  }

  function closeLetterModal(): void {
    letterModal.hidden = true;
    letterFrame.classList.remove('is-zoomed');
    delete stage.dataset.letterPhotoOpen;
    letterBtn.setAttribute('aria-pressed', 'false');
  }

  function openGuideModal(): void {
    closeLetterModal();
    closeLightbox();
    sheet.root.hidden = true;
    guideModal.body.scrollTop = 0;
    guideModal.root.hidden = false;
    stage.dataset.guideOpen = '1';
    guideBtn.setAttribute('aria-pressed', 'true');
  }

  function closeGuideModal(): void {
    guideModal.root.hidden = true;
    delete stage.dataset.guideOpen;
    guideBtn.setAttribute('aria-pressed', 'false');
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
    closeGuideModal();
    closeLetterModal();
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

function buildGuideModal(): {
  root: HTMLElement;
  body: HTMLElement;
  close: HTMLButtonElement;
  done: HTMLButtonElement;
} {
  const root = el('div', 'guide-modal');
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', '使用说明');

  const card = el('div', 'guide-card');
  const head = el('div', 'guide-head');
  const title = el('h2', 'guide-title', '这棵圣诞树里藏着什么');
  const close = button('text-btn guide-x', '×');
  close.setAttribute('aria-label', '关闭说明');
  head.append(title, close);

  const intro = el('p', 'guide-intro', '页面里藏了手写信、照片星空、回忆相册和手势互动，可以按下面的提示逐一打开：');
  const list = el('ul', 'guide-list');
  const items: ReadonlyArray<[string, string]> = [
    ['点树顶的发光星星', '会绽开一整片浮动的照片星空；轻点任意一颗照片球可以放大查看，拖动星星还能让它旋转。'],
    ['点右上角「手写信」', '打开专门为你准备的手写信照片；轻点照片可以放大滑动看清字迹，再次轻点恢复原大小。'],
    ['点「散开」或双击圣诞树', '整棵树与礼物盒会化作流动星河；星河里会出现「出门走走 / 在家日常」两个主题，点亮任意光晕即可看里面的照片和视频。'],
    ['点右上角「回忆」', '可以直接在列表里按主题浏览所有照片与视频，也可以挂上你自己的照片。'],
    ['拖动与缩放圣诞树', '单指拖动（或鼠标拖拽）可 360° 旋转看整棵树与树底的发光礼物盒；双指捏合（或滚轮）可拉近/拉远。'],
    ['祝福卡片与「读信」', '页面左侧（手机端在底部）的卡片里写着给你的圣诞祝福，可随时点开或收起。'],
    ['「音乐 / 极光 / 重播」', '可开关背景铃声、切换极光 / 暖金 / 粉蓝三种树色，或在极光主题下重播开场星光汇聚。'],
    ['点右上角「手势」', '开启摄像头隔空互动：张掌散开、握拳聚拢、移手转动、捏合打开照片（看图时张掌停半秒可返回）。'],
  ];
  for (const [heading, desc] of items) {
    const li = el('li', 'guide-item');
    const strong = el('strong', 'guide-item-title', heading);
    const text = el('span', 'guide-item-desc', desc);
    li.append(strong, text);
    list.append(li);
  }

  const body = el('div', 'guide-body');
  body.append(intro, list);

  const foot = el('div', 'guide-foot');
  const done = button('primary guide-done', '我知道了');
  foot.append(done);

  card.append(head, body, foot);
  root.append(card);
  return { root, body, close, done };
}
