/** True if the API answers /api/actuator/health with status UP within the timeout. */
export async function isApiUp(
  apiUrl: string,
  timeoutMs: number,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(`${apiUrl}/api/actuator/health`, {
      signal: controller.signal,
    });
    if (!response.ok) return false;
    const body = (await response.json()) as { status?: string };
    return body.status === 'UP';
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
