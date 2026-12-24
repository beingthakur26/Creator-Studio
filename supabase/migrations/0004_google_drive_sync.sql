-- Stage 3: Google Drive Automatic Organisation & Idea/Script Sync Metadata
-- Supabase remains the primary source of truth; Drive stores organised Markdown copies.

alter table public.google_integrations
  add column if not exists root_folder_id text,
  add column if not exists root_folder_url text,
  add column if not exists channels_folder_id text;

alter table public.channels
  add column if not exists drive_folder_id text,
  add column if not exists drive_folder_url text,
  add column if not exists drive_subfolders jsonb not null default '{}'::jsonb;

alter table public.videos
  add column if not exists drive_idea_file_id text,
  add column if not exists drive_idea_file_url text,
  add column if not exists drive_script_file_id text,
  add column if not exists drive_script_file_url text,
  add column if not exists drive_sync_status text not null default 'idle'
    check (drive_sync_status in ('idle', 'synced', 'error')),
  add column if not exists drive_sync_error text,
  add column if not exists drive_synced_at timestamptz;
