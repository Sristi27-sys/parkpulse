/**
 * Browser (system) notifications for when ParkPulse is in a background tab. Opt-in: the switch in
 * the alerts menu asks for permission, and the choice is remembered. While the tab is visible the
 * in-app toast is enough, so nothing is shown twice.
 */
const STORAGE_KEY = 'parkpulse.browserAlerts';

export function browserAlertsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function browserAlertsBlocked(): boolean {
  return browserAlertsSupported() && Notification.permission === 'denied';
}

export function browserAlertsOn(): boolean {
  if (!browserAlertsSupported() || Notification.permission !== 'granted') return false;
  try {
    return localStorage.getItem(STORAGE_KEY) === 'on';
  } catch {
    return false;
  }
}

/** Turns browser alerts on (asking for permission if needed) or off; resolves to the new state. */
export async function setBrowserAlerts(on: boolean): Promise<boolean> {
  if (!browserAlertsSupported()) return false;
  let enabled = false;
  if (on) {
    const permission =
      Notification.permission === 'default'
        ? await Notification.requestPermission()
        : Notification.permission;
    enabled = permission === 'granted';
  }
  try {
    localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off');
  } catch {
    // Storage blocked: the choice lasts until the page is reloaded.
  }
  return enabled;
}

export function showBrowserAlert(title: string, body: string, tag?: string): void {
  if (!browserAlertsOn() || document.visibilityState === 'visible') return;
  const options = { body, tag, icon: `${import.meta.env.BASE_URL}icon-192.png` };
  // With the service worker in charge, let it show the alert: the only way on mobile browsers.
  if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
    void navigator.serviceWorker.ready
      .then((registration) => registration.showNotification(title, options))
      .catch(() => undefined);
    return;
  }
  try {
    const notification = new Notification(title, options);
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
  } catch {
    // Some mobile browsers only allow notifications from a service worker.
  }
}
