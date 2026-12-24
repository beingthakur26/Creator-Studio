import { NextResponse, type NextRequest } from 'next/server';
import { getGoogleOAuthConfig } from '@/lib/integrations/googleOAuth';
import { encryptToken } from '@/lib/integrations/tokenCrypto';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get('code');
  const state = req.nextUrl.searchParams.get('state');
  const cookieState = req.cookies.get('cs_google_oauth_state')?.value;

  if (!code || !state || !cookieState || state !== cookieState) {
    return NextResponse.redirect(new URL('/settings?google=invalid_state', req.url));
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.redirect(new URL('/login', req.url));
  }

  const { clientId, clientSecret, redirectUri, configured } = getGoogleOAuthConfig();
  if (!configured) {
    return NextResponse.redirect(new URL('/settings?google=not_configured', req.url));
  }

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });

  const tokenData = (await tokenRes.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
  };

  if (!tokenRes.ok || !tokenData.access_token) {
    return NextResponse.redirect(new URL('/settings?google=token_error', req.url));
  }

  let googleEmail: string | null = null;
  try {
    const userRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (userRes.ok) {
      const info = (await userRes.json()) as { email?: string };
      googleEmail = info.email ?? null;
    }
  } catch {
    // Non-fatal
  }

  const admin = createSupabaseAdminClient();
  const { data: existing } = await admin
    .from('google_integrations')
    .select('refresh_token_enc')
    .eq('user_id', user.id)
    .maybeSingle();

  const refreshEnc = tokenData.refresh_token
    ? encryptToken(tokenData.refresh_token)
    : (existing?.refresh_token_enc as string | null) ?? null;

  const { error: upsertError } = await admin.from('google_integrations').upsert(
    {
      user_id: user.id,
      google_email: googleEmail,
      scopes: tokenData.scope ? tokenData.scope.split(/\s+/).filter(Boolean) : [],
      access_token_enc: encryptToken(tokenData.access_token),
      refresh_token_enc: refreshEnc,
      expires_at_ms: Date.now() + (tokenData.expires_in ?? 3600) * 1000,
    },
    { onConflict: 'user_id' }
  );

  if (upsertError) {
    console.error('Failed to save google_integrations:', upsertError.message);
    return NextResponse.redirect(
      new URL(
        `/settings?google=db_error&detail=${encodeURIComponent(upsertError.message)}`,
        req.url
      )
    );
  }

  const res = NextResponse.redirect(new URL('/settings?google=connected', req.url));
  res.cookies.delete('cs_google_oauth_state');
  return res;
}
