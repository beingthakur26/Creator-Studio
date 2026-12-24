-- Creator Studio — Phase 6 Initial PostgreSQL Schema & RLS
-- Covers profiles + all 14 Firestore collections with strict tenant isolation.

create extension if not exists "pgcrypto";

-- Shared updated_at trigger
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- 1. Profiles (1:1 with auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(coalesce(new.email, ''), '@', 1)),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. Channels
create table if not exists public.channels (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  title text,
  handle text not null check (char_length(handle) between 1 and 80),
  youtube_channel_id text,
  url text,
  niche text not null default '',
  language text not null default 'English',
  avatar_url text,
  banner_url text,
  description text,
  business_email text,
  country text,
  channel_published_at text,
  subscriber_count bigint not null default 0 check (subscriber_count >= 0),
  hidden_subscriber_count boolean not null default false,
  view_count bigint not null default 0 check (view_count >= 0),
  video_count integer not null default 0 check (video_count >= 0),
  keywords text,
  uploads_playlist_id text,
  auto_links jsonb not null default '[]'::jsonb,
  manual_links jsonb not null default '[]'::jsonb,
  bible text,
  bible_details jsonb not null default '{}'::jsonb,
  pillars text[] not null default '{}'::text[],
  target_regions text[] not null default '{}'::text[],
  uploads_per_week integer not null default 1 check (uploads_per_week between 0 and 28),
  upload_days text[] not null default '{}'::text[],
  preferred_upload_time text,
  subscriber_goal bigint,
  monthly_uploads_goal integer,
  color text not null default '#0D9DA4' check (color ~ '^#[0-9a-fA-F]{3,8}$'),
  status text not null default 'active' check (status in ('active', 'planned', 'paused')),
  last_synced_at timestamptz,
  weekly_ai_review text,
  weekly_ai_review_at timestamptz,
  stats jsonb not null default '{"subscribers":0,"totalViews":0,"videoCount":0}'::jsonb,
  is_demo boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint channels_id_user_unique unique (id, user_id)
);

create index if not exists idx_channels_user_id on public.channels(user_id);
create trigger trg_channels_updated_at
  before update on public.channels
  for each row execute function public.set_updated_at();

-- 3. Videos (11-stage pipeline + working_title + archive)
create table if not exists public.videos (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  channel_id text not null,
  working_title text not null check (char_length(working_title) between 1 and 200),
  title text not null default '' check (char_length(title) <= 200),
  title_options text[] not null default '{}'::text[],
  hook text,
  summary text,
  cta text,
  angle text,
  target_length integer check (target_length is null or (target_length >= 0 and target_length <= 1440)),
  format text check (format is null or format in ('long', 'short')),
  keywords text[] not null default '{}'::text[],
  reference_url text,
  score integer check (score is null or (score between 1 and 5)),
  research_links jsonb not null default '[]'::jsonb,
  stage text not null default 'Idea' check (
    stage in (
      'Idea', 'Approved', 'Researching', 'Scripting', 'Script Done',
      'Production', 'Editing', 'Ready', 'Scheduled', 'Published', 'Analyzed'
    )
  ),
  stage_changed_at timestamptz,
  stage_history jsonb not null default '[]'::jsonb,
  priority text not null default 'med' check (priority in ('low', 'med', 'high')),
  is_archived boolean not null default false,
  archived_at timestamptz,
  publish_at text,
  published_at timestamptz,
  youtube_video_id text,
  youtube_url text,
  thumbnail_url text,
  duration text,
  tags text[] not null default '{}'::text[],
  description text not null default '',
  edit_notes text not null default '',
  edit_specs jsonb,
  checklist jsonb not null default '{"scriptDone":false,"thumbnailDone":false,"videoFileLinked":false,"titleFinal":false,"descriptionDone":false,"tagsDone":false,"uploadScheduled":false}'::jsonb,
  drive_link text,
  batch_tag text,
  notes text not null default '',
  performance jsonb,
  performance_history jsonb not null default '[]'::jsonb,
  pillar text,
  source text,
  import_batch_id text,
  notion_hash text,
  is_demo boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint videos_channel_owner_fk foreign key (channel_id, user_id)
    references public.channels(id, user_id) on delete cascade,
  constraint videos_id_user_unique unique (id, user_id),
  constraint videos_id_channel_user_unique unique (id, channel_id, user_id)
);

create index if not exists idx_videos_user_channel on public.videos(user_id, channel_id);
create index if not exists idx_videos_user_stage on public.videos(user_id, stage);
create trigger trg_videos_updated_at
  before update on public.videos
  for each row execute function public.set_updated_at();

