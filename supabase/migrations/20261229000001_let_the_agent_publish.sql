-- The nightly agent saves its decisions with one function, and waiting recordings start by themselves.

-- The same article is never published twice, even if a run starts again.
create unique index items_source_url_idx on public.items (source_url) where source_url is not null;

-- How many lines a content has on the page. The recording must have the same number.
create function public.count_lines(p_kind text, p_body jsonb)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case p_kind
    when 'podcast' then jsonb_array_length(p_body -> 'lines')
    when 'story' then jsonb_array_length(p_body -> 'paragraphs')
    when 'comic' then (
      select count(*)::integer
      from jsonb_array_elements(p_body -> 'panels') as panel, unnest(array[panel ->> 'caption', panel ->> 'speech']) as line
      where line <> ''
    )
  end;
$$;

-- Saves decisions of one run: all of them, or none if something is wrong.
-- p_decisions: [{"title", "url", "decision", "reason", "skills", "action",
--   "item": {"slug", "title", "summary", "takeaway", "severity", "source_name", "cover",
--     "contents": [{"kind", "body", "spoken": [line with nikud]}]}}]. A skipped article has no item.
create function public.publish_decisions(p_run_id uuid, p_decisions jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  d jsonb;
  c jsonb;
  v_item uuid;
  v_content uuid;
  v_place integer := 0;
begin
  for d in select * from jsonb_array_elements(p_decisions) loop
    v_item := null;
    if (d ->> 'decision' = 'skip') = (d ? 'item') then
      raise exception 'A skipped article has no item, and any other article must have one: %', d ->> 'title';
    end if;
    if d ? 'item' then
      if coalesce(jsonb_array_length(d -> 'item' -> 'contents'), 0) = 0 then
        raise exception 'No contents: %', d ->> 'title';
      end if;
      insert into public.items (slug, title, summary, takeaway, severity, source_name, source_url, cover, published_on)
      select i ->> 'slug', i ->> 'title', i ->> 'summary', i ->> 'takeaway', i ->> 'severity', i ->> 'source_name',
        d ->> 'url', i -> 'cover', (now() at time zone 'Asia/Jerusalem')::date
      from (select d -> 'item' as i) as source
      returning id into v_item;

      for c in select * from jsonb_array_elements(d -> 'item' -> 'contents') loop
        if public.count_lines(c ->> 'kind', c -> 'body') is distinct from jsonb_array_length(c -> 'spoken') then
          raise exception 'The page and the recording have a different number of lines: %, %', d ->> 'title', c ->> 'kind';
        end if;
        insert into public.contents (item_id, kind, body) values (v_item, c ->> 'kind', c -> 'body') returning id into v_content;
        insert into public.recordings (content_id, lines, created_at)
        values (v_content, c -> 'spoken', now() + v_place * interval '1 millisecond');
        v_place := v_place + 1;
      end loop;
    end if;

    insert into public.agent_log (run_id, article_title, article_url, decision, reason, skills, action, item_id)
    values (p_run_id, d ->> 'title', d ->> 'url', d ->> 'decision', d ->> 'reason',
      array(select jsonb_array_elements_text(coalesce(d -> 'skills', '[]'))), nullif(d -> 'action', 'null'), v_item);
  end loop;
  return jsonb_array_length(p_decisions);
end;
$$;

revoke execute on function public.count_lines(text, jsonb) from public, anon, authenticated;
revoke execute on function public.publish_decisions(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.count_lines(text, jsonb) to service_role;
grant execute on function public.publish_decisions(uuid, jsonb) to service_role;

-- Every minute: if a recording waits and none is being made now, wake the record function.
create extension if not exists pg_net;
create extension if not exists pg_cron;

select cron.schedule('record-waiting', '* * * * *', $$
  select net.http_post('https://yqcutlfynxghurtfrqkf.supabase.co/functions/v1/record', timeout_milliseconds := 150000)
  where exists (
    select from public.recordings
    where attempts < 3 and (status = 'waiting' or (status = 'working' and started_at < now() - interval '4 minutes'))
  ) and not exists (
    select from public.recordings where status = 'working' and started_at >= now() - interval '4 minutes'
  );
$$);
select cron.schedule('forget-old-cron-runs', '17 2 * * *', $$
  delete from cron.job_run_details where end_time < now() - interval '3 days';
$$);
