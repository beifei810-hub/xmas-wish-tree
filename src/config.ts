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
