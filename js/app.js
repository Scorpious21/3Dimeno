// 3Dimeno Main App Controller — Routing, State, Undo/Redo, Canvas Preview, Radial Dial & Modals
import { initAuth, onAuthChange, signInWithGoogle, continueAsGuest, signOutUser, getCurrentUser } from './auth.js';
import {
  createInitialTimeline,
  formatTimecode,
  formatShortDuration,
  splitClipAtPlayhead,
  deleteSelectedClip,
  buildWaveformHtml,
  PX_PER_SEC
} from './timeline.js';
import {
  createInitialCaptions,
  CAPTION_STYLES,
  HIGHLIGHT_COLORS,
  drawCaptionOnCanvas
} from './captions.js';
import { EFFECT_REGISTRY, interpolateKeyframes } from './effects.js';
import { DEFAULT_TEMPLATES, exportAsTemplate, downloadTemplateJson } from './templates.js';
import { probeCodecSupport, exportCanvasVideo } from './exporter.js';
import { checkForUpdates, applyUpdateAndReload } from './updater.js';
import { initNotifications, notifyLocal } from './notify.js';

const ONBOARD_KEY = '3dimeno_onboarded';

const DIAL_TOOLS = [
  { id: 'trim', label: 'Trim', icon: 'M6 4v16M18 4v16M2 12h4M18 12h4M10 8l4 4-4 4' },
  { id: 'templates', label: 'Templates', icon: 'M4 5a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM14 5a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1V5zM14 13a1 1 0 011-1h4a1 1 0 011 1v6a1 1 0 01-1 1h-4a1 1 0 01-1-1v-6zM4 16a1 1 0 011-1h6a1 1 0 011 1v3a1 1 0 01-1 1H5a1 1 0 01-1-1v-3z' },
  { id: 'audio', label: 'Audio', icon: 'M9 18V5l12-2v13M9 18a3 3 0 11-6 0 3 3 0 016 0zM21 16a3 3 0 11-6 0 3 3 0 016 0z' },
  { id: 'captions', label: 'Text', icon: 'M4 7V4h16v3M9 20h6M12 4v16' },
  { id: 'mic', label: 'Mic', icon: 'M12 2a3 3 0 00-3 3v7a3 3 0 006 0V5a3 3 0 00-3-3zM19 10v2a7 7 0 01-14 0v-2M12 19v3' },
  { id: 'speed', label: 'Speed', icon: 'M12 8v4l3 3M21 12a9 9 0 11-18 0 9 9 0 0118 0z' },
  { id: 'effects', label: 'Effects', icon: 'M13 2L3 14h7l-1 8 10-12h-7l1-8z' },
  { id: 'media', label: 'Media', icon: 'M4 5a1 1 0 011-1h14a1 1 0 011 1v12a1 1 0 01-1 1H5a1 1 0 01-1-1V5zm4 10l3-3 3 3 3-4 2 4' }
];

const state = {
  screen: 'splash', // splash | onboarding | auth | editor-timeline | editor-dial | editor-captions
  onboardingIndex: 0,
  playing: false,
  lastFrameTs: 0,
  activeTool: 'trim',
  activeEffect: 'none',
  exportConfig: { resolution: '1080p', fps: 30, quality: 'high', codec: 'h264' },
  timeline: createInitialTimeline(),
  captions: createInitialCaptions(),
  history: [],
  future: [],
  keyframes: [
    { t: 0, scale: 1.0, x: 0, y: 0, rotation: 0, opacity: 1, easing: 'easeOut' },
    { t: 7, scale: 1.08, x: 0, y: -4, rotation: 0, opacity: 1, easing: 'easeInOut' },
    { t: 14, scale: 1.0, x: 0, y: 0, rotation: 0, opacity: 1, easing: 'easeOut' }
  ],
  dialIndex: 0,
  dialAngle: 0,
  importedVideoEl: null
};

const $ = (id) => document.getElementById(id);

function showScreen(name) {
  state.screen = name;
  document.querySelectorAll('.app-screen').forEach((el) => el.classList.remove('active'));
  const target = $(`screen-${name}`);
  if (target) target.classList.add('active');
  renderPreviewFrame();
}

function pushUndo() {
  state.history.push(JSON.stringify({
    timeline: state.timeline,
    captions: state.captions,
    activeEffect: state.activeEffect
  }));
  if (state.history.length > 25) state.history.shift();
  state.future = [];
  updateUndoRedoButtons();
}

