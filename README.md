# 一棵只给你的圣诞树

写下一句祝福，生成一条链接。对方在微信里点开，会看到一棵粉、白、浅蓝的粒子圣诞树，树顶有一颗会发光的心，祝福在卡片上逐字出现。

没有账号，没有服务器。文字放在链接的 hash 里。照片只留在打开链接的那台设备上。

## 本地运行

需要 Node.js 18 或更新版本。

```bash
npm install
npm run dev
```

浏览器打开终端里给出的地址。请用 `http://` 打开，不要直接双击 `index.html`，否则模块和摄像头都不可用。

## 构建并部署静态文件

```bash
npm run build
```

把 `dist/` 整个目录上传到任意静态托管即可，例如 Nginx、对象存储、GitHub Pages、Cloudflare Pages。站点使用相对路径，放在子目录里也能打开。

不需要配置服务器路由。分享内容在 URL 的 `#` 后面，服务器看不到它。

Nginx 示例：

```nginx
root /var/www/christmas-wish;
index index.html;
```

## 配置音乐

打开 `src/config.ts` 里的 `musicConfig`。

- `src` 保持 `null`：使用页面里程序生成的轻柔铃声，没有版权录音。
- 改成 `'music/bgm.mp3'`：把你有权使用的音频放到 `public/music/bgm.mp3`，重新构建。
- `playOnStart` 为 `false` 时，对方点亮树之后默认静音，需要自己打开。
- `volume` 是音量，0 到 1。

请不要放入没有授权的歌曲。

## 配置颜色

同样在 `src/config.ts`。

- `theme.night`、`ivory`、`gold` 是页面底色和卡片文字。
- `theme.particles.pink`、`white`、`blue`、`heart` 是树上的粒子。数字是 `0xRRGGBB`。

改完重新运行或重新构建。

## 照片以后如果要上云

现在的照片走 `src/photos/store.ts` 里的 `PhotoStore`。`openPhotoStore()` 返回本机实现。以后若要让照片跟着链接走，新增一个 `kind` 为 `cloud` 的实现，并在 `openPhotoStore()` 里换上去。页面不要直接写上传逻辑。相册 id 就是分享令牌。

## 手势

桌面浏览器、有鼠标指针且窗口够宽时，观赏页会出现「手势」。它会立刻显示「正在打开摄像头…」，然后加载本站自带的 MediaPipe 模型。

- 握拳：粒子聚成树
- 张开：树散开
- 转动手掌：旋转树

没有摄像头不影响看树。手机上用手指拖动旋转，双指缩放。

## 已知限制

- 微信内置浏览器大多打不开摄像头。手势是桌面彩蛋。请点微信右上角，用系统浏览器打开后再试。
- 朋友圈的链接预览抓不到 `#` 后面的内容。预览标题是「有人给你种了一棵圣诞树」，配图是 `public/share-cover.png`。点开之后才是写给对方的那一句。
- 照片存在本机 IndexedDB。换手机、换浏览器或清除数据后需要重新选。它们不会出现在分享链接里。
- 需要 WebGL2。过旧的浏览器只能阅读祝福，看不到光点。
- 手机会自动减少粒子，并降低辉光分辨率。非常低配的设备会关掉辉光。
- 手势模型大约 7.5 MB，Wasm 大约 14 MB，只有点「手势」时才从你自己的站点下载。这份 MediaPipe 库里还留有一个统计上报地址（`odml.pa.googleapis.com`）。模型本身不会再向 Google 请求；上报失败也不影响看树。

## 第三方库

运行时会用到这些库，版本以 `package-lock.json` 为准：

| 库 | 版本 | 许可 | 用途 |
| --- | --- | --- | --- |
| three | 0.187.0 | MIT | 粒子树与辉光 |
| @mediapipe/tasks-vision | 1.2.3 | Apache-2.0 | 手部关键点 |
| MediaPipe hand_landmarker 模型 | float16 | Apache-2.0 | 手势模型，文件在 `public/mediapipe/` |

构建工具 Vite、TypeScript 只在开发时使用，不会发给访客。

Three.js Copyright © 2010-2026 three.js authors，MIT。MediaPipe 的 Wasm 与手部模型 Copyright The MediaPipe Authors，Apache License 2.0。模型来自 `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`，已随仓库提供，页面不会再向 Google 请求。
