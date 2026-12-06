# 一棵只给你的圣诞树

写下一句祝福，生成一条链接。对方点亮圣诞树后，银蓝色星尘旋转成松树，银色五角星和极光随后出现，祝福在信里逐字浮现。

没有账号。祝福文字放在链接的 hash 里。观赏页自行添加的照片保存在当前浏览器。

## 极光回忆版

「回忆」内含 63 张照片和 8 段视频。运行 `npm run preview` 后可打开[给 kagi 的本机极光回忆版](http://127.0.0.1:41723/xmas-wish-tree/?theme=aurora&album=memories#w1.eyJ0Ijoia2FnaSIsIm0iOiLmhL_kvaDooqvmmJ_lhYnkuI7muKnmn5TljIXlm7RcbuWco-ivnuW_q-S5kO-8gSIsImYiOiLpmL_ljJcifQ)。

点亮圣诞树后，选择「散开」或轻点空白处，树会在聚拢和散开之间切换。散开后可在「出门走走」和「在家日常」之间切换。轻点一张拍立得可把它拉到前面，再点一次或点空白处收回。「回忆」里也可以直接打开全部内容。

内置相册素材位于 `public/memories/` 和构建好的 `dist/memories/`。

树聚拢时，点击树顶星星可让极光绕树飞行，粒子散开后进入「照片星空」。点击光斑可放大对应照片，关掉照片星空后粒子会重新聚成树。照片按 `public/treetop/album.json` 的顺序显示，每项的 `src` 是同目录下的图片文件名，`alt` 可填照片描述。

## 本地运行

需要 Node.js 20.19+ 或 22.12+。

```bash
npm install
npm run dev
```

浏览器打开终端里给出的地址。请用 `http://` 打开，不要直接双击 `index.html`，否则模块和摄像头都不可用。

## 构建并部署静态文件

```bash
npm run build
```

运行 `npm run preview` 后，在本机打开 `http://127.0.0.1:41723/xmas-wish-tree/` 可预览构建结果。

部署时，将 `dist/` 内的文件放到站点的 `/xmas-wish-tree/` 路径。若要用其他路径，先修改 `vite.config.ts` 的 `base` 再重新构建。

不需要配置服务器路由。分享内容在 URL 的 `#` 后面，服务器看不到它。

## 配置音乐

打开 `src/config.ts` 里的 `musicConfig`。

- `src` 保持 `null`：使用页面里程序生成的轻柔铃声，没有版权录音。
- 改成 `'music/bgm.mp3'`：把你有权使用的音频放到 `public/music/bgm.mp3`，重新构建。
- `playOnStart` 为 `false` 时，对方点亮树之后默认静音，需要自己打开。
- `volume` 是音量，0 到 1。

请不要放入没有授权的歌曲。

## 配置颜色

观赏页的主题按钮可在粉蓝、暖金和极光之间切换。切换后可复制当前观赏链接，打开时会使用链接中的主题。极光主题可以重播开场。开启系统「减少动态效果」时会直接显示成树。

同样在 `src/config.ts`。

- `theme.night`、`ivory`、`gold` 是页面底色和卡片文字。
- `theme.particles.pink`、`white`、`blue`、`heart` 是树上的粒子。数字是 `0xRRGGBB`。
- `auroraTreeTheme` 定义极光树的银蓝粒子和香槟金高光。树枝坐标在 `src/tree/layout.ts`，远山和极光在 `src/tree/aurora.ts`。

改完重新运行或重新构建。

## 照片以后如果要上云

现在的照片走 `src/photos/store.ts` 里的 `PhotoStore`。`openPhotoStore()` 返回本机实现。以后若要让照片跟着链接走，新增一个 `kind` 为 `cloud` 的实现，并在 `openPhotoStore()` 里换上去。页面不要直接写上传逻辑。相册 id 就是分享令牌。

## 手势

在支持摄像头的浏览器里，通过 HTTPS 或本机地址打开观赏页。点「手势」并允许摄像头，把整只手放进画面。

- 握拳，粒子聚成树。
- 张掌，树散成粒子。
- 左右移动手掌，旋转场景。
- 捏合拇指和食指，把最近的一张照片拉到前面，松开后照片回到场景。再捏一次会换下一张。
- 看照片或视频时，松开捏合，张开整个手掌并停半秒，即可关闭预览并回到散开的粒子。

没有摄像头不影响看树。手机上轻点空白处切换散开和聚拢，轻点照片拉近，拖动旋转，双指缩放。

## 已知限制

- 微信或内置预览若无法授权摄像头，可以用系统浏览器打开。
- 朋友圈的链接预览抓不到 `#` 后面的内容。预览标题是「送你一棵圣诞树」，配图是 `public/share-cover.png`。打开链接后可以阅读个性化的祝福。
- 照片存在本机 IndexedDB。换手机、换浏览器或清除数据后需要重新选。它们不会出现在分享链接里。
- 需要 WebGL2。过旧的浏览器只能阅读祝福，看不到光点。
- 手机会自动减少粒子，并降低辉光分辨率。非常低配的设备会关掉辉光。
- 手势模型大约 7.5 MB，Wasm 大约 14 MB，点「手势」时才从你自己的站点加载。生产构建移除了依赖中的遥测地址。

## 第三方库

运行时会用到这些库，版本以 `package-lock.json` 为准：

| 库 | 版本 | 许可 | 用途 |
| --- | --- | --- | --- |
| three | 0.187.0 | MIT | 粒子树与辉光 |
| @mediapipe/tasks-vision | 1.2.3 | Apache-2.0 | 手部关键点 |
| MediaPipe hand_landmarker 模型 | float16 | Apache-2.0 | 手势模型，文件在 `public/mediapipe/` |
| [Pinyon Script](https://github.com/SorkinType/Pinyon) | 400 字重 | SIL OFL 1.1 | 极光树下的 Merry Christmas |
| [霞鹜文楷](https://github.com/lxgw/LxgwWenKai) | 400 字重 | SIL OFL 1.1 | 中文标题、称呼、祝福和落款，两套字体及许可均在 `public/type/` |

构建工具 Vite、TypeScript 只在开发时使用，不会发给访客。

Three.js Copyright © 2010-2026 three.js authors，MIT。MediaPipe 的 Wasm 与手部模型 Copyright The MediaPipe Authors，Apache License 2.0。模型来自 `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`，已随仓库提供，页面不会再向 Google 请求。
