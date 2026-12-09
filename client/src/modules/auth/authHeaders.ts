/**
 * Tab-scoped resilient session bearer helper.
 * Holds a short-lived signed session token in memory + tab-scoped sessionStorage
 * (never localStorage) so cross-origin requests to Render work reliably even if
 * the browser blocks third-party SameSite=None cookies.
 */

import { isStoreApp } from '../../config/mobile';

const SESSION_BEARER_KEY = 'ti_ephemeral_bearer';
let inMemoryToken: string | null = null;

export function setEphemeralSessionToken(token: string | null): void {
  const clean = token && token.trim() ? token.trim() : null;
  inMemoryToken = clean;
  if (isStoreApp) return;
  try {
    if (typeof sessionStorage !== 'undefined') {
      if (clean) {
        sessionStorage.setItem(SESSION_BEARER_KEY, clean);
      } else {
        sessionStorage.removeItem(SESSION_BEARER_KEY);
      }
    }
  } catch {
    // Ignore restricted storage contexts
  }
}

export function getEphemeralSessionToken(): string | null {
  if (inMemoryToken) return inMemoryToken;
  if (isStoreApp) return null;
  try {
    if (typeof sessionStorage !== 'undefined') {
      const stored = sessionStorage.getItem(SESSION_BEARER_KEY);
      if (stored && stored.trim()) {
        inMemoryToken = stored.trim();
        return inMemoryToken;
      }
    }
  } catch {
    // Ignore restricted storage contexts
  }
  return null;
}

export function getAuthHeaders(extra?: HeadersInit): Record<string, string> {
  const headers: Record<string, string> = {};
  if (extra) {
    if (typeof Headers !== 'undefined' && extra instanceof Headers) {
      extra.forEach((v, k) => {
        headers[k] = v;
      });
    } else if (Array.isArray(extra)) {
      for (const [k, v] of extra) {
        headers[k] = v;
      }
    } else {
      Object.assign(headers, extra);
    }
  }

  const token = getEphemeralSessionToken();
  if (token && !headers.Authorization && !headers.authorization) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function authFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = getAuthHeaders(init.headers);
  return fetch(input, {
    ...init,
    credentials: init.credentials ?? 'include',
    headers,
  });
}
