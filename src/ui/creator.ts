import { button, copyText, el } from '../dom';
import { detectQuality, hasWebGL2, prefersReducedMotion } from '../quality';
import { bindPointer } from '../tree/pointer';
import { createTree, type TreeHandle } from '../tree/scene';
import { encodeWish, validateWish } from '../wish';

export function mountCreator(app: HTMLElement, notice = ''): () => void {
  const stage = el('div', 'stage');
  stage.dataset.screen = 'creator';
  const vignette = el('div', 'vignette');
  const grain = el('div', 'grain');
  const letter = el('section', 'letter');

  const title = el('h1', 'title', '写一封圣诞信');
  const lede = el(
    'p',
    'lede',
    '写下想说的话，把圣诞树和祝福一起送给对方。',
  );

  const form = el('form', 'fields');
  form.noValidate = true;
  const toField = field('称呼', 'text', 'to', '例如小鹿', 24);
  const messageField = area('祝福语', 'message', '例如「想和你一起看今年第一场雪。」', 280);
  const fromField = field('署名（选填）', 'text', 'from', '例如阿北', 24);
  const error = el('p', 'form-error');
  error.setAttribute('role', 'alert');
  const submit = button('primary', '生成链接');
  submit.type = 'submit';
  submit.dataset.action = 'generate';
  const example = button('text-btn', '填入一句示例');
  example.dataset.action = 'example';

  form.append(toField.label, messageField.label, fromField.label, error, submit, example);

  const result = el('div', 'result');
  result.hidden = true;
  const resultTitle = el('p', 'result-title');
  const resultNote = el('p', 'hint', '对方打开链接，就能点亮圣诞树、读到你的信。');
  const link = el('input', 'linkbox') as HTMLInputElement;
  link.readOnly = true;
  link.dataset.link = 'share';
  link.setAttribute('aria-label', '分享链接');
  const copy = button('primary', '复制链接');
  copy.dataset.action = 'copy';
  const preview = button('ghost', '预览');
  preview.dataset.action = 'preview';
  const actions = el('div', 'actions');
  actions.append(copy, preview);
  result.append(resultTitle, resultNote, link, actions);

  letter.append(title, lede, form, result);
  if (notice) {
    const note = el('p', 'form-error', notice);
    note.dataset.notice = 'hash';
    letter.prepend(note);
  }
  stage.append(vignette, grain, letter);
  app.append(stage);

  let tree: TreeHandle | null = null;
  let unbind = (): void => undefined;
  if (hasWebGL2()) {
    try {
      const quality = detectQuality();
      const reducedMotion = prefersReducedMotion();
      tree = createTree(stage, {
        quality,
        form: 1,
        idleSpin: !reducedMotion,
        reducedMotion,
        theme: 'aurora',
        radius: quality.mobile ? 8.2 : quality.radius,
        lookY: quality.mobile ? 1.55 : quality.lookY,
      });
      unbind = bindPointer(stage.querySelector('canvas') ?? stage, tree, () => undefined);
    } catch {
      tree = null;
    }
  }

  let shareUrl = '';

  example.addEventListener('click', () => {
    toField.input.value = '亲爱的';
    messageField.input.value = '愿这一树星光，落进你的冬天。\n圣诞快乐。';
    fromField.input.value = '';
    error.textContent = '';
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void generate();
  });

  copy.addEventListener('click', () => {
    void (async () => {
      if (!shareUrl) return;
      const ok = await copyText(shareUrl);
      copy.textContent = ok ? '已复制' : '请长按链接复制';
      if (!ok) link.select();
      window.setTimeout(() => {
        copy.textContent = '复制链接';
      }, 1800);
    })();
  });

  preview.addEventListener('click', () => {
    if (!shareUrl) return;
    const target = new URL(shareUrl);
    history.replaceState(history.state, '', `${target.pathname}${target.search}${location.hash}`);
    location.hash = target.hash;
  });

  async function generate(): Promise<void> {
    const checked = validateWish({
      to: toField.input.value,
      message: messageField.input.value,
      from: fromField.input.value,
    });
    if (!checked.ok) {
      error.textContent = checked.error;
      return;
    }
    error.textContent = '';
    const token = await encodeWish(checked.wish);
    const url = new URL(location.href);
    url.searchParams.set('theme', 'aurora');
    url.searchParams.delete('album');
    url.hash = token;
    shareUrl = url.toString();
    link.value = shareUrl;
    result.hidden = false;
    resultTitle.textContent = `给 ${checked.wish.to} 的圣诞信`;
    result.scrollIntoView({ block: 'nearest' });
  }

  return () => {
    unbind();
    tree?.dispose();
  };
}

function field(
  labelText: string,
  type: string,
  name: string,
  placeholder: string,
  max: number,
): { label: HTMLLabelElement; input: HTMLInputElement } {
  const label = el('label', 'field');
  const caption = el('span', 'field-label', labelText);
  const input = el('input') as HTMLInputElement;
  input.type = type;
  input.name = name;
  input.placeholder = placeholder;
  input.maxLength = max;
  input.autocomplete = 'off';
  input.enterKeyHint = name === 'from' ? 'done' : 'next';
  label.append(caption, input);
  return { label, input };
}

function area(
  labelText: string,
  name: string,
  placeholder: string,
  max: number,
): { label: HTMLLabelElement; input: HTMLTextAreaElement } {
  const label = el('label', 'field');
  const caption = el('span', 'field-label', labelText);
  const input = el('textarea') as HTMLTextAreaElement;
  input.name = name;
  input.placeholder = placeholder;
  input.maxLength = max;
  input.rows = 2;
  input.autocomplete = 'off';
  label.append(caption, input);
  return { label, input };
}