function undo() {
  if (!state.history.length) return;
  state.future.push(JSON.stringify({
    timeline: state.timeline,
    captions: state.captions,
    activeEffect: state.activeEffect
  }));
  const prev = JSON.parse(state.history.pop());
  state.timeline = prev.timeline;
  state.captions = prev.captions;
  state.activeEffect = prev.activeEffect;
  syncAllViews();
}

function redo() {
  if (!state.future.length) return;
  state.history.push(JSON.stringify({
    timeline: state.timeline,
    captions: state.captions,
    activeEffect: state.activeEffect
  }));
  const next = JSON.parse(state.future.pop());
  state.timeline = next.timeline;
  state.captions = next.captions;
  state.activeEffect = next.activeEffect;
  syncAllViews();
}

function updateUndoRedoButtons() {
  const u = $('btn-undo');
  const r = $('btn-redo');
  if (u) u.style.opacity = state.history.length ? '1' : '0.35';
  if (r) r.style.opacity = state.future.length ? '1' : '0.35';
}

/* ---------- 9:16 Live Canvas Preview ---------- */
function drawSceneToCanvas(canvas) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const t = state.timeline.playhead;

  ctx.save();
  ctx.clearRect(0, 0, w, h);

  const kf = interpolateKeyframes(state.keyframes, t);
  const effect = EFFECT_REGISTRY[state.activeEffect] || EFFECT_REGISTRY.none;

  let shakeX = 0;
  let shakeY = 0;
  if (effect.transform) {
    const tr = effect.transform(t, effect.intensity || 5);
    shakeX = tr.dx;
    shakeY = tr.dy;
  }

  ctx.globalAlpha = kf.opacity ?? 1;
  ctx.translate(w / 2 + kf.x + shakeX, h / 2 + kf.y + shakeY);
  ctx.scale(kf.scale ?? 1, kf.scale ?? 1);
  ctx.rotate(((kf.rotation ?? 0) * Math.PI) / 180);
  ctx.translate(-w / 2, -h / 2);

  if (effect.filterCss) {
    ctx.filter = effect.filterCss;
  }

  if (state.importedVideoEl && state.importedVideoEl.readyState >= 2) {
    const vw = state.importedVideoEl.videoWidth || w;
    const vh = state.importedVideoEl.videoHeight || h;
    const scale = Math.max(w / vw, h / vh);
    const dw = vw * scale;
    const dh = vh * scale;
    ctx.drawImage(state.importedVideoEl, (w - dw) / 2, (h - dh) / 2, dw, dh);
  } else {
    // Rich animated river-valley procedural preview matching the reference aesthetic
    const isSecondClip = t >= 8.4;
    const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
    if (isSecondClip) {
      skyGrad.addColorStop(0, '#1e1b2e');
      skyGrad.addColorStop(0.45, '#9a4332');
      skyGrad.addColorStop(1, '#1c1917');
    } else {
      skyGrad.addColorStop(0, '#1f2937');
      skyGrad.addColorStop(0.32, '#475569');
      skyGrad.addColorStop(0.65, '#1e3a2f');
      skyGrad.addColorStop(1, '#0c1f1a');
    }
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h);

    // Distant ridge silhouette
    ctx.fillStyle = isSecondClip ? 'rgba(30,20,28,0.85)' : 'rgba(20,42,34,0.88)';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.42);
    ctx.quadraticCurveTo(w * 0.25, h * 0.26, w * 0.52, h * 0.46);
    ctx.quadraticCurveTo(w * 0.78, h * 0.28, w, h * 0.40);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Flowing river highlight
    const shift = Math.sin(t * 1.4) * 6;
    const riverGrad = ctx.createLinearGradient(0, h * 0.46, 0, h);
    riverGrad.addColorStop(0, isSecondClip ? 'rgba(251,191,36,0.55)' : 'rgba(203,213,225,0.62)');
    riverGrad.addColorStop(1, isSecondClip ? 'rgba(249,115,22,0.18)' : 'rgba(56,189,248,0.22)');
    ctx.fillStyle = riverGrad;
    ctx.beginPath();
    ctx.moveTo(w * 0.46, h * 0.47);
    ctx.bezierCurveTo(w * 0.62 + shift, h * 0.62, w * 0.28 - shift, h * 0.78, w * 0.56, h);
    ctx.lineTo(w * 0.34, h);
    ctx.bezierCurveTo(w * 0.18 - shift, h * 0.76, w * 0.52 + shift, h * 0.62, w * 0.41, h * 0.47);
    ctx.closePath();
    ctx.fill();

    // Soft mist glow
    const mist = ctx.createRadialGradient(w * 0.5, h * 0.34, 8, w * 0.5, h * 0.34, w * 0.55);
    mist.addColorStop(0, isSecondClip ? 'rgba(251,146,60,0.22)' : 'rgba(226,232,240,0.22)');
    mist.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, 0, w, h);
  }

  ctx.filter = 'none';
  ctx.restore();

  // Apply active plugin effect overlay
  if (effect.apply) {
    effect.apply(ctx, w, h, t);
  }

  // Draw title or active caption overlay
  if (state.screen === 'editor-captions') {
    drawCaptionOnCanvas(ctx, w, h, state.captions, t);
  } else if (state.captions.titleText) {
    ctx.save();
    ctx.font = '700 20px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.72)';
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(state.captions.titleText, w / 2, state.screen === 'editor-dial' ? h * 0.28 : h * 0.74);
    ctx.restore();
  }
}