-- 4. Script Versions
create table if not exists public.script_versions (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  video_id text not null,
  body text not null default '',
  version integer not null check (version >= 1),
  source text not null default 'manual' check (source in ('manual', 'ai', 'import', 'notion')),
  ai_prompt text,
  label text,
  import_batch_id text,
  notion_hash text,
  is_demo boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint script_versions_video_owner_fk foreign key (video_id, user_id)
    references public.videos(id, user_id) on delete cascade
);

create index if not exists idx_script_versions_video on public.script_versions(user_id, video_id, version desc);
create trigger trg_script_versions_updated_at
  before update on public.script_versions
  for each row execute function public.set_updated_at();

-- 5. Thumbnails
create table if not exists public.thumbnails (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  video_id text not null,
  concept text not null default '',
  text_overlay text not null default '',
  image_url text,
  external_link text,
  chosen boolean not null default false,
  source text check (source is null or source in ('manual', 'ai', 'import')),
  import_batch_id text,
  is_demo boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint thumbnails_video_owner_fk foreign key (video_id, user_id)
    references public.videos(id, user_id) on delete cascade
);

create index if not exists idx_thumbnails_video on public.thumbnails(user_id, video_id);
create trigger trg_thumbnails_updated_at
  before update on public.thumbnails
  for each row execute function public.set_updated_at();

-- 6. Assets (enforces channel+video consistency when both are present)
create table if not exists public.assets (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  channel_id text,
  video_id text,
  name text not null check (char_length(name) between 1 and 140),
  type text not null check (
    type in ('music', 'font', 'template', 'logo', 'intro_outro', 'b_roll', 'thumbnail_source', 'reference', 'other')
  ),
  link text not null default '',
  notes text,
  tags text[] not null default '{}'::text[],
  rights_status text check (rights_status is null or rights_status in ('needs_review', 'approved', 'rejected')),
  source_url text,
  license text,
  source text,
  import_batch_id text,
  is_demo boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint assets_channel_owner_fk foreign key (channel_id, user_id)
    references public.channels(id, user_id) on delete cascade,
  constraint assets_video_owner_fk foreign key (video_id, user_id)
    references public.videos(id, user_id) on delete cascade,
  constraint assets_channel_video_match_fk foreign key (video_id, channel_id, user_id)
    references public.videos(id, channel_id, user_id) on delete cascade
);

create index if not exists idx_assets_user on public.assets(user_id, channel_id);
create trigger trg_assets_updated_at
  before update on public.assets
  for each row execute function public.set_updated_at();

-- 7. Competitors
create table if not exists public.competitors (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  channel_id text not null,
  youtube_channel_id text,
  handle text,
  name text not null check (char_length(name) between 1 and 140),
  url text not null default '',
  avatar_url text,
  uploads_playlist_id text,
  subscriber_count bigint not null default 0 check (subscriber_count >= 0),
  hidden_subscriber_count boolean not null default false,
  total_views bigint not null default 0 check (total_views >= 0),
  median_views bigint not null default 0 check (median_views >= 0),
  last_checked_at timestamptz,
  notes text,
  watchlist boolean not null default false,
  source text,
  import_batch_id text,
  notion_hash text,
  is_demo boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint competitors_channel_owner_fk foreign key (channel_id, user_id)
    references public.channels(id, user_id) on delete cascade,
  constraint competitors_id_user_unique unique (id, user_id)
);

create index if not exists idx_competitors_channel on public.competitors(user_id, channel_id);
create trigger trg_competitors_updated_at
  before update on public.competitors
  for each row execute function public.set_updated_at();

-- 8. Competitor Videos
create table if not exists public.competitor_videos (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  competitor_id text not null,
  youtube_video_id text,
  title text not null check (char_length(title) between 1 and 240),
  thumbnail_url text,
  views bigint not null default 0 check (views >= 0),
  likes bigint not null default 0 check (likes >= 0),
  comments bigint not null default 0 check (comments >= 0),
  engagement_rate numeric not null default 0 check (engagement_rate >= 0),
  views_per_day numeric not null default 0 check (views_per_day >= 0),
  median_views bigint not null default 0 check (median_views >= 0),
  published_at timestamptz not null,
  outlier_score numeric not null default 0 check (outlier_score >= 0),
  is_outlier boolean not null default false,
  is_trending boolean not null default false,
  ai_explanation text,
  saved boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint competitor_videos_comp_owner_fk foreign key (competitor_id, user_id)
    references public.competitors(id, user_id) on delete cascade
);

create index if not exists idx_competitor_videos_comp on public.competitor_videos(user_id, competitor_id);
create trigger trg_competitor_videos_updated_at
  before update on public.competitor_videos
  for each row execute function public.set_updated_at();

