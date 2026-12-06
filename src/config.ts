/**
 * 主题、音乐和粒子颜色都在这里改。
 * 树的粒子是粉、白、浅蓝；页面是深夜底色、象牙色文字和淡金线条。
 */

export const theme = {
  night: '#030b08',
  ivory: '#f8f0dd',
  gold: '#d9b370',
  goldBright: '#ffe0a0',
  /** 树身、灯点和树顶的心。数字是 0xRRGGBB。 */
  particles: {
    pink: [0xff9fc4, 0xffb0cf, 0xffc4e0, 0xffd0e2, 0xffd9e8],
    white: [0xfff6fb, 0xf6faff, 0xffffff],
    blue: [0x8fd8ff, 0x9ed4ff, 0xbfe0ff, 0xbfe6ff, 0x7ec8f8],
    heart: [0xff8fb8, 0xffb7d5, 0xffe4f0, 0xfff6fb],
  },
};

export type TreeTheme = 'original' | 'gold' | 'aurora';

export const treeThemes: readonly TreeTheme[] = ['original', 'gold', 'aurora'];
export const treeThemeNames: Record<TreeTheme, string> = { original: '粉蓝', gold: '暖金', aurora: '极光' };

export function readTreeTheme(params: URLSearchParams): TreeTheme {
  const value = params.get('theme');
  return value === 'gold' || value === 'aurora' ? value : 'original';
}

export const auroraTreeTheme = {
  night: '#040713',
  needles: [0x678aac, 0x8eaace, 0xaac3dc, 0xd4e5f4, 0xbab1d6],
  lights: [0xafcbeb, 0xd1e6ff, 0xf0f7ff, 0xc6b5e7, 0xf0d3ad],
  /** Clear pink and rose-gold accents. Saturated so bloom does not wash them white. */
  blush: [0xff4d94, 0xff2f7a, 0xff6aa8],
  rose: [0xff7f9e, 0xf25d86],
  star: { y: 2.665, outer: 0.142, inner: 0.062 },
};

export const goldTreeTheme = {
  night: '#060504',
  shadows: [0x8e682a, 0x796039, 0x634923, 0xa47830],
  foliage: [0xe6b651, 0xcf9e46, 0xf5ce74, 0xffdc82, 0xe8ac3a],
  lights: [0xffecb1, 0xffd56a, 0xffc054, 0xffe098],
  reds: [0xff4b30, 0xef382d, 0xcd2b23],
  top: [0xffec9e, 0xf3b945, 0xffd26a, 0xc78a23],
  dust: [0xc29851, 0xe0bb77, 0xffdda0],
};

export function treeNight(variant: TreeTheme): string {
  return variant === 'aurora' ? auroraTreeTheme.night : variant === 'gold' ? goldTreeTheme.night : theme.night;
}

export const musicConfig = {
  /**
   * 背景音乐。
   * - null：使用页面里程序生成的轻柔铃声（没有版权录音）。
   * - 字符串：相对站点根目录的音频，例如 'music/bgm.mp3'。
   *   把文件放到 public/music/ 后再填这个路径。
   *   请只使用你有权播放的音频。
   */
  src: null as string | null,
  volume: 0.28,
  /** 访客轻触点亮后是否自动出声。false 则默认静音，由对方自己打开。 */
  playOnStart: true,
};

/** 最多挂上的照片张数。再多会在手机上变卡。 */
export const maxPhotos = 8;

export function assetUrl(path: string): string {
  const base = import.meta.env.BASE_URL || './';
  return `${base}${path.replace(/^\//, '')}`;
}

export function applyTheme(): void {
  const style = document.documentElement.style;
  style.setProperty('--night', theme.night);
  style.setProperty('--ivory', theme.ivory);
  style.setProperty('--gold', theme.gold);
  style.setProperty('--gold-bright', theme.goldBright);
}