function renderPreviewFrame() {
  drawSceneToCanvas($('canvas-timeline'));
  drawSceneToCanvas($('canvas-dial'));
  drawSceneToCanvas($('canvas-captions'));

  const tcText = `${formatTimecode(state.timeline.playhead)} / ${formatTimecode(state.timeline.duration)}`;
  ['timecode-timeline', 'timecode-dial'].forEach((id) => {
    const el = $(id);
    if (el) el.textContent = tcText;
  });
  ['dur-timeline', 'dur-captions'].forEach((id) => {
    const el = $(id);
    if (el) el.textContent = formatShortDuration(state.timeline.duration);
  });

  const badge = $('badge-res');
  if (badge) badge.textContent = `${state.exportConfig.resolution} · ${state.exportConfig.fps}fps`;

  const playheadPx = state.timeline.playhead * PX_PER_SEC;
  const ph = $('timeline-playhead');
  if (ph) ph.style.left = `${playheadPx}px`;
}

function startPlaybackLoop() {
  state.lastFrameTs = performance.now();
  const step = (now) => {
    if (state.playing) {
      const dt = ((now - state.lastFrameTs) / 1000) * state.timeline.speed;
      state.timeline.playhead += dt;
      if (state.timeline.playhead >= state.timeline.duration) {
        state.timeline.playhead = 0;
      }
      if (state.importedVideoEl && !state.importedVideoEl.paused) {
        // Keep synced gently
      }
      renderPreviewFrame();
    }
    state.lastFrameTs = now;
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ---------- Timeline Renderer ---------- */
function renderTimeline() {
  const widthPx = Math.max(360, state.timeline.duration * PX_PER_SEC + 80);
  const inner = $('timeline-inner');
  if (!inner) return;
  inner.style.width = `${widthPx}px`;

  // Ruler
  const ruler = $('timeline-ruler');
  let rulerHtml = '';
  for (let s = 0; s <= Math.ceil(state.timeline.duration); s += 4) {
    rulerHtml += `<span class="absolute top-0 text-[10px] text-zinc-500 font-mono-tabular" style="left:${s * PX_PER_SEC}px">${formatShortDuration(s)}</span>`;
  }
  ruler.innerHTML = rulerHtml;

  // Video track
  const vidLane = $('track-video');
  vidLane.innerHTML =
    state.timeline.tracks.video
      .map((c) => {
        const left = c.start * PX_PER_SEC;
        const w = Math.max(32, (c.end - c.start) * PX_PER_SEC);
        const sel = state.timeline.selectedClipId === c.id ? 'selected' : '';
        return `<div class="track-clip ${sel}" data-clip-id="${c.id}" style="left:${left}px;width:${w}px;background:${c.gradient}">
          <span class="absolute bottom-1 left-2 text-[9px] font-medium text-white/90 drop-shadow truncate max-w-[80%]">${c.label}</span>
          <span class="clip-trim-handle left"></span>
          <span class="clip-trim-handle right"></span>
        </div>`;
      })
      .join('') +
    `<button id="btn-add-clip" class="absolute top-[3px] bottom-[3px] w-9 rounded-lg border border-dashed border-zinc-600 bg-zinc-900/80 text-zinc-300 flex items-center justify-center text-base" style="left:${state.timeline.duration * PX_PER_SEC + 6}px" title="Add Video">+</button>`;

  // Text track
  const txtLane = $('track-text');
  txtLane.innerHTML = state.timeline.tracks.text
    .map((c) => {
      const left = c.start * PX_PER_SEC;
      const w = Math.max(40, (c.end - c.start) * PX_PER_SEC);
      const sel = state.timeline.selectedClipId === c.id ? 'selected' : '';
      return `<div class="track-clip ${sel} flex items-center px-2 bg-slate-800/90 border-sky-400/40" data-clip-id="${c.id}" style="left:${left}px;width:${w}px">
        <span class="text-[10px] font-medium text-sky-200 truncate">${c.label}</span>
      </div>`;
    })
    .join('');

  // Music track
  const musLane = $('track-music');
  musLane.innerHTML = state.timeline.tracks.music
    .map((c) => {
      const left = c.start * PX_PER_SEC;
      const w = Math.max(40, (c.end - c.start) * PX_PER_SEC);
      return `<div class="track-clip bg-violet-950/70 border-violet-500/40" data-clip-id="${c.id}" style="left:${left}px;width:${w}px">
        ${buildWaveformHtml(Math.max(12, Math.floor(w / 9)))}
      </div>`;
    })
    .join('');

  // Clip selection listeners
  inner.querySelectorAll('[data-clip-id]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      state.timeline.selectedClipId = el.dataset.clipId;
      renderTimeline();
    });
  });

  $('btn-add-clip')?.addEventListener('click', (e) => {
    e.stopPropagation();
    $('input-media-file')?.click();
  });

  renderPreviewFrame();
}

