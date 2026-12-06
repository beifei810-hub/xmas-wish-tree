import { assetUrl } from '../config';
import { readHand, type GestureReading, type HandPose } from './read';

type Landmarker = Awaited<ReturnType<typeof import('@mediapipe/tasks-vision').HandLandmarker.createFromOptions>>;

function cameraErrorText(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (!window.isSecureContext) return '请用 HTTPS 或本机预览地址打开，才能启用摄像头。';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return '未获得摄像头权限。请在浏览器里允许摄像头，或用系统浏览器打开后重试。';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return '没有找到摄像头。';
  if (name === 'NotReadableError' || name === 'TrackStartError') return '读不到摄像头画面。请检查它是否被其他程序占用。';
  return '摄像头未能打开。可以关闭手势后重试。';
}

async function createLandmarker(delegate: 'GPU' | 'CPU'): Promise<Landmarker> {
  const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
  const files = await FilesetResolver.forVisionTasks(assetUrl('mediapipe/wasm'));
  return HandLandmarker.createFromOptions(files, {
    numHands: 1,
    runningMode: 'VIDEO',
    minHandDetectionConfidence: 0.46,
    minHandPresenceConfidence: 0.45,
    minTrackingConfidence: 0.43,
    baseOptions: { modelAssetPath: assetUrl('mediapipe/hand_landmarker.task'), delegate },
  });
}

export async function runGesture(options: {
  video: HTMLVideoElement;
  setStatus: (text: string) => void;
  onReading: (reading: GestureReading) => void;
  signal: { closed: boolean; stopTracks: () => void };
}): Promise<void> {
  const { video, signal, setStatus, onReading } = options;
  const noHand: GestureReading = { present: false, pose: null, pinched: false, yawDelta: 0 };
  if (!navigator.mediaDevices?.getUserMedia) {
    setStatus(window.isSecureContext
      ? '当前浏览器无法访问摄像头。可以用系统浏览器打开。'
      : '请用 HTTPS 或本机预览地址打开，才能启用摄像头。');
    return;
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 360 }, frameRate: { ideal: 24 } },
    });
  } catch (error) {
    if (!signal.closed) setStatus(cameraErrorText(error));
    return;
  }

  let marker: Landmarker | null = null;
  let frame = 0;
  const tracks = stream.getTracks();
  const stop = (): void => {
    signal.closed = true;
    cancelAnimationFrame(frame);
    window.removeEventListener('pagehide', stop);
    for (const track of tracks) {
      track.removeEventListener('ended', onEnded);
      track.stop();
    }
    if (video.srcObject === stream) video.srcObject = null;
    marker?.close();
    marker = null;
  };
  const onEnded = (): void => {
    stop();
    onReading(noHand);
    setStatus('摄像头已断开。可以重新打开手势。');
  };
  signal.stopTracks = stop;
  if (signal.closed) {
    stop();
    return;
  }
  window.addEventListener('pagehide', stop);
  for (const track of tracks) track.addEventListener('ended', onEnded);
  video.srcObject = stream;
  try {
    await video.play();
  } catch (error) {
    if (!signal.closed) setStatus(cameraErrorText(error));
    stop();
    return;
  }
  if (signal.closed) return;

  let delegate: 'GPU' | 'CPU' = 'CPU';
  let triedFallback = false;
  const load = async (): Promise<boolean> => {
    try {
      const result = await createLandmarker(delegate);
      if (signal.closed) {
        result.close();
        return false;
      }
      marker = result;
      return true;
    } catch {
      return false;
    }
  };
  const fail = (): void => {
    if (signal.closed) return;
    stop();
    onReading(noHand);
    setStatus('手势识别暂时不可用。可以重新打开手势。');
  };
  const waiting = '正在寻找手，请把手掌完整放进画面';
  setStatus('正在加载手势识别…');
  if (!await load() && !signal.closed) {
    triedFallback = true;
    delegate = 'GPU';
    if (!await load()) fail();
  }
  if (!marker || signal.closed) return;
  setStatus(waiting);

  let position: ReturnType<typeof readHand>['position'] = null;
  let candidate: HandPose | null = null;
  let stable: HandPose | null = null;
  let changedAt = 0;
  let lastSeen = -Infinity;
  let lastStamp = -Infinity;
  let lastVideoTime = -1;
  let status = waiting;
  const show = (text: string): void => {
    if (status === text) return;
    status = text;
    setStatus(text);
  };
  const fallback = async (): Promise<void> => {
    if (triedFallback) {
      fail();
      return;
    }
    marker?.close();
    marker = null;
    triedFallback = true;
    delegate = 'GPU';
    position = null;
    candidate = stable = null;
    lastSeen = -Infinity;
    onReading(noHand);
    show('正在重新连接手势识别…');
    if (await load()) {
      show(waiting);
      frame = requestAnimationFrame(tick);
    } else fail();
  };
  const tick = (now: number): void => {
    if (signal.closed || !marker) return;
    if (video.readyState < 2 || !video.videoWidth || !video.videoHeight || video.currentTime === lastVideoTime || now - lastStamp < 54) {
      frame = requestAnimationFrame(tick);
      return;
    }
    lastStamp = now;
    lastVideoTime = video.currentTime;
    let reading: ReturnType<typeof readHand>;
    try {
      const result = marker.detectForVideo(video, now);
      reading = readHand(result.landmarks[0], position, stable === 'pinch', result.worldLandmarks?.[0], video.videoWidth / video.videoHeight);
    } catch {
      void fallback();
      return;
    }
    position = reading.position;
    if (reading.present) {
      lastSeen = now;
      if (reading.pose !== candidate) {
        candidate = reading.pose;
        changedAt = now;
      }
      const settle = candidate === 'pinch' || stable === 'pinch' ? 55 : 85;
      if (now - changedAt >= settle) stable = candidate;
      onReading({ present: true, pose: stable, pinched: stable === 'pinch', yawDelta: reading.yawDelta });
      show(stable === 'open' ? '已识别张掌' : stable === 'fist' ? '已识别握拳' : stable === 'pinch' ? '已识别捏合' : '已看到手，保持姿势片刻');
    } else if (now - lastSeen >= 230) {
      if (lastSeen !== -Infinity) onReading(noHand);
      lastSeen = -Infinity;
      candidate = stable = null;
      show(waiting);
    }
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
}
