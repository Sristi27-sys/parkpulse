/**
 * Production builds register the service worker (public/sw.js): the site can be installed as an
 * app, opens offline in demo mode, and alerts can use system notifications on mobile.
 */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL })
      .catch((error: unknown) => console.warn('Service worker not registered', error));
  });
}