/* ---------- Radial Dial ---------- */
function renderRadialDial() {
  const ring = $('radial-ring');
  if (!ring) return;
  const count = DIAL_TOOLS.length;
  const radius = 98;
  const cx = 132;
  const cy = 132;

  ring.innerHTML = DIAL_TOOLS.map((tool, i) => {
    const angleDeg = (i * 360) / count - 90;
    const rad = (angleDeg * Math.PI) / 180;
    const x = cx + Math.cos(rad) * radius;
    const y = cy + Math.sin(rad) * radius;
    const isActive = i === state.dialIndex;
    return `<button class="dial-node ${isActive ? 'active' : ''}" data-dial-index="${i}" style="left:${x}px;top:${y}px;transform:rotate(${-state.dialAngle}deg)" title="${tool.label}">
      <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="${tool.icon}"/></svg>
    </button>`;
  }).join('');

  ring.style.transform = `rotate(${state.dialAngle}deg)`;
  const activeTool = DIAL_TOOLS[state.dialIndex];
  const hubLabel = $('dial-hub-label');
  if (hubLabel && activeTool) hubLabel.textContent = activeTool.label;

  ring.querySelectorAll('[data-dial-index]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.dialIndex);
      state.dialIndex = idx;
      state.dialAngle = -(idx * (360 / count));
      renderRadialDial();

      const tool = DIAL_TOOLS[idx];
      if (tool.id === 'captions') showScreen('editor-captions');
      else if (tool.id === 'templates') openModal('modal-templates');
      else if (tool.id === 'effects') openModal('modal-effects');
      else if (tool.id === 'media') $('input-media-file')?.click();
    });
  });
}

function attachRadialDrag() {
  const wrap = $('radial-wrap');
  const ring = $('radial-ring');
  if (!wrap || !ring) return;

  let dragging = false;
  let startAngle = 0;
  let baseAngle = 0;

  const getPointerAngle = (e) => {
    const rect = wrap.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return (Math.atan2(clientY - cy, clientX - cx) * 180) / Math.PI;
  };

  const onDown = (e) => {
    if (e.target.closest('.dial-node')) return;
    dragging = true;
    ring.classList.add('dragging');
    startAngle = getPointerAngle(e);
    baseAngle = state.dialAngle;
  };

  const onMove = (e) => {
    if (!dragging) return;
    const delta = getPointerAngle(e) - startAngle;
    state.dialAngle = baseAngle + delta;
    ring.style.transform = `rotate(${state.dialAngle}deg)`;
    const step = 360 / DIAL_TOOLS.length;
    const normalized = ((-state.dialAngle % 360) + 360) % 360;
    const newIdx = Math.round(normalized / step) % DIAL_TOOLS.length;
    if (newIdx !== state.dialIndex) {
      state.dialIndex = newIdx;
      const hubLabel = $('dial-hub-label');
      if (hubLabel) hubLabel.textContent = DIAL_TOOLS[newIdx].label;
      ring.querySelectorAll('.dial-node').forEach((n, i) => {
        n.classList.toggle('active', i === newIdx);
      });
    }
  };

  const onUp = () => {
    if (!dragging) return;
    dragging = false;
    ring.classList.remove('dragging');
    const step = 360 / DIAL_TOOLS.length;
    state.dialAngle = -(state.dialIndex * step);
    renderRadialDial();
  };

  wrap.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
}

