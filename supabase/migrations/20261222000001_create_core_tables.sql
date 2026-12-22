-- ZeroDaily: news items, their contents, the agent's log, the glossary,
-- and a private counter that limits chat use.

create table public.items (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (char_length(title) <= 120),
  summary text not null check (char_length(summary) <= 300),
  takeaway text check (char_length(takeaway) <= 300),
  severity text not null check (severity in ('urgent', 'interesting', 'study')),
  source_name text,
  source_url text check (source_url ~ '^https://'),
  cover jsonb,
  published_on date not null default current_date,
  is_sample boolean not null default false,
  created_at timestamptz not null default now()
);
comment on column public.items.cover is 'Scene for the drawing library in docs/js/art.js. Data only, never raw SVG.';

create table public.contents (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items (id) on delete cascade,
  kind text not null check (kind in ('podcast', 'story', 'comic')),
  body jsonb not null,
  minutes integer check (minutes between 1 and 60),
  audio_url text check (audio_url ~ '^https://'),
  created_at timestamptz not null default now(),
  unique (item_id, kind)
);
comment on column public.contents.body is
  'podcast: {"lines": [text]}. story: {"paragraphs": [text]}. comic: {"panels": [{"caption", "speech", "alt", "scene"}]}.';

create table public.agent_log (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null,
  run_at timestamptz not null default now(),
  article_title text not null,
  article_url text check (article_url ~ '^https://'),
  decision text not null check (decision in ('skip', 'content', 'content_and_email', 'content_and_event')),
  reason text not null,
  skills text[] not null default '{}',
  action jsonb,
  item_id uuid references public.items (id) on delete set null,
  is_sample boolean not null default false
);
comment on column public.agent_log.action is
  'What the agent did outside the app: {"type": "email_draft", "to", "subject", "body"} or {"type": "calendar_event", "title", "starts_at"}.';

create table public.glossary (
  id uuid primary key default gen_random_uuid(),
  term text not null unique,
  term_en text not null,
  explanation text not null,
  example text
);

create table public.chat_usage (
  day date not null default current_date,
  visitor text not null,
  questions integer not null default 0,
  primary key (day, visitor)
);
comment on table public.chat_usage is 'Private. visitor is a daily salted hash, never an address. "all" is the total for the day.';

create index items_published_on_idx on public.items (published_on desc);
create index agent_log_run_at_idx on public.agent_log (run_at desc);
create index agent_log_item_id_idx on public.agent_log (item_id);

-- The public can read and nothing else. Only the agent and the chat server write.
alter table public.items enable row level security;
alter table public.contents enable row level security;
alter table public.agent_log enable row level security;
alter table public.glossary enable row level security;
alter table public.chat_usage enable row level security;

revoke all on public.items, public.contents, public.agent_log, public.glossary, public.chat_usage from anon, authenticated;
grant select on public.items, public.contents, public.agent_log, public.glossary to anon, authenticated;
grant all on public.items, public.contents, public.agent_log, public.glossary, public.chat_usage to service_role;

create policy "Anyone can read items" on public.items for select to anon, authenticated using (true);
create policy "Anyone can read contents" on public.contents for select to anon, authenticated using (true);
create policy "Anyone can read the agent log" on public.agent_log for select to anon, authenticated using (true);
create policy "Anyone can read the glossary" on public.glossary for select to anon, authenticated using (true);

-- Counts one question. Returns false once the visitor or the whole site is over the limit.
create function public.count_question(p_visitor text, p_visitor_limit integer, p_total_limit integer)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_visitor integer;
  v_total integer;
begin
  insert into public.chat_usage as u (day, visitor, questions) values (current_date, p_visitor, 1)
  on conflict (day, visitor) do update set questions = u.questions + 1
  returning u.questions into v_visitor;

  if v_visitor > p_visitor_limit then
    return false;
  end if;

  insert into public.chat_usage as u (day, visitor, questions) values (current_date, 'all', 1)
  on conflict (day, visitor) do update set questions = u.questions + 1
  returning u.questions into v_total;

  delete from public.chat_usage where day < current_date - 7;
  return v_total <= p_total_limit;
end;
$$;

revoke execute on function public.count_question(text, integer, integer) from public, anon, authenticated;
grant execute on function public.count_question(text, integer, integer) to service_role;
