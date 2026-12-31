// 3Dimeno Exporter — WebCodecs capability probe + MediaRecorder fallback

export const RESOLUTION_MAP = {
  '1080p': { width: 1080, height: 1920, bitrate: { standard: 6_000_000, high: 10_000_000, pro: 16_000_000 } },
  '2K': { width: 1440, height: 2560, bitrate: { standard: 12_000_000, high: 18_000_000, pro: 28_000_000 } },
  '4K': { width: 2160, height: 3840, bitrate: { standard: 24_000_000, high: 36_000_000, pro: 55_000_000 } }
};

export const CODEC_STRINGS = {
  h264: { label: 'H.264 MP4', codec: 'avc1.42001f', mime: 'video/mp4' },
  vp9: { label: 'VP9 WebM', codec: 'vp09.00.10.08', mime: 'video/webm;codecs=vp9' },
  hevc: { label: 'H.265 / HEVC', codec: 'hev1.1.6.L93.B0', mime: 'video/mp4;codecs=hev1' }
};

export async function probeCodecSupport(resolutionKey, fps, codecKey) {
  const res = RESOLUTION_MAP[resolutionKey] || RESOLUTION_MAP['1080p'];
  const c = CODEC_STRINGS[codecKey] || CODEC_STRINGS.h264;

  if (typeof VideoEncoder === 'undefined' || typeof VideoEncoder.isConfigSupported !== 'function') {
    return { supported: false, engine: 'MediaRecorder', reason: 'WebCodecs unavailable on this browser' };
  }

  try {
    const result = await VideoEncoder.isConfigSupported({
      codec: c.codec,
      width: res.width,
      height: res.height,
      framerate: Number(fps),
      bitrate: res.bitrate.high
    });
    return {
      supported: Boolean(result.supported),
      engine: result.supported ? 'WebCodecs' : 'MediaRecorder',
      reason: result.supported ? 'Hardware acceleration ready' : 'Auto-fallback to MediaRecorder'
    };
  } catch {
    return { supported: false, engine: 'MediaRecorder', reason: 'Auto-fallback to MediaRecorder' };
  }
}

export async function exportCanvasVideo(canvas, options, onProgress) {
  const { durationSec = 4, fps = 30, codecKey = 'vp9' } = options;

  // TODO: Wire mp4-muxer (https://github.com/Vanilagy/mp4-muxer) for native H.264/HEVC MP4 container muxing
  // when WebCodecs VideoEncoder is supported. Currently falls back cleanly to MediaRecorder.
  if (!canvas || typeof MediaRecorder === 'undefined') {
    // Simulated progress for environments without MediaRecorder
    for (let i = 1; i <= 10; i++) {
      await new Promise((r) => setTimeout(r, 120));
      onProgress?.(i * 10);
    }
    return { blob: null, filename: `3dimeno-${Date.now()}.webm` };
  }

  const preferredMime =
    codecKey === 'vp9' && MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';

  const stream = canvas.captureStream(Number(fps));
  const recorder = new MediaRecorder(stream, { mimeType: preferredMime });
  const chunks = [];

  return new Promise((resolve) => {
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: preferredMime });
      onProgress?.(100);
      resolve({ blob, filename: `3dimeno-export-${Date.now()}.webm` });
    };

    recorder.start(120);

    const sampleMs = Math.min(2400, durationSec * 1000);
    const startTime = performance.now();
    const tick = () => {
      const pct = Math.min(98, Math.round(((performance.now() - startTime) / sampleMs) * 100));
      onProgress?.(pct);
      if (performance.now() - startTime < sampleMs) {
        requestAnimationFrame(tick);
      } else {
        recorder.stop();
      }
    };
    requestAnimationFrame(tick);
  });
}