/* ---------- Captions View Renderer ---------- */
function renderCaptionsView() {
  const toggle = $('toggle-auto-captions');
  if (toggle) toggle.classList.toggle('on', state.captions.enabled);

  const list = $('captions-list');
  if (list) {
    list.innerHTML = state.captions.rows
      .map((row) => {
        const wordsHtml = row.text
          .split(/\s+/)
          .map((word, wIdx) => {
            const hl = row.highlightWord && word.toLowerCase().includes(row.highlightWord.toLowerCase());
            return `<span class="caption-word ${hl ? 'highlighted' : ''}" data-row-id="${row.id}" data-word-idx="${wIdx}">${word}</span>`;
          })
          .join(' ');
        return `<div class="flex items-start gap-3 py-2.5 border-b border-zinc-800/80">
          <span class="text-[11px] text-zinc-500 font-mono-tabular pt-0.5 shrink-0">${formatTimecode(row.time)}</span>
          <div class="text-[13.5px] leading-relaxed text-zinc-200">${wordsHtml}</div>
        </div>`;
      })
      .join('');

    list.querySelectorAll('.caption-word').forEach((el) => {
      el.addEventListener('click', () => {
        const row = state.captions.rows.find((r) => r.id === el.dataset.rowId);
        if (!row) return;
        const words = row.text.split(/\s+/);
        const idx = Number(el.dataset.wordIdx);
        const updated = window.prompt('Edit word:', words[idx]);
        if (updated !== null && updated.trim()) {
          pushUndo();
          words[idx] = updated.trim();
          row.text = words.join(' ');
          renderCaptionsView();
          renderPreviewFrame();
        }
      });
    });
  }

  const styleRow = $('caption-styles');
  if (styleRow) {
    styleRow.innerHTML = CAPTION_STYLES.map(
      (s) => `<button class="style-chip ${state.captions.style === s ? 'active' : ''}" data-style="${s}">${s}</button>`
    ).join('');
    styleRow.querySelectorAll('[data-style]').forEach((btn) => {
      btn.addEventListener('click', () => {
        pushUndo();
        state.captions.style = btn.dataset.style;
        renderCaptionsView();
        renderPreviewFrame();
      });
    });
  }

  const swatchRow = $('caption-swatches');
  if (swatchRow) {
    swatchRow.innerHTML = HIGHLIGHT_COLORS.map(
      (c) => `<button class="color-swatch ${state.captions.highlightColor === c.value ? 'active' : ''}" style="background:${c.value}" data-color="${c.value}" title="${c.name}"></button>`
    ).join('');
    swatchRow.querySelectorAll('[data-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.captions.highlightColor = btn.dataset.color;
        renderCaptionsView();
        renderPreviewFrame();
      });
    });
  }
}

/* ---------- Modals ---------- */
function openModal(id) {
  $(id)?.classList.add('open');
  if (id === 'modal-export') updateCodecBadge();
  if (id === 'modal-effects') renderEffectsModal();
  if (id === 'modal-templates') renderTemplatesModal();
}

function closeModal(id) {
  $(id)?.classList.remove('open');
}

async function updateCodecBadge() {
  const badge = $('export-codec-status');
  if (!badge) return;
  badge.textContent = 'Probing hardware encoder...';
  const result = await probeCodecSupport(
    state.exportConfig.resolution,
    state.exportConfig.fps,
    state.exportConfig.codec
  );
  badge.innerHTML = result.supported
    ? `<span class="text-emerald-400">● WebCodecs</span> · ${result.reason}`
    : `<span class="text-amber-400">● MediaRecorder</span> · ${result.reason}`;
}

