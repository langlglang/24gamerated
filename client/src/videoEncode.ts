import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { H, W, drawFrame, totalSeconds, type VideoPuzzle } from './videoFrames.js';
import { scheduleMusic, type Ending, type MusicStyle } from './videoMusic.js';

/**
 * Builds the video frame by frame instead of recording the screen in real
 * time. Each frame is drawn at an exact time (frame n at n/30 s) and encoded
 * with WebCodecs; the music is rendered with an OfflineAudioContext. Nothing
 * depends on the tab being in front, so the timer can't freeze when the
 * browser throttles a background tab, and it runs faster than real time.
 */

const FPS = 30;
const SAMPLE_RATE = 48_000;
const VIDEO_CODEC = 'avc1.640028'; // H.264 High, level 4.0: fits 1080×1920

export function canRenderOffline(): boolean {
  return typeof VideoEncoder !== 'undefined' && typeof AudioEncoder !== 'undefined' && typeof OfflineAudioContext !== 'undefined';
}

async function audioConfig(): Promise<AudioEncoderConfig | null> {
  const config: AudioEncoderConfig = { codec: 'mp4a.40.2', sampleRate: SAMPLE_RATE, numberOfChannels: 2, bitrate: 160_000 };
  try {
    return (await AudioEncoder.isConfigSupported(config)).supported ? config : null;
  } catch {
    return null;
  }
}

export async function renderVideo(opts: {
  puzzle: VideoPuzzle;
  countdown: number;
  music: MusicStyle;
  ending: Ending;
  intro: number;
  outro: number;
  onProgress?: (fraction: number) => void;
  isCancelled?: () => boolean;
}): Promise<Blob | null> {
  const { puzzle, countdown, music, ending, intro, outro, onProgress, isCancelled } = opts;
  const total = totalSeconds(countdown);
  const frames = Math.ceil(total * FPS);

  const videoConfig: VideoEncoderConfig = {
    codec: VIDEO_CODEC,
    width: W,
    height: H,
    bitrate: 6_000_000,
    framerate: FPS,
  };
  if (!(await VideoEncoder.isConfigSupported(videoConfig)).supported) throw new Error('This browser can’t encode H.264 video.');
  const aConfig = await audioConfig();

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width: W, height: H, frameRate: FPS },
    ...(aConfig ? { audio: { codec: 'aac' as const, numberOfChannels: 2, sampleRate: SAMPLE_RATE } } : {}),
    fastStart: 'in-memory',
  });

  let failure: unknown = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => {
      failure = e;
    },
  });
  videoEncoder.configure(videoConfig);

  // Music first: rendered offline at the same timings the frames use.
  if (aConfig) {
    const offline = new OfflineAudioContext(2, Math.ceil(total * SAMPLE_RATE), SAMPLE_RATE);
    scheduleMusic(offline, offline.destination, { start: 0, intro, countdown, outro, ending, style: music });
    const rendered = await offline.startRendering();
    const audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (e) => {
        failure = e;
      },
    });
    audioEncoder.configure(aConfig);
    const block = SAMPLE_RATE / 10; // 100 ms per AudioData
    const left = rendered.getChannelData(0);
    const right = rendered.getChannelData(1);
    for (let i = 0; i < rendered.length; i += block) {
      const n = Math.min(block, rendered.length - i);
      const planar = new Float32Array(n * 2);
      planar.set(left.subarray(i, i + n), 0);
      planar.set(right.subarray(i, i + n), n);
      const data = new AudioData({
        format: 'f32-planar',
        sampleRate: SAMPLE_RATE,
        numberOfFrames: n,
        numberOfChannels: 2,
        timestamp: Math.round((i / SAMPLE_RATE) * 1e6),
        data: planar,
      });
      audioEncoder.encode(data);
      data.close();
    }
    await audioEncoder.flush();
    audioEncoder.close();
  }

  // Frames, each at its exact time.
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  await document.fonts?.ready;
  for (let i = 0; i < frames; i++) {
    if (isCancelled?.()) {
      videoEncoder.close();
      return null;
    }
    if (failure) throw failure;
    drawFrame(ctx, puzzle, countdown, Math.min(i / FPS, total));
    const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
    videoEncoder.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
    frame.close();
    // Don't run ahead of the encoder, and let the page breathe.
    while (videoEncoder.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 5));
    if (i % 15 === 0) {
      onProgress?.(i / frames);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  await videoEncoder.flush();
  videoEncoder.close();
  if (failure) throw failure;
  muxer.finalize();
  onProgress?.(1);
  return new Blob([target.buffer], { type: 'video/mp4' });
}
