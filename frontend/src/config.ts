// `||`, not `??`: CI passes unset repository variables as empty strings.

/**
 * Base URL of the Spring Boot API, without a trailing slash. Local dev defaults to
 * http://localhost:8080. A production build without VITE_API_URL runs in demo mode only.
 */
export const API_URL: string = trimSlash(
  import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:8080' : ''),
);

/** STOMP endpoint. Defaults to the API URL with ws(s):// and /ws. */
export const WS_URL: string =
  import.meta.env.VITE_WS_URL || (API_URL ? `${API_URL.replace(/^http/, 'ws')}/ws` : '');

export const GARAGE_ID = 1;
export const HEALTH_TIMEOUT_MS = 3_000;
export const DEMO_RETRY_MS = 20_000;
export const GARAGE_TIME_ZONE = 'Asia/Kolkata';

export const REPO_URL = 'https://github.com/Sristi27-sys/parkpulse';
export const SWAGGER_URL = API_URL ? `${API_URL}/api/swagger-ui.html` : '';

function trimSlash(url: string): string {
  return url.replace(/\/+$/, '');
}