function renderEffectsModal() {
  const grid = $('effects-grid');
  if (!grid) return;
  grid.innerHTML = Object.values(EFFECT_REGISTRY)
    .map((ef) => {
      const active = state.activeEffect === ef.id;
      return `<button class="p-3 rounded-xl border text-left transition ${
        active ? 'border-emerald-500 bg-emerald-500/15 text-white' : 'border-zinc-800 bg-zinc-900 text-zinc-300'
      }" data-effect="${ef.id}">
        <div class="text-xs font-semibold">${ef.label}</div>
        <div class="text-[10px] text-zinc-500 mt-0.5">${ef.id === 'none' ? 'Clean' : 'Plugin FX'}</div>
      </button>`;
    })
    .join('');
  grid.querySelectorAll('[data-effect]').forEach((btn) => {
    btn.addEventListener('click', () => {
      pushUndo();
      state.activeEffect = btn.dataset.effect;
      renderEffectsModal();
      renderPreviewFrame();
    });
  });
}

function renderTemplatesModal() {
  const list = $('templates-list');
  if (!list) return;
  list.innerHTML = DEFAULT_TEMPLATES.map(
    (tpl) => `<div class="p-3.5 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-between gap-3">
      <div>
        <div class="text-sm font-semibold text-white">${tpl.name}</div>
        <div class="text-[11px] text-zinc-400">${tpl.slots.length} swappable slots · ${tpl.duration}s · ${tpl.captionStyle}</div>
      </div>
      <button class="px-3.5 py-2 rounded-full bg-emerald-500 text-zinc-950 text-xs font-bold shrink-0" data-use-tpl="${tpl.id}">Use</button>
    </div>`
  ).join('');
  list.querySelectorAll('[data-use-tpl]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tpl = DEFAULT_TEMPLATES.find((t) => t.id === btn.dataset.useTpl);
      if (!tpl) return;
      pushUndo();
      state.captions.style = tpl.captionStyle;
      state.activeEffect = tpl.effect || 'none';
      state.timeline.duration = tpl.duration;
      state.timeline.tracks.video = tpl.slots.map((slot, i) => ({
        id: `vid-tpl-${i}`,
        label: `[Slot] ${slot.label}`,
        start: slot.start,
        end: slot.end,
        gradient: i % 2 === 0
          ? 'linear-gradient(135deg, #1f3d2e 0%, #3e6b5c 100%)'
          : 'linear-gradient(135deg, #27272a 0%, #3f3f46 100%)',
        mediaUrl: null
      }));
      closeModal('modal-templates');
      syncAllViews();
    });
  });
}

function renderUserAvatar(user) {
  const avatarBtn = $('btn-user-avatar');
  if (!avatarBtn) return;
  if (!user) {
    avatarBtn.innerHTML = 'G';
    return;
  }
  if (user.photoURL) {
    avatarBtn.innerHTML = `<img src="${user.photoURL}" alt="" class="w-7 h-7 rounded-full object-cover" />`;
  } else {
    const initial = (user.displayName || 'C').charAt(0).toUpperCase();
    avatarBtn.innerHTML = `<span class="text-xs font-bold text-emerald-300">${initial}</span>`;
  }
}

function syncAllViews() {
  renderTimeline();
  renderRadialDial();
  renderCaptionsView();
  renderPreviewFrame();
  updateUndoRedoButtons();
}

/* ---------- Boot Sequence ---------- */
async function boot() {
  // Register Service Worker
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  // Splash progress animation (≤ 1.2s total)
  const bar = $('splash-progress');
  const status = $('splash-status');
  const setProgress = (pct, text) => {
    if (bar) bar.style.width = `${pct}%`;
    if (status) status.textContent = text;
  };

  setProgress(28, 'Loading engine...');
  const [user, updateInfo] = await Promise.all([
    initAuth(),
    checkForUpdates(),
    initNotifications(),
    new Promise((r) => setTimeout(r, 420))
  ]);

  setProgress(74, 'Checking updates...');
  await new Promise((r) => setTimeout(r, 260));
  setProgress(100, 'Ready');

  if (updateInfo?.updateAvailable) {
    const toast = $('ota-toast');
    if (toast) {
      toast.classList.add('show');
      toast.addEventListener('click', () => applyUpdateAndReload());
      notifyLocal('3Dimeno Update Ready', `Version ${updateInfo.latestVersion} is available.`);
    }
  }

  onAuthChange(renderUserAvatar);
  renderUserAvatar(user);
  syncAllViews();
  attachRadialDrag();
  startPlaybackLoop();

  await new Promise((r) => setTimeout(r, 200));

  const onboarded = localStorage.getItem(ONBOARD_KEY) === 'true';
  if (!onboarded) {
    showScreen('onboarding');
  } else if (!user) {
    showScreen('auth');
  } else {
    showScreen('editor-timeline');
  }
}

