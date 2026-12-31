// 3Dimeno Notifications Wrapper — Capacitor Push & Local Notifications with web-safe guards

const isNative = () => Boolean(window.Capacitor?.isNativePlatform?.());

export async function initNotifications() {
  if (!isNative()) return false;

  try {
    // TODO: Install @capacitor/push-notifications and @capacitor/local-notifications
    // and place google-services.json in android/app/ for FCM push notifications.
    const Push = window.Capacitor?.Plugins?.PushNotifications;
    if (Push) {
      const perm = await Push.requestPermissions();
      if (perm?.receive === 'granted') {
        await Push.register();
        Push.addListener('registration', (token) => {
          console.log('[Notify] FCM token registered:', token?.value?.slice?.(0, 12) + '...');
        });
      }
    }
    return true;
  } catch (err) {
    console.warn('[Notify] Native notification init skipped:', err?.message);
    return false;
  }
}

export async function notifyLocal(title, body) {
  // Native Capacitor Local Notifications
  if (isNative()) {
    try {
      const Local = window.Capacitor?.Plugins?.LocalNotifications;
      if (Local) {
        await Local.schedule({
          notifications: [
            {
              id: Math.floor(Date.now() % 100000),
              title,
              body,
              schedule: { at: new Date(Date.now() + 250) }
            }
          ]
        });
        return;
      }
    } catch (err) {
      console.warn('[Notify] Local notification failed:', err?.message);
    }
  }

  // Web Notification API fallback (non-blocking)
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      new Notification(title, { body });
    } catch {
      // Ignore on browsers that require ServiceWorkerRegistration.showNotification
    }
  }
}
