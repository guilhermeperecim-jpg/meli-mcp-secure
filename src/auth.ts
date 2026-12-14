import { config } from "./config.js";
import { loadTokens, saveTokens, type StoredTokens } from "./token-store.js";

// Login happens on the seller's own country site (the docs of each country show its domain).
const AUTH_DOMAINS: Record<string, string> = {
  MLB: "auth.mercadolivre.com.br",
  MLA: "auth.mercadolibre.com.ar",
  MLM: "auth.mercadolibre.com.mx",
  MLC: "auth.mercadolibre.cl",
  MCO: "auth.mercadolibre.com.co",
  MLU: "auth.mercadolibre.com.uy",
  MPE: "auth.mercadolibre.com.pe",
};
const TOKEN_URL = "https://api.mercadolibre.com/oauth/token";
const REFRESH_MARGIN_MS = 5 * 60 * 1000;

export function buildAuthUrl(state: string): string {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    state,
  });
  const domain = AUTH_DOMAINS[config.siteId] ?? AUTH_DOMAINS.MLB;
  return `https://${domain}/authorization?${params.toString()}`;
}

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number; // seconds (Meli: 6 hours)
}

async function requestToken(
  body: Record<string, string>
): Promise<StoredTokens> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: new URLSearchParams(body),
    signal: AbortSignal.timeout(30_000),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(
      `Token request failed (HTTP ${res.status}): ${
        (data.message as string) ?? JSON.stringify(data)
      }`
    );
  }
  const tr = data as Partial<TokenResponse>;
  if (
    typeof tr.access_token !== "string" ||
    typeof tr.refresh_token !== "string" ||
    !(typeof tr.expires_in === "number" && tr.expires_in > 0)
  ) {
    // most often the app was created without the Refresh Token flow
    throw new Error(
      "Mercado Livre did not return access_token, refresh_token and expires_in. In your app at developers.mercadolivre.com.br, enable the Refresh Token flow, then run npm run auth again."
    );
  }
  const tokens: StoredTokens = {
    access_token: tr.access_token,
    refresh_token: tr.refresh_token,
    expires_at: Date.now() + tr.expires_in * 1000,
  };
  saveTokens(tokens);
  return tokens;
}

export async function exchangeCodeForTokens(
  code: string
): Promise<StoredTokens> {
  return requestToken({
    grant_type: "authorization_code",
    client_id: config.clientId,
    client_secret: config.clientSecret,
    code,
    redirect_uri: config.redirectUri,
  });
}

// Deduplicates concurrent refreshes: Meli rotates the refresh token, so two
// parallel refreshes would invalidate each other.
let refreshPromise: Promise<StoredTokens> | null = null;

export async function refreshTokens(): Promise<StoredTokens> {
  const current = loadTokens();
  if (!current?.refresh_token) {
    throw new Error("No tokens stored. Run the auth flow first.");
  }
  refreshPromise ??= requestToken({
    grant_type: "refresh_token",
    client_id: config.clientId,
    client_secret: config.clientSecret,
    refresh_token: current.refresh_token,
  })
    .catch((err) => {
      // Another server process (one per agent) may have used this single-use
      // refresh token first; if it saved newer tokens, use those.
      const latest = loadTokens();
      if (latest && latest.refresh_token !== current.refresh_token) return latest;
      throw err;
    })
    .finally(() => {
      refreshPromise = null;
    });
  return refreshPromise;
}

export async function getValidAccessToken(): Promise<string> {
  const tokens = loadTokens();
  if (tokens && tokens.expires_at - REFRESH_MARGIN_MS > Date.now()) {
    return tokens.access_token;
  }
  const refreshed = await refreshTokens();
  return refreshed.access_token;
}
