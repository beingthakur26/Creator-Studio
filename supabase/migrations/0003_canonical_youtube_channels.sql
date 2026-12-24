-- Stage 2: Canonical YouTube Channel Identity & Duplicate Prevention
-- Prevents duplicating YouTube profile records when the same channel is tracked
-- as a competitor across multiple owned channels or added as an owned channel.

create table if not exists public.youtube_channels (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  youtube_channel_id text not null,
  name text not null check (char_length(name) between 1 and 100),
  handle text not null check (char_length(handle) between 1 and 80),
  url text not null default '',
  avatar_url text,
  banner_url text,
  description text,
  country text,
  channel_published_at text,
  subscriber_count bigint not null default 0 check (subscriber_count >= 0),
  hidden_subscriber_count boolean not null default false,
  view_count bigint not null default 0 check (view_count >= 0),
  video_count integer not null default 0 check (video_count >= 0),
  keywords text,
  uploads_playlist_id text,
  auto_links jsonb not null default '[]'::jsonb,
  last_synced_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint youtube_channels_user_yt_unique unique (user_id, youtube_channel_id)
);

create index if not exists idx_youtube_channels_user on public.youtube_channels(user_id);

create trigger trg_youtube_channels_updated_at
  before update on public.youtube_channels
  for each row execute function public.set_updated_at();

alter table public.youtube_channels enable row level security;

create policy "youtube_channels_select_own" on public.youtube_channels
  for select to authenticated using (auth.uid() = user_id);
create policy "youtube_channels_insert_own" on public.youtube_channels
  for insert to authenticated with check (auth.uid() = user_id);
create policy "youtube_channels_update_own" on public.youtube_channels
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "youtube_channels_delete_own" on public.youtube_channels
  for delete to authenticated using (auth.uid() = user_id);

revoke all on public.youtube_channels from anon;
grant select, insert, update, delete on public.youtube_channels to authenticated;

-- Link owned channels and competitor relationships to canonical YouTube profile
alter table public.channels
  add column if not exists canonical_youtube_id text references public.youtube_channels(id) on delete set null;

alter table public.competitors
  add column if not exists canonical_youtube_id text references public.youtube_channels(id) on delete set null;

-- Prevent duplicate owned channels with the same YouTube channel ID per user
create unique index if not exists idx_channels_user_yt_unique
  on public.channels(user_id, youtube_channel_id)
  where youtube_channel_id is not null and youtube_channel_id <> '';

-- Prevent adding the same canonical competitor twice to the same owned channel
create unique index if not exists idx_competitors_channel_canonical_unique
  on public.competitors(user_id, channel_id, canonical_youtube_id)
  where canonical_youtube_id is not null;
