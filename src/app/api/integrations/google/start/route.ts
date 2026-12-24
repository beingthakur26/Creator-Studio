import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import {
  getGoogleOAuthConfig,
  GOOGLE_SCOPE_GROUPS,
} from '@/lib/integrations/googleOAuth';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function GET(req: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.redirect(new URL('/login', req.url));
  }

  const { clientId, redirectUri, configured } = getGoogleOAuthConfig();
  if (!configured) {
    return NextResponse.redirect(
      new URL('/settings?google=not_configured', req.url)
    );
  }

  const scopeParam = req.nextUrl.searchParams.get('scope') ?? 'all';
  const scopes = new Set<string>(GOOGLE_SCOPE_GROUPS.identity);
  if (scopeParam === 'drive' || scopeParam === 'all') {
    GOOGLE_SCOPE_GROUPS.drive.forEach((s) => scopes.add(s));
  }
  if (scopeParam === 'youtube' || scopeParam === 'all') {
    GOOGLE_SCOPE_GROUPS.youtube.forEach((s) => scopes.add(s));
  }

  const state = crypto.randomBytes(24).toString('base64url');
  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', Array.from(scopes).join(' '));
  authUrl.searchParams.set('access_type', 'offline');
  authUrl.searchParams.set('include_granted_scopes', 'true');
  authUrl.searchParams.set('prompt', 'consent');
  authUrl.searchParams.set('state', state);

  const res = NextResponse.redirect(authUrl);
  res.cookies.set('cs_google_oauth_state', state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 600,
  });
  return res;
}
