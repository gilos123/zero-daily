-- One recording for each content, made by the `record` function.
-- A row starts as "waiting". The function records it and turns it to "ready".

create table public.recordings (
  id uuid primary key default gen_random_uuid(),
  content_id uuid unique references public.contents (id) on delete cascade,
  voice text not null default 'Sulafat',
  lines jsonb not null check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) between 1 and 60),
  status text not null default 'waiting' check (status in ('waiting', 'working', 'ready', 'failed')),
  attempts integer not null default 0,
  started_at timestamptz,
  path text,
  seconds numeric,
  cues jsonb,
  checks jsonb,
  problem text,
  created_at timestamptz not null default now()
);
comment on table public.recordings is 'content_id is null for a voice sample.';
comment on column public.recordings.lines is 'The lines as they are spoken: like the text on the page, with nikud on words that can be read in two ways.';
comment on column public.recordings.cues is 'The second in which each line starts.';
comment on column public.recordings.checks is 'Measurements of the sound: peak, clipped samples, and clicks.';

-- The public sees only what the player needs, and only when it is ready.
alter table public.recordings enable row level security;
revoke all on public.recordings from anon, authenticated;
grant select (id, content_id, path, seconds, cues, status) on public.recordings to anon, authenticated;
grant all on public.recordings to service_role;
create policy "Anyone can read ready recordings" on public.recordings for select to anon, authenticated using (status = 'ready');

-- Hands one waiting recording to the function. A recording that got stuck is offered again, up to three times.
create function public.claim_recording()
returns setof public.recordings
language sql
security invoker
set search_path = ''
as $$
  update public.recordings set status = 'working', attempts = attempts + 1, started_at = now(), problem = null
  where id = (
    select id from public.recordings
    where attempts < 3 and (status = 'waiting' or (status = 'working' and started_at < now() - interval '4 minutes'))
    order by created_at
    limit 1
    for update skip locked
  )
  returning *;
$$;
revoke execute on function public.claim_recording() from public, anon, authenticated;
grant execute on function public.claim_recording() to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('audio', 'audio', true, 20971520, array['audio/wav']);
