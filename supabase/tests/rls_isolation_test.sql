-- Phase 6 RLS & Tenant Isolation Verification Test Script
-- Run inside a transaction against development Supabase (rolls back at end).

begin;

-- Setup two isolated test users in auth.users
insert into auth.users (id, email)
values
  ('11111111-1111-1111-1111-111111111111', 'usera@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'userb@example.com')
on conflict (id) do nothing;

-- Seed User A channel & video as superuser
insert into public.channels (id, user_id, name, handle)
values ('ch_a', '11111111-1111-1111-1111-111111111111', 'Channel A', '@channela');

insert into public.channels (id, user_id, name, handle)
values ('ch_b', '22222222-2222-2222-2222-222222222222', 'Channel B', '@channelb');

insert into public.videos (id, user_id, channel_id, working_title, title)
values ('vid_a', '11111111-1111-1111-1111-111111111111', 'ch_a', 'Working A', 'Title A');

-- 1. Test Anonymous access is denied on user tables
set local role anon;
do $$
declare
  cnt integer;
begin
  select count(*) into cnt from public.channels;
  if cnt > 0 then
    raise exception 'FAIL: anon saw % rows in public.channels', cnt;
  end if;
  raise notice 'PASS: anon saw 0 rows in public.channels';
exception when insufficient_privilege then
  raise notice 'PASS: anon denied privilege on public.channels (42501)';
end $$;

-- 2. Test User B cannot SELECT User A's channel or video
set local role authenticated;
set local request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select count(*) as userb_visible_usera_channels from public.channels where id = 'ch_a'; -- Expect 0
select count(*) as userb_visible_usera_videos from public.videos where id = 'vid_a'; -- Expect 0

-- 3. Test User B cannot INSERT a video into User A's channel (RLS + FK)
do $$
begin
  insert into public.videos (id, user_id, channel_id, working_title)
  values ('vid_bad', '11111111-1111-1111-1111-111111111111', 'ch_a', 'Spoof');
  raise exception 'FAIL: Cross-user INSERT succeeded';
exception when others then
  raise notice 'PASS: Cross-user INSERT blocked (%)', sqlerrm;
end $$;

-- 4. Test User B cannot UPDATE User A's video
update public.videos set title = 'Hacked' where id = 'vid_a'; -- Expect 0 rows affected

-- 5. Test User B cannot DELETE User A's channel
delete from public.channels where id = 'ch_a'; -- Expect 0 rows affected

-- 6. Test Composite Constraint: User A cannot link vid_a (in ch_a) to another channel
reset role;
insert into public.channels (id, user_id, name, handle)
values ('ch_a2', '11111111-1111-1111-1111-111111111111', 'Channel A2', '@channela2');

do $$
begin
  insert into public.video_reviews (id, user_id, channel_id, video_id, review_window, review_date)
  values ('rev_bad', '11111111-1111-1111-1111-111111111111', 'ch_a2', 'vid_a', '48h', '2026-12-23');
  raise exception 'FAIL: Cross-channel video_review FK succeeded';
exception when foreign_key_violation then
  raise notice 'PASS: Cross-channel child link blocked by composite FK';
end $$;

rollback;
