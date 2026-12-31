// 3Dimeno Timeline Engine — Multi-track state, drag-to-trim, split, speed 0.25x-4x

export const PX_PER_SEC = 44;

export function createInitialTimeline() {
  return {
    duration: 14.0,
    playhead: 6.2,
    speed: 1.0,
    selectedClipId: 'vid-1',
    tracks: {
      video: [
        {
          id: 'vid-1',
          label: 'River Valley',
          start: 0,
          end: 8.4,
          gradient: 'linear-gradient(135deg, #1f3d2e 0%, #3e6b5c 48%, #c27848 100%)',
          mediaUrl: null,
          mediaType: 'procedural'
        },
        {
          id: 'vid-2',
          label: 'Sunset Ridge',
          start: 8.4,
          end: 14.0,
          gradient: 'linear-gradient(135deg, #2d1b3d 0%, #b34d38 58%, #f59e0b 100%)',
          mediaUrl: null,
          mediaType: 'procedural'
        }
      ],
      text: [
        {
          id: 'txt-1',
          label: 'Sunday in Lisbon',
          start: 2.0,
          end: 8.2
        }
      ],
      music: [
        {
          id: 'mus-1',
          label: 'Lo-Fi Morning.mp3',
          start: 0,
          end: 14.0,
          mediaUrl: null
        }
      ],
      voice: []
    }
  };
}

export function formatTimecode(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const mins = Math.floor(s / 60);
  const rem = (s % 60).toFixed(1).padStart(4, '0');
  return `${mins}:${rem}`;
}

export function formatShortDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const mins = Math.floor(s / 60);
  const rem = String(s % 60).padStart(2, '0');
  return `${mins}:${rem}`;
}

export function splitClipAtPlayhead(timeline) {
  const t = timeline.playhead;
  const video = timeline.tracks.video;
  const idx = video.findIndex((c) => t > c.start + 0.3 && t < c.end - 0.3);
  if (idx === -1) return false;

  const clip = video[idx];
  const left = { ...clip, end: Number(t.toFixed(2)) };
  const right = {
    ...clip,
    id: `vid-${Date.now().toString(36)}`,
    label: `${clip.label} (2)`,
    start: Number(t.toFixed(2))
  };
  video.splice(idx, 1, left, right);
  timeline.selectedClipId = right.id;
  return true;
}

export function deleteSelectedClip(timeline) {
  const id = timeline.selectedClipId;
  if (!id) return false;

  for (const trackName of ['video', 'text', 'music', 'voice']) {
    const arr = timeline.tracks[trackName];
    const idx = arr.findIndex((c) => c.id === id);
    if (idx !== -1) {
      if (trackName === 'video' && arr.length <= 1) return false;
      arr.splice(idx, 1);
      timeline.selectedClipId = timeline.tracks.video[0]?.id || null;
      recalcDuration(timeline);
      return true;
    }
  }
  return false;
}

export function recalcDuration(timeline) {
  const maxEnd = Math.max(
    4,
    ...timeline.tracks.video.map((c) => c.end),
    ...timeline.tracks.text.map((c) => c.end),
    ...timeline.tracks.music.map((c) => c.end)
  );
  timeline.duration = Number(maxEnd.toFixed(1));
  if (timeline.playhead > timeline.duration) {
    timeline.playhead = timeline.duration;
  }
}

export function buildWaveformHtml(count = 42) {
  let html = '<div class="waveform-strip">';
  for (let i = 0; i < count; i++) {
    const h = 24 + Math.abs(Math.sin(i * 0.72) * 56 + Math.cos(i * 1.9) * 18);
    html += `<span class="waveform-bar" style="height:${Math.min(92, h).toFixed(0)}%"></span>`;
  }
  html += '</div>';
  return html;
}
