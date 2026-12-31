// 3Dimeno Effects & Keyframes Engine — Plugin-based EFFECT_REGISTRY

export const EASING_PRESETS = {
  linear: (t) => t,
  easeIn: (t) => t * t,
  easeOut: (t) => 1 - (1 - t) * (1 - t),
  easeInOut: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  spring: (t) => 1 - Math.cos(t * Math.PI * 2.5) * Math.exp(-t * 4)
};

export const EFFECT_REGISTRY = {
  none: {
    id: 'none',
    label: 'Original',
    apply(ctx, w, h) {
      // No post-process
    }
  },
  shake: {
    id: 'shake',
    label: 'Shake',
    intensity: 6,
    transform(time, intensity = 6) {
      return {
        dx: Math.sin(time * 42) * intensity,
        dy: Math.cos(time * 37) * intensity * 0.65
      };
    },
    apply() {}
  },
  glow: {
    id: 'glow',
    label: 'Glow',
    apply(ctx, w, h, time, amount = 0.25) {
      ctx.save();
      const grad = ctx.createRadialGradient(w / 2, h / 2, w * 0.1, w / 2, h / 2, w * 0.72);
      grad.addColorStop(0, `rgba(255, 255, 255, ${0.14 * amount * 4})`);
      grad.addColorStop(1, 'rgba(34, 197, 94, 0)');
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  },
  blur: {
    id: 'blur',
    label: 'Soft Blur',
    filterCss: 'blur(2.5px)',
    apply() {}
  },
  vignette: {
    id: 'vignette',
    label: 'Vignette',
    apply(ctx, w, h) {
      ctx.save();
      const grad = ctx.createRadialGradient(w / 2, h / 2, w * 0.26, w / 2, h / 2, h * 0.68);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.68)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  },
  grain: {
    id: 'grain',
    label: 'Film Grain',
    apply(ctx, w, h, time) {
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      const seed = Math.floor(time * 24);
      for (let i = 0; i < 60; i++) {
        const x = ((Math.sin(i * 12.9898 + seed) * 43758.5453) % 1 + 1) % 1 * w;
        const y = ((Math.sin(i * 78.233 + seed) * 19341.123) % 1 + 1) % 1 * h;
        ctx.fillRect(x, y, 2, 2);
      }
      ctx.restore();
    }
  }
};

export function registerEffect(def) {
  if (def && def.id) {
    EFFECT_REGISTRY[def.id] = def;
  }
}

export function interpolateKeyframes(keyframes = [], time = 0) {
  const defaults = { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 };
  if (!keyframes.length) return defaults;
  if (keyframes.length === 1 || time <= keyframes[0].t) {
    return { ...defaults, ...keyframes[0] };
  }
  const last = keyframes[keyframes.length - 1];
  if (time >= last.t) {
    return { ...defaults, ...last };
  }

  for (let i = 0; i < keyframes.length - 1; i++) {
    const a = keyframes[i];
    const b = keyframes[i + 1];
    if (time >= a.t && time <= b.t) {
      const span = Math.max(0.0001, b.t - a.t);
      const easeFn = EASING_PRESETS[b.easing || 'easeInOut'] || EASING_PRESETS.linear;
      const p = easeFn((time - a.t) / span);
      return {
        x: (a.x ?? 0) + ((b.x ?? 0) - (a.x ?? 0)) * p,
        y: (a.y ?? 0) + ((b.y ?? 0) - (a.y ?? 0)) * p,
        scale: (a.scale ?? 1) + ((b.scale ?? 1) - (a.scale ?? 1)) * p,
        rotation: (a.rotation ?? 0) + ((b.rotation ?? 0) - (a.rotation ?? 0)) * p,
        opacity: (a.opacity ?? 1) + ((b.opacity ?? 1) - (a.opacity ?? 1)) * p
      };
    }
  }
  return defaults;
}
