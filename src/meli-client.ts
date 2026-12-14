import { getValidAccessToken, refreshTokens } from "./auth.js";

const BASE_URL = "https://api.mercadolibre.com";

export class MeliApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown
  ) {
    super(`Meli API error (HTTP ${status}): ${message}`);
    this.name = "MeliApiError";
  }
}

type QueryParams = Record<string, string | number | undefined>;

// Tool ids are interpolated into paths; refuse anything that could climb out
// of the intended endpoint ("..", encoded chars) or smuggle a query string.
export function buildUrl(path: string, params?: QueryParams): URL {
  if (/\.\.|[%?#\\]/.test(path)) {
    throw new Error(`Refused suspicious API path: ${path}`);
  }
  const url = new URL(BASE_URL + path);
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== undefined && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }
  return url;
}

// Tool ids reach API paths only through this tag: each must be one plain path
// segment, so "./MLB1" or "MLB1/description" cannot reach another endpoint.
export function apiPath(parts: TemplateStringsArray, ...ids: unknown[]): string {
  return parts.reduce((out, part, i) => {
    const id = String(ids[i - 1]);
    if (!/^[\w-]+$/.test(id)) throw new Error(`Refused suspicious id in API path: ${id}`);
    return out + id + part;
  });
}

// shortcut: a write that times out may still have happened at Meli; raise it if
// slow endpoints (big uploads, label batches) start failing.
const TIMEOUT_MS = 30_000;

interface RequestOptions {
  params?: QueryParams;
  body?: unknown;
  formData?: FormData;
  headers?: Record<string, string>; // e.g. the api-version some Ads endpoints require
}

async function request<T>(
  method: string,
  path: string,
  opts: RequestOptions = {},
  retried = false
): Promise<T> {
  const url = buildUrl(path, opts.params);
  const token = await getValidAccessToken();

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
    ...opts.headers,
  };
  let body: BodyInit | undefined;
  if (opts.formData) {
    // fetch sets the multipart boundary itself
    body = opts.formData;
  } else if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }

  const res = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(TIMEOUT_MS) });

  if (res.status === 401 && !retried) {
    await refreshTokens();
    return request<T>(method, path, opts, true);
  }

  if (!res.ok) {
    let message = res.statusText;
    let details: unknown;
    try {
      const data = (await res.json()) as { message?: string; error?: string };
      details = data;
      message = data.message ?? data.error ?? message;
    } catch {
      // keep statusText
    }
    throw new MeliApiError(res.status, message, details);
  }

  // a 2xx is a success even when the body is empty or not JSON (some writes
  // answer "status 201 created"): never report an applied change as an error
  const text = await res.text();
  try {
    return (text ? JSON.parse(text) : undefined) as T;
  } catch {
    return text as T;
  }
}

export const meliGet = <T>(
  path: string,
  params?: QueryParams,
  headers?: Record<string, string>
): Promise<T> => request<T>("GET", path, { params, headers });

export const meliPost = <T>(
  path: string,
  body?: unknown,
  params?: QueryParams
): Promise<T> => request<T>("POST", path, { body, params });

export const meliPut = <T>(
  path: string,
  body?: unknown,
  params?: QueryParams
): Promise<T> => request<T>("PUT", path, { body, params });

export const meliDelete = <T>(
  path: string,
  params?: QueryParams
): Promise<T> => request<T>("DELETE", path, { params });

export const meliPostForm = <T>(
  path: string,
  formData: FormData,
  params?: QueryParams
): Promise<T> => request<T>("POST", path, { formData, params });

// For endpoints that return binary content (e.g. shipping labels).
export async function meliGetRaw(
  path: string,
  params?: QueryParams,
  accept = "application/octet-stream",
  retried = false
): Promise<{ contentType: string; data: Buffer }> {
  const url = buildUrl(path, params);
  const token = await getValidAccessToken();
  const res = await fetch(url, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}`, Accept: accept },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 401 && !retried) {
    await refreshTokens();
    return meliGetRaw(path, params, accept, true);
  }
  const contentType = res.headers.get("content-type") ?? "";
  if (!res.ok || contentType.includes("application/json")) {
    // Meli reports label errors as a JSON body
    let message = res.statusText;
    let details: unknown;
    try {
      const data = (await res.json()) as { message?: string; error?: string };
      details = data;
      message = data.message ?? data.error ?? message;
    } catch {
      // keep statusText
    }
    throw new MeliApiError(res.status, message, details);
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  return { contentType, data: buffer };
}
