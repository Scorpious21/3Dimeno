// 3Dimeno Template Engine — CapCut-style .3dmt JSON templates with swappable media slots

export const DEFAULT_TEMPLATES = [
  {
    id: 'tpl-lisbon-reel',
    name: 'Morning Travel Reel',
    aspect: '9:16',
    duration: 14.0,
    captionStyle: 'Karaoke',
    effect: 'vignette',
    slots: [
      { id: 'slot-1', label: 'Opening Shot', start: 0, end: 8.4, mediaUrl: null, kind: 'video/image' },
      { id: 'slot-2', label: 'Sunset B-Roll', start: 8.4, end: 14.0, mediaUrl: null, kind: 'video/image' }
    ]
  },
  {
    id: 'tpl-beat-sync',
    name: 'Beat-Sync Cut',
    aspect: '9:16',
    duration: 10.5,
    captionStyle: 'BOLD',
    effect: 'shake',
    slots: [
      { id: 'slot-1', label: 'Intro Hook', start: 0, end: 3.5, mediaUrl: null, kind: 'video/image' },
      { id: 'slot-2', label: 'Drop Clip 1', start: 3.5, end: 7.0, mediaUrl: null, kind: 'video/image' },
      { id: 'slot-3', label: 'Outro Flash', start: 7.0, end: 10.5, mediaUrl: null, kind: 'video/image' }
    ]
  }
];

export function exportAsTemplate(projectName, timeline, captions, activeEffect) {
  // Strip all personal media URLs and expose replaceable slots
  const slots = timeline.tracks.video.map((clip, idx) => ({
    id: `slot-${idx + 1}`,
    label: clip.label || `Clip ${idx + 1}`,
    start: clip.start,
    end: clip.end,
    mediaUrl: null,
    kind: 'video/image'
  }));

  return {
    format: '3dmt',
    version: 1,
    name: projectName || 'My 3Dimeno Template',
    aspect: '9:16',
    duration: timeline.duration,
    captionStyle: captions.style,
    highlightColor: captions.highlightColor,
    effect: activeEffect,
    slots
  };
}

export function downloadTemplateJson(templateObj) {
  const blob = new Blob([JSON.stringify(templateObj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(templateObj.name || 'template').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.3dmt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
