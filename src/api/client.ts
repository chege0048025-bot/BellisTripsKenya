// In-memory Bearer token management (never stored in localStorage/sessionStorage)
// Server also issues an HttpOnly SameSite session cookie for seamless 24/7 reload persistence.
let memoryToken: string | null = null;
let cookieSessionActive = false;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
  if (token) {
    cookieSessionActive = true;
  }
}

export function setCookieSessionActive(active: boolean): void {
  cookieSessionActive = active;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'BellisTrips-App',
    ...(options.headers as Record<string, string> | undefined),
  };

  const hadSession = Boolean(memoryToken) || cookieSessionActive;
  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }

  const controller = !options.signal ? new AbortController() : null;
  const timeoutId = controller ? window.setTimeout(() => controller.abort(), 20_000) : null;

  let res: Response;
  try {
    res = await fetch(path, {
      ...options,
      credentials: 'include',
      headers,
      signal: options.signal ?? controller?.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Request timed out. Check your connection and try again.');
    }
    throw err;
  } finally {
    if (timeoutId !== null) window.clearTimeout(timeoutId);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (
      res.status === 401 &&
      hadSession &&
      !path.startsWith('/api/auth/login') &&
      !path.startsWith('/api/auth/register')
    ) {
      memoryToken = null;
      cookieSessionActive = false;
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('bellis:session-expired'));
      }
    }
    throw new Error(typeof data.error === 'string' ? data.error : `Request failed (${res.status})`);
  }
  return data as T;
}

export async function fetchAuthorizedBlobUrl(path: string): Promise<{ url: string; mimeType: string }> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'BellisTrips-App',
  };
  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }
  const res = await fetch(path, { credentials: 'include', headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(typeof err.error === 'string' ? err.error : `Unable to load file (${res.status})`);
  }
  const blob = await res.blob();
  return { url: URL.createObjectURL(blob), mimeType: blob.type || 'application/octet-stream' };
}

