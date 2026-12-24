import 'server-only';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { decryptToken, encryptToken } from './tokenCrypto';

export const GOOGLE_SCOPE_GROUPS = {
  youtube: [
    'https://www.googleapis.com/auth/youtube.readonly',
    'https://www.googleapis.com/auth/yt-analytics.readonly',
  ],
  drive: [
    'https://www.googleapis.com/auth/drive.file',
    'https://www.googleapis.com/auth/drive.readonly',
  ],
  identity: ['https://www.googleapis.com/auth/userinfo.email'],
} as const;

export function getGoogleOAuthConfig() {
  const clientId = (process.env.GOOGLE_CLIENT_ID ?? '').trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET ?? '').trim();
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(
    /\/+$/,
    ''
  );
  return {
    clientId,
    clientSecret,
    redirectUri: `${siteUrl}/api/integrations/google/callback`,
    configured: Boolean(clientId && clientSecret),
  };
}

export async function getValidGoogleAccessToken(userId: string): Promise<{
  accessToken: string;
  scopes: string[];
}> {
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from('google_integrations')
    .select('access_token_enc, refresh_token_enc, expires_at_ms, scopes')
    .eq('user_id', userId)
    .maybeSingle();

  if (error || !data) {
    throw new Error('Google integration is not connected. Connect it in Settings.');
  }

  const scopes = Array.isArray(data.scopes) ? (data.scopes as string[]) : [];
  const expiresAtMs = Number(data.expires_at_ms || 0);

  if (data.access_token_enc && expiresAtMs > Date.now() + 60_000) {
    return {
      accessToken: decryptToken(data.access_token_enc as string),
      scopes,
    };
  }

  if (!data.refresh_token_enc) {
    throw new Error('Google session expired and no refresh token is stored. Reconnect Google in Settings.');
  }

  const { clientId, clientSecret, configured } = getGoogleOAuthConfig();
  if (!configured) {
    throw new Error('GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET not configured on server.');
  }

  const refreshToken = decryptToken(data.refresh_token_enc as string);
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    scope?: string;
    error_description?: string;
  };

  if (!res.ok || !payload.access_token) {
    throw new Error(
      payload.error_description || 'Failed to refresh Google access token. Reconnect Google in Settings.'
    );
  }

  const nextExpiresAt = Date.now() + (payload.expires_in ?? 3600) * 1000;
  const nextScopes = payload.scope ? payload.scope.split(/\s+/).filter(Boolean) : scopes;

  await admin
    .from('google_integrations')
    .update({
      access_token_enc: encryptToken(payload.access_token),
      expires_at_ms: nextExpiresAt,
      scopes: nextScopes,
    })
    .eq('user_id', userId);

  return {
    accessToken: payload.access_token,
    scopes: nextScopes,
  };
}

export async function revokeAndDisconnectGoogle(userId: string): Promise<void> {
  const admin = createSupabaseAdminClient();
  const { data } = await admin
    .from('google_integrations')
    .select('refresh_token_enc, access_token_enc')
    .eq('user_id', userId)
    .maybeSingle();

  const tokenToRevoke = data?.refresh_token_enc
    ? decryptToken(data.refresh_token_enc as string)
    : data?.access_token_enc
      ? decryptToken(data.access_token_enc as string)
      : null;

  if (tokenToRevoke) {
    await fetch(
      `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(tokenToRevoke)}`,
      { method: 'POST' }
    ).catch(() => null);
  }

  await admin.from('google_integrations').delete().eq('user_id', userId);
}
