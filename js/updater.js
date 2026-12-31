// 3Dimeno OTA Updater — Checks GitHub raw version.json for updates & new templates/effects

export const APP_VERSION = '1.0.0';

// TODO: Update with your production GitHub raw URL if you fork or rename the repository.
const VERSION_URL = 'https://raw.githubusercontent.com/Scorpious21/3Dimeno/main/version.json';

function compareSemver(a, b) {
  const pa = String(a).split('.').map(Number);
  const pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const na = pa[i] || 0;
    const nb = pb[i] || 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  return 0;
}

export async function checkForUpdates() {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3200);

    const res = await fetch(`${VERSION_URL}?t=${Date.now()}`, {
      cache: 'no-store',
      signal: controller.signal
    });
    clearTimeout(timer);

    if (!res.ok) return { updateAvailable: false };
    const data = await res.json();

    const updateAvailable = compareSemver(data.version, APP_VERSION) > 0;
    return {
      updateAvailable,
      latestVersion: data.version || APP_VERSION,
      notes: data.notes || '',
      templates: Array.isArray(data.templates) ? data.templates : [],
      effects: Array.isArray(data.effects) ? data.effects : []
    };
  } catch {
    // Offline or blocked — fail silently so startup never slows down
    return { updateAvailable: false };
  }
}

export async function applyUpdateAndReload() {
  if ('serviceWorker' in navigator) {
    const reg = await navigator.serviceWorker.getRegistration();
    if (reg?.waiting) {
      reg.waiting.postMessage({ type: 'SKIP_WAITING' });
    }
    await reg?.update?.();
  }
  window.location.reload();
}
