/**
 * Web Push in the browser: subscribe this device with the API's VAPID key, or unsubscribe it.
 * Push alerts reach the service worker (public/sw.js) even when no ParkPulse tab is open.
 */

/** Push needs a service worker, the Push API and notification permission. */
export function pushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function pushBlocked(): boolean {
  return pushSupported() && Notification.permission === 'denied';
}

/** The service worker registration, if this build registered one (production only). */
async function registration(): Promise<ServiceWorkerRegistration | undefined> {
  if (!pushSupported()) return undefined;
  return navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL);
}

export async function currentPushSubscription(): Promise<PushSubscription | null> {
  const reg = await registration();
  return reg ? reg.pushManager.getSubscription() : null;
}

export class PushUnavailableError extends Error {}

/**
 * Asks for permission if needed and subscribes with the server's key. A subscription made with
 * another key (the API was reset) is replaced, since push services reject it.
 */
export async function subscribeToPush(publicKey: string): Promise<PushSubscriptionJSON> {
  const permission =
    Notification.permission === 'default'
      ? await Notification.requestPermission()
      : Notification.permission;
  if (permission !== 'granted') throw new PushUnavailableError('Notifications are blocked');
  const reg = await registration();
  if (!reg) throw new PushUnavailableError('No service worker');
  const key = base64UrlToBytes(publicKey);
  const existing = await reg.pushManager.getSubscription();
  if (existing && sameKey(existing.options.applicationServerKey, key)) return existing.toJSON();
  if (existing) await existing.unsubscribe();
  const created = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: key,
  });
  return created.toJSON();
}

/** Unsubscribes this device; resolves to the endpoint it had, so the API can forget it too. */
export async function unsubscribeFromPush(): Promise<string | null> {
  const subscription = await currentPushSubscription();
  if (!subscription) return null;
  const { endpoint } = subscription;
  await subscription.unsubscribe();
  return endpoint;
}

export function base64UrlToBytes(text: string): Uint8Array<ArrayBuffer> {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function sameKey(current: ArrayBuffer | null, key: Uint8Array): boolean {
  if (!current || current.byteLength !== key.length) return false;
  const bytes = new Uint8Array(current);
  return bytes.every((b, i) => b === key[i]);
}
