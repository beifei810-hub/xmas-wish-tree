import { assetUrl } from '../config';
import { nextFrame } from '../dom';
import { formFromOpenness, readHand, type GestureReading } from './read';

type Landmarker = {
  detectForVideo: (video: HTMLVideoElement, timestamp: number) => { landmarks?: Array<Array<{ x: number; y: number; z: number }>> };
  close: () => void;
};

let landmarker: Landmarker | null = null;

function isWeChat(): boolean {
  return /MicroMessenger/i.test(navigator.userAgent);
}

export function cameraErrorText(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (!navigator.mediaDevices?.getUserMedia) {
    return '当前浏览器不支持摄像头。桌面版 Chrome 或 Edge 可以体验手势，不影响看树。';
  }
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return isWeChat()
      ? '没有获得摄像头权限。微信里通常打不开摄像头，请用右上角菜单在系统浏览器中打开。没有摄像头也可以看树。'
      : '没有获得摄像头权限。请在浏览器设置里允许摄像头，然后重试。';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return '没有找到可用的摄像头。不影响看树，用手指也能转动。';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return '摄像头正被别的程序占用，或当前环境读不到画面。';
  }
  if (name === 'SecurityError') {
    return '当前页面不能使用摄像头。请通过 https 或本机地址打开。';
  }
  if (isWeChat()) {
    return '微信内置浏览器通常不能打开摄像头。请点右上角，用系统浏览器打开。没有摄像头也可以看树。';
  }
  return '摄像头没有打开。不影响看树，用手指滑动就能转动。';
}

async function loadLandmarker(): Promise<Landmarker> {
  if (landmarker) return landmarker;
  const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
  const files = await FilesetResolver.forVisionTasks(assetUrl('mediapipe/wasm'));
  const shared = {
    numHands: 1,
    runningMode: 'VIDEO' as const,
    minHandDetectionConfidence: 0.55,
    minHandPresenceConfidence: 0.55,
    minTrackingConfidence: 0.5,
  };
  const modelAssetPath = assetUrl('mediapipe/hand_landmarker.task');
  try {
    landmarker = await HandLandmarker.createFromOptions(files, {
      ...shared,
      baseOptions: { modelAssetPath, delegate: 'GPU' },
    });
  } catch {
    landmarker = await HandLandmarker.createFromOptions(files, {
      ...shared,
      baseOptions: { modelAssetPath, delegate: 'CPU' },
    });
  }
  return landmarker;
}

export function releaseGestureModel(): void {
  landmarker?.close();
  landmarker = null;
}

export interface GestureControls {
  close: () => void;
}

export async function runGesture(options: {
  video: HTMLVideoElement;
  setStatus: (text: string) => void;
  onReading: (reading: GestureReading) => void;
  signal: { closed: boolean; stopTracks: () => void };
}): Promise<void> {
  await nextFrame();
  await nextFrame();
  if (options.signal.closed) return;
  if (!navigator.mediaDevices?.getUserMedia) {
    options.setStatus(cameraErrorText(new Error('unsupported')));
    return;
  }
  options.setStatus('正在加载手势模型…');
  let marker: Landmarker;
  try {
    marker = await loadLandmarker();
  } catch {
    options.setStatus('手势模型加载失败。请确认站点文件完整后再试。看树和照片不受影响。');
    return;
  }
  if (options.signal.closed) return;
  options.setStatus('正在连接摄像头…');
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
    });
  } catch (error) {
    options.setStatus(cameraErrorText(error));
    return;
  }
  options.signal.stopTracks = () => {
    for (const track of stream.getTracks()) track.stop();
    options.video.srcObject = null;
  };
  if (options.signal.closed) {
    options.signal.stopTracks();
    return;
  }
  const video = options.video;
  video.srcObject = stream;
  video.muted = true;
  video.playsInline = true;
  try {
    await video.play();
  } catch (error) {
    options.setStatus(cameraErrorText(error));
    for (const track of stream.getTracks()) track.stop();
    return;
  }
  options.setStatus('正在寻找手…把掌心对着摄像头');
  let roll: number | null = null;
  let smooth = 0;
  let lastStamp = -1;
  let lastStatus = 0;
  let failed = false;

  const tick = (): void => {
    if (options.signal.closed || failed) return;
    requestAnimationFrame(tick);
    if (video.readyState < 2) return;
    const now = performance.now();
    if (now <= lastStamp) return;
    lastStamp = now;
    let reading: GestureReading = { present: false, openness: 0, yawDelta: 0 };
    try {
      const result = marker.detectForVideo(video, now);
      const parsed = readHand(result.landmarks?.[0], roll);
      roll = parsed.roll;
      reading = parsed.reading;
    } catch {
      failed = true;
      options.signal.closed = true;
      options.signal.stopTracks();
      options.setStatus('手势识别中断了。可以关掉再开一次，看树不受影响。');
      return;
    }
    if (reading.present) {
      smooth += (reading.openness - smooth) * 0.28;
      options.onReading({ ...reading, openness: smooth });
      if (now - lastStatus > 400) {
        const gathered = formFromOpenness(smooth) > 0.65;
        options.setStatus(gathered ? '已识别：握拳，树在聚拢' : '已识别：张掌，树在散开');
        lastStatus = now;
      }
    } else if (now - lastStatus > 500) {
      options.setStatus('正在寻找手…握拳聚拢，张掌散开，转动手掌可旋转');
      lastStatus = now;
    }
  };
  const onPageHide = (): void => {
    options.signal.closed = true;
    options.signal.stopTracks();
    releaseGestureModel();
  };
  window.addEventListener('pagehide', onPageHide);
  requestAnimationFrame(tick);
}
