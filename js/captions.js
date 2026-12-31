// 3Dimeno Captions Engine — Editable timestamped captions + Karaoke/Classic/BOLD/Neon styles

export const CAPTION_STYLES = ['Karaoke', 'Classic', 'BOLD', 'Neon'];

export const HIGHLIGHT_COLORS = [
  { name: 'Emerald', value: '#22C55E' },
  { name: 'White', value: '#FFFFFF' },
  { name: 'Yellow', value: '#FACC15' },
  { name: 'Pink', value: '#EC4899' },
  { name: 'Blue', value: '#3B82F6' },
  { name: 'Cyan', value: '#2DD4BF' }
];

export function createInitialCaptions() {
  return {
    enabled: true,
    mode: 'captions', // 'title' | 'captions'
    titleText: 'Sunday in Lisbon',
    style: 'Karaoke',
    highlightColor: '#22C55E',
    rows: [
      { id: 'cap-1', time: 0.4, end: 3.7, text: "okay so it's Sunday morning in Lisbon" },
      { id: 'cap-2', time: 3.8, end: 6.0, text: 'we found this tiny bakery', highlightWord: 'tiny' },
      { id: 'cap-3', time: 6.1, end: 9.7, text: 'and honestly the pastel de nata here', highlightWord: 'pastel' },
      { id: 'cap-4', time: 9.8, end: 13.8, text: "is the best thing I've eaten all year" }
    ]
  };
}

export function getActiveCaptionRow(captions, playhead) {
  if (!captions.enabled || !captions.rows.length) return null;
  return (
    captions.rows.find((r) => playhead >= r.time && playhead <= r.end) ||
    captions.rows[1] ||
    captions.rows[0]
  );
}

export function drawCaptionOnCanvas(ctx, w, h, captions, playhead) {
  if (captions.mode === 'title' && captions.titleText) {
    ctx.save();
    ctx.font = '700 22px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(captions.titleText, w / 2, h * 0.24);
    ctx.restore();
    return;
  }

  if (!captions.enabled) return;
  const row = getActiveCaptionRow(captions, playhead);
  if (!row) return;

  const words = row.text.split(/\s+/).filter(Boolean);
  if (!words.length) return;

  // Estimate active word index based on playhead progress inside the row
  const progress = Math.max(0, Math.min(0.999, (playhead - row.time) / Math.max(0.1, row.end - row.time)));
  const activeIdx = Math.floor(progress * words.length);

  ctx.save();
  const y = h * 0.72;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  if (captions.style === 'BOLD') {
    ctx.font = '900 18px Inter, system-ui, sans-serif';
  } else if (captions.style === 'Classic') {
    ctx.font = '600 15px Georgia, serif';
  } else if (captions.style === 'Neon') {
    ctx.font = '800 16px Inter, system-ui, sans-serif';
  } else {
    ctx.font = '700 16px Inter, system-ui, sans-serif';
  }

  // Wrap into up to 2 lines cleanly
  const maxWidth = w * 0.84;
  const lines = [];
  let line = [];
  let lineWidth = 0;

  words.forEach((word, idx) => {
    const ww = ctx.measureText(word + ' ').width;
    if (line.length && lineWidth + ww > maxWidth) {
      lines.push(line);
      line = [{ word, idx, w: ctx.measureText(word).width }];
      lineWidth = ww;
    } else {
      line.push({ word, idx, w: ctx.measureText(word).width });
      lineWidth += ww;
    }
  });
  if (line.length) lines.push(line);

  const lineHeight = 26;
  const startY = y - ((lines.length - 1) * lineHeight) / 2;

  lines.forEach((ln, li) => {
    const totalW = ln.reduce((acc, item) => acc + item.w + 6, -6);
    let x = (w - totalW) / 2;
    const ly = startY + li * lineHeight;

    ln.forEach((item) => {
      const isActive = item.idx === activeIdx;
      const displayWord = captions.style === 'BOLD' ? item.word.toUpperCase() : item.word;
      const dw = ctx.measureText(displayWord).width;

      if (captions.style === 'Karaoke' && isActive) {
        ctx.save();
        ctx.fillStyle = captions.highlightColor;
        roundRect(ctx, x - 5, ly - 12, dw + 10, 24, 6);
        ctx.fill();
        ctx.restore();
        ctx.fillStyle = captions.highlightColor === '#FFFFFF' ? '#0A0A0C' : '#052E16';
        ctx.shadowBlur = 0;
      } else if (captions.style === 'Neon') {
        ctx.shadowColor = isActive ? captions.highlightColor : '#22C55E';
        ctx.shadowBlur = isActive ? 14 : 6;
        ctx.fillStyle = isActive ? captions.highlightColor : '#F4F4F5';
      } else if (captions.style === 'Classic') {
        ctx.shadowColor = 'rgba(0,0,0,0.8)';
        ctx.shadowBlur = 6;
        ctx.fillStyle = isActive ? captions.highlightColor : '#FFFFFF';
      } else {
        ctx.shadowColor = 'rgba(0,0,0,0.85)';
        ctx.shadowBlur = 8;
        ctx.fillStyle = isActive ? captions.highlightColor : '#FFFFFF';
      }

      ctx.fillText(displayWord, x, ly);
      x += dw + 6;
    });
  });

  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
