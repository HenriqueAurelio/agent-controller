// What the page of the phone asks the computer. Everything goes by the cookie of the device; the
// header says the request comes from this page.
import { PHONE_HEADER } from '@shared/remote';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/${path}`, { credentials: 'same-origin', ...init });
  } catch {
    throw new ApiError(0, '');
  }
  const body = (await response.json().catch(() => null)) as unknown;
  if (!response.ok) {
    throw new ApiError(response.status, (body as { error?: string } | null)?.error ?? '');
  }
  return body as T;
}

export const get = <T>(path: string) => request<T>(path);
export const post = <T = null>(path: string, body: Record<string, unknown> = {}) =>
  request<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', [PHONE_HEADER]: '1' },
    body: JSON.stringify(body),
  });

/** How the computer lists this phone: what the browser says it is, in two words. */
export function deviceName(agent = navigator.userAgent): string {
  const system = /iPhone|iPad|Android|Windows|Macintosh|Linux/.exec(agent)?.[0] ?? '';
  const browser = /EdgA?|SamsungBrowser|Firefox|FxiOS|CriOS|Chrome|Safari/.exec(agent)?.[0] ?? '';
  const names: Record<string, string> = {
    Edg: 'Edge',
    EdgA: 'Edge',
    SamsungBrowser: 'Samsung Internet',
    FxiOS: 'Firefox',
    CriOS: 'Chrome',
    Macintosh: 'Mac',
  };
  return [names[system] ?? system, names[browser] ?? browser].filter(Boolean).join(' · ');
}
