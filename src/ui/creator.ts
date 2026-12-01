import { button, copyText, el } from '../dom';
import { detectQuality, hasWebGL2 } from '../quality';
import { bindPointer } from '../tree/pointer';
import { createTree, type TreeHandle } from '../tree/scene';
import { encodeWish, validateWish } from '../wish';

export function mountCreator(app: HTMLElement, notice = ''): () => void {
  const stage = el('div', 'stage');
  stage.dataset.screen = 'creator';
  const vignette = el('div', 'vignette');
  const grain = el('div', 'grain');
  const letter = el('section', 'letter');

  const kicker = el('p', 'kicker', '圣诞心愿');
  const title = el('h1', 'title', '写一棵只给 TA 的树');
  const lede = el(
    'p',
    'lede',
    '写下称呼和祝福，生成一条可以发到朋友圈的链接。',
  );

  const form = el('form', 'fields');
  form.noValidate = true;
  const toField = field('称呼', 'text', 'to', '比如：小鹿', 24);
  const messageField = area('祝福语', 'message', '比如：愿这一树星光，落进你的冬天。', 280);
  const fromField = field('你的名字（选填）', 'text', 'from', '比如：阿北', 24);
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
  const resultTitle = el('p', 'result-title', '链接好了');
  const resultNote = el('p', 'hint', '复制后发到朋友圈。对方点开才能看到这句祝福。');
  const link = el('input', 'linkbox') as HTMLInputElement;
  link.readOnly = true;
  link.dataset.link = 'share';
  link.setAttribute('aria-label', '分享链接');
  const copy = button('primary', '复制链接');
  copy.dataset.action = 'copy';
  const preview = button('ghost', '先看一眼');
  preview.dataset.action = 'preview';
  const actions = el('div', 'actions');
  actions.append(copy, preview);
  const foot = el('p', 'hint', '链接里只有文字。照片由打开的人在自己的手机上添加，不会上传。');
  result.append(resultTitle, resultNote, link, actions, foot);

  letter.append(kicker, title, lede, form, result);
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
      tree = createTree(stage, {
        quality,
        form: 1,
        idleSpin: true,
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
    const token = new URL(shareUrl).hash.slice(1);
    location.hash = token;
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
    url.hash = token;
    shareUrl = url.toString();
    link.value = shareUrl;
    result.hidden = false;
    resultTitle.textContent = `给${checked.wish.to}的链接好了`;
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