-- 9. Channel Snapshots
create table if not exists public.channel_snapshots (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  channel_id text not null,
  snapshot_date date not null,
  subscribers bigint not null default 0 check (subscribers >= 0),
  total_views bigint not null default 0 check (total_views >= 0),
  video_count integer not null default 0 check (video_count >= 0),
  is_demo boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint channel_snapshots_channel_owner_fk foreign key (channel_id, user_id)
    references public.channels(id, user_id) on delete cascade
);

create index if not exists idx_channel_snapshots_channel_date on public.channel_snapshots(user_id, channel_id, snapshot_date desc);
create trigger trg_channel_snapshots_updated_at
  before update on public.channel_snapshots
  for each row execute function public.set_updated_at();

-- 10. Tasks
create table if not exists public.tasks (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  channel_id text,
  video_id text,
  due_date text,
  done boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint tasks_channel_owner_fk foreign key (channel_id, user_id)
    references public.channels(id, user_id) on delete cascade,
  constraint tasks_video_owner_fk foreign key (video_id, user_id)
    references public.videos(id, user_id) on delete cascade,
  constraint tasks_channel_video_match_fk foreign key (video_id, channel_id, user_id)
    references public.videos(id, channel_id, user_id) on delete cascade
);

create index if not exists idx_tasks_user on public.tasks(user_id, done);
create trigger trg_tasks_updated_at
  before update on public.tasks
  for each row execute function public.set_updated_at();

-- 11. Activity Logs
create table if not exists public.activity_logs (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  video_id text not null,
  type text not null check (type in ('stage', 'ai', 'edit', 'publish', 'metric')),
  message text not null check (char_length(message) between 1 and 500),
  is_demo boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint activity_logs_video_owner_fk foreign key (video_id, user_id)
    references public.videos(id, user_id) on delete cascade
);

create index if not exists idx_activity_logs_video on public.activity_logs(user_id, video_id);

-- 12. Import Batches (Notion undo metadata)
create table if not exists public.import_batches (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  channel_id text not null,
  file_name text not null,
  template_version text not null,
  status text not null check (status in ('applied', 'undone')),
  counts jsonb not null default '{}'::jsonb,
  merged_before jsonb not null default '[]'::jsonb,
  applied_at timestamptz,
  undone_at timestamptz,
  is_demo boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint import_batches_channel_owner_fk foreign key (channel_id, user_id)
    references public.channels(id, user_id) on delete cascade
);

create index if not exists idx_import_batches_channel on public.import_batches(user_id, channel_id);
create trigger trg_import_batches_updated_at
  before update on public.import_batches
  for each row execute function public.set_updated_at();

-- 13. Channel Notes (enforces channel+video consistency)
create table if not exists public.channel_notes (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  channel_id text not null,
  video_id text,
  title text not null check (char_length(title) between 1 and 200),
  body text not null default '',
  tags text[] not null default '{}'::text[],
  source text,
  import_batch_id text,
  notion_hash text,
  is_demo boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint channel_notes_channel_owner_fk foreign key (channel_id, user_id)
    references public.channels(id, user_id) on delete cascade,
  constraint channel_notes_channel_video_match_fk foreign key (video_id, channel_id, user_id)
    references public.videos(id, channel_id, user_id) on delete cascade
);

create index if not exists idx_channel_notes_channel on public.channel_notes(user_id, channel_id);
create trigger trg_channel_notes_updated_at
  before update on public.channel_notes
  for each row execute function public.set_updated_at();

-- 14. Video Reviews (48h / 7d / 28d post-publish)
create table if not exists public.video_reviews (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  channel_id text not null,
  video_id text not null,
  review_window text not null check (review_window in ('48h', '7d', '28d')),
  review_date text not null,
  views bigint check (views is null or views >= 0),
  impressions bigint check (impressions is null or impressions >= 0),
  ctr numeric check (ctr is null or (ctr >= 0 and ctr <= 100)),
  avg_view_duration_sec numeric check (avg_view_duration_sec is null or avg_view_duration_sec >= 0),
  avg_percentage_viewed numeric check (avg_percentage_viewed is null or avg_percentage_viewed >= 0),
  watch_time_hours numeric check (watch_time_hours is null or watch_time_hours >= 0),
  subscribers_gained integer,
  likes bigint check (likes is null or likes >= 0),
  comments bigint check (comments is null or comments >= 0),
  shares bigint check (shares is null or shares >= 0),
  traffic_source_mix text,
  retention_observations text,
  hypothesis text,
  improvement_action text,
  is_demo boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint video_reviews_channel_video_owner_fk foreign key (video_id, channel_id, user_id)
    references public.videos(id, channel_id, user_id) on delete cascade
);

