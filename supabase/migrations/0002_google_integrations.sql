-- Phase 8: Server-side encrypted Google OAuth token storage
-- Refresh tokens and access tokens are encrypted with AES-256-GCM on the server
-- and never returned to the browser.

create table if not exists public.google_integrations (
  user_id uuid primary key references auth.users(id) on delete cascade,
  google_email text,
  scopes text[] not null default '{}'::text[],
  access_token_enc text,
  refresh_token_enc text,
  expires_at_ms bigint not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_google_integrations_updated_at
  before update on public.google_integrations
  for each row execute function public.set_updated_at();

alter table public.google_integrations enable row level security;

-- Users can see/delete their own integration status row, but token updates
-- are performed server-side via service role after OAuth callback/refresh.
create policy "google_integrations_select_own" on public.google_integrations
  for select to authenticated using (auth.uid() = user_id);

create policy "google_integrations_delete_own" on public.google_integrations
  for delete to authenticated using (auth.uid() = user_id);

revoke all on public.google_integrations from anon;
grant select, delete on public.google_integrations to authenticated;