/* ---------- Event Wiring ---------- */
function bindEvents() {
  // Onboarding
  const updateOnboardingSlide = (idx) => {
    state.onboardingIndex = Math.max(0, Math.min(2, idx));
    const track = $('onboarding-track');
    if (track) track.style.transform = `translateX(-${state.onboardingIndex * 33.3333}%)`;
    document.querySelectorAll('.dot-indicator').forEach((d, i) => d.classList.toggle('active', i === state.onboardingIndex));
    const cta = $('btn-onboarding-next');
    if (cta) cta.textContent = state.onboardingIndex === 2 ? 'Get Started' : 'Next';
  };

  $('btn-onboarding-skip')?.addEventListener('click', () => {
    localStorage.setItem(ONBOARD_KEY, 'true');
    showScreen('auth');
  });

  $('btn-onboarding-next')?.addEventListener('click', () => {
    if (state.onboardingIndex < 2) {
      updateOnboardingSlide(state.onboardingIndex + 1);
    } else {
      localStorage.setItem(ONBOARD_KEY, 'true');
      showScreen('auth');
    }
  });

  // Auth
  $('btn-google-signin')?.addEventListener('click', async () => {
    await signInWithGoogle();
    showScreen('editor-timeline');
  });
  $('btn-guest-signin')?.addEventListener('click', () => {
    continueAsGuest();
    showScreen('editor-timeline');
  });

  // User avatar / profile modal
  $('btn-user-avatar')?.addEventListener('click', () => {
    const u = getCurrentUser();
    const info = $('profile-user-info');
    if (info) {
      info.innerHTML = u
        ? `<div class="text-sm font-semibold text-white">${u.displayName}</div><div class="text-xs text-zinc-400">${u.email}</div>`
        : `<div class="text-sm font-semibold text-white">Not signed in</div>`;
    }
    openModal('modal-profile');
  });

  $('btn-signout')?.addEventListener('click', async () => {
    await signOutUser();
    closeModal('modal-profile');
    showScreen('auth');
  });

  // Editor header & view switching
  $('btn-undo')?.addEventListener('click', undo);
  $('btn-redo')?.addEventListener('click', redo);
  $('btn-open-export')?.addEventListener('click', () => openModal('modal-export'));
  $('btn-open-export-dial')?.addEventListener('click', () => openModal('modal-export'));
  $('btn-expand-dial')?.addEventListener('click', () => showScreen('editor-dial'));
  $('btn-dial-back')?.addEventListener('click', () => showScreen('editor-timeline'));
  $('btn-captions-cancel')?.addEventListener('click', () => showScreen('editor-timeline'));
  $('btn-captions-done')?.addEventListener('click', () => showScreen('editor-timeline'));

  // Play / Pause
  const togglePlay = () => {
    state.playing = !state.playing;
    const icon = $('play-icon');
    if (icon) {
      icon.innerHTML = state.playing
        ? '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>'
        : '<path d="M8 5.14v14l11-7-11-7z"/>';
    }
  };
  $('btn-play')?.addEventListener('click', togglePlay);

  // Timeline scrubbing
  const vp = $('timeline-viewport');
  vp?.addEventListener('click', (e) => {
    const rect = $('timeline-inner').getBoundingClientRect();
    const x = Math.max(0, e.clientX - rect.left);
    state.timeline.playhead = Math.min(state.timeline.duration, Number((x / PX_PER_SEC).toFixed(2)));
    renderPreviewFrame();
  });

  // Bottom toolbar
  document.querySelectorAll('[data-tool]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tool = btn.dataset.tool;
      state.activeTool = tool;
      document.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('text-emerald-400', b.dataset.tool === tool));
      if (tool === 'trim') {
        pushUndo();
        if (!splitClipAtPlayhead(state.timeline)) {
          deleteSelectedClip(state.timeline);
        }
        renderTimeline();
      } else if (tool === 'text') {
        showScreen('editor-captions');
      } else if (tool === 'effects' || tool === 'filters') {
        openModal('modal-effects');
      } else if (tool === 'audio') {
        openModal('modal-templates');
      } else if (tool === 'speed') {
        const speeds = [0.5, 1, 1.5, 2, 4];
        const nextIdx = (speeds.indexOf(state.timeline.speed) + 1) % speeds.length;
        state.timeline.speed = speeds[nextIdx];
        btn.querySelector('span').textContent = `${state.timeline.speed}x`;
      }
    });
  });

  // Captions mode toggle
  $('btn-mode-title')?.addEventListener('click', () => {
    state.captions.mode = 'title';
    $('btn-mode-title').classList.add('bg-zinc-700', 'text-white');
    $('btn-mode-captions').classList.remove('bg-zinc-700', 'text-white');
    renderPreviewFrame();
  });
  $('btn-mode-captions')?.addEventListener('click', () => {
    state.captions.mode = 'captions';
    $('btn-mode-captions').classList.add('bg-zinc-700', 'text-white');
    $('btn-mode-title').classList.remove('bg-zinc-700', 'text-white');
    renderPreviewFrame();
  });
  $('toggle-auto-captions')?.addEventListener('click', () => {
    state.captions.enabled = !state.captions.enabled;
    renderCaptionsView();
    renderPreviewFrame();
  });

  // Local media import
  $('input-media-file')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    if (file.type.startsWith('video/')) {
      const video = document.createElement('video');
      video.src = url;
      video.muted = true;
      video.playsInline = true;
      video.addEventListener('loadeddata', () => {
        state.importedVideoEl = video;
        pushUndo();
        state.timeline.tracks.video[0].label = file.name.slice(0, 18);
        state.timeline.tracks.video[0].mediaUrl = url;
        renderTimeline();
      });
      video.load();
    }
  });

  // Save as .3dmt Template
  $('btn-save-template')?.addEventListener('click', () => {
    const tpl = exportAsTemplate('3Dimeno Custom Template', state.timeline, state.captions, state.activeEffect);
    downloadTemplateJson(tpl);
  });

  // Export modal option buttons
  document.querySelectorAll('[data-exp-res]').forEach((b) => {
    b.addEventListener('click', () => {
      state.exportConfig.resolution = b.dataset.expRes;
      document.querySelectorAll('[data-exp-res]').forEach((x) => x.classList.toggle('active', x === b));
      updateCodecBadge();
    });
  });
  document.querySelectorAll('[data-exp-fps]').forEach((b) => {
    b.addEventListener('click', () => {
      state.exportConfig.fps = Number(b.dataset.expFps);
      document.querySelectorAll('[data-exp-fps]').forEach((x) => x.classList.toggle('active', x === b));
      updateCodecBadge();
    });
  });
  document.querySelectorAll('[data-exp-codec]').forEach((b) => {
    b.addEventListener('click', () => {
      state.exportConfig.codec = b.dataset.expCodec;
      document.querySelectorAll('[data-exp-codec]').forEach((x) => x.classList.toggle('active', x === b));
      updateCodecBadge();
    });
  });

  $('btn-start-export')?.addEventListener('click', async () => {
    const progWrap = $('export-progress-wrap');
    const progBar = $('export-progress-bar');
    const progTxt = $('export-progress-text');
    progWrap?.classList.remove('hidden');

    const { blob, filename } = await exportCanvasVideo(
      $('canvas-timeline'),
      state.exportConfig,
      (pct) => {
        if (progBar) progBar.style.width = `${pct}%`;
        if (progTxt) progTxt.textContent = `Rendering ${pct}%`;
      }
    );

    if (blob) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    }

    if (progTxt) progTxt.textContent = 'Export Finished ✓';
    notifyLocal('Export Finished', `${state.exportConfig.resolution} ${state.exportConfig.fps}fps saved.`);
    setTimeout(() => {
      progWrap?.classList.add('hidden');
      closeModal('modal-export');
    }, 900);
  });

  // Close modals on backdrop click
  document.querySelectorAll('.modal-backdrop').forEach((bd) => {
    bd.addEventListener('click', (e) => {
      if (e.target === bd) bd.classList.remove('open');
    });
  });
}

document.addEventListener('DOMContentLoaded', () => {
  bindEvents();
  boot();
});