create index if not exists idx_video_reviews_video on public.video_reviews(user_id, video_id);
create trigger trg_video_reviews_updated_at
  before update on public.video_reviews
  for each row execute function public.set_updated_at();

-- 15. Shared Links (zero PII, accessed publicly ONLY via get_public_share RPC)
create table if not exists public.shared_links (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  channel_id text,
  video_id text,
  channel_name text,
  title text not null check (char_length(title) between 1 and 200),
  stage text,
  hook text,
  summary text,
  script_body text,
  edit_notes text,
  edit_specs jsonb,
  thumbnail_url text,
  drive_link text,
  publish_at text,
  include_script boolean not null default true,
  include_edit_notes boolean not null default true,
  revoked boolean not null default false,
  expires_at_ms bigint not null check (expires_at_ms >= 0),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint shared_links_channel_video_match_fk foreign key (video_id, channel_id, user_id)
    references public.videos(id, channel_id, user_id) on delete set null
);

create index if not exists idx_shared_links_user on public.shared_links(user_id);
create trigger trg_shared_links_updated_at
  before update on public.shared_links
  for each row execute function public.set_updated_at();

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.channels enable row level security;
alter table public.videos enable row level security;
alter table public.script_versions enable row level security;
alter table public.thumbnails enable row level security;
alter table public.assets enable row level security;
alter table public.competitors enable row level security;
alter table public.competitor_videos enable row level security;
alter table public.channel_snapshots enable row level security;
alter table public.tasks enable row level security;
alter table public.activity_logs enable row level security;
alter table public.import_batches enable row level security;
alter table public.channel_notes enable row level security;
alter table public.video_reviews enable row level security;
alter table public.shared_links enable row level security;

-- Profiles policies
create policy "profiles_select_own" on public.profiles
  for select to authenticated using (auth.uid() = id);
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated with check (auth.uid() = id);
create policy "profiles_update_own" on public.profiles
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- Standard owner-isolated policies across all 14 workspace tables
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'channels', 'videos', 'script_versions', 'thumbnails', 'assets',
    'competitors', 'competitor_videos', 'channel_snapshots', 'tasks',
    'activity_logs', 'import_batches', 'channel_notes', 'video_reviews', 'shared_links'
  ] loop
    execute format('drop policy if exists "%1$s_select_own" on public.%1$s', tbl);
    execute format('create policy "%1$s_select_own" on public.%1$s for select to authenticated using (auth.uid() = user_id)', tbl);

    execute format('drop policy if exists "%1$s_insert_own" on public.%1$s', tbl);
    execute format('create policy "%1$s_insert_own" on public.%1$s for insert to authenticated with check (auth.uid() = user_id)', tbl);

    execute format('drop policy if exists "%1$s_update_own" on public.%1$s', tbl);
    execute format('create policy "%1$s_update_own" on public.%1$s for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)', tbl);

    execute format('drop policy if exists "%1$s_delete_own" on public.%1$s', tbl);
    execute format('create policy "%1$s_delete_own" on public.%1$s for delete to authenticated using (auth.uid() = user_id)', tbl);
  end loop;
end $$;

-- Secure public share lookup RPC (no direct anonymous SELECT on shared_links)
create or replace function public.get_public_share(p_share_id text)
returns table (
  id text,
  channel_name text,
  title text,
  stage text,
  hook text,
  summary text,
  script_body text,
  edit_notes text,
  edit_specs jsonb,
  thumbnail_url text,
  drive_link text,
  publish_at text,
  include_script boolean,
  include_edit_notes boolean,
  expires_at_ms bigint
)
language sql
security definer
set search_path = public
as $$
  select
    s.id,
    s.channel_name,
    s.title,
    s.stage,
    s.hook,
    s.summary,
    case when s.include_script then s.script_body else null end as script_body,
    case when s.include_edit_notes then s.edit_notes else null end as edit_notes,
    case when s.include_edit_notes then s.edit_specs else null end as edit_specs,
    s.thumbnail_url,
    s.drive_link,
    s.publish_at,
    s.include_script,
    s.include_edit_notes,
    s.expires_at_ms
  from public.shared_links s
  where s.id = p_share_id
    and s.revoked = false
    and s.expires_at_ms > (extract(epoch from timezone('utc', now())) * 1000)::bigint
  limit 1;
$$;

revoke all on function public.get_public_share(text) from public;
grant execute on function public.get_public_share(text) to anon, authenticated;

-- Ensure authenticated users have table privileges (RLS still enforces per-row uid isolation)
-- and anonymous users have zero direct table privileges.
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select, insert, update on public.profiles to authenticated;
