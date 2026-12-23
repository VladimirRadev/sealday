-- create yearly envelopes
-- Once a year a child answers five questions. The answers go into one envelope, and every envelope
-- of that child opens at the same moment: 07:00 on the eighteenth birthday. Until then row level
-- security gives the recording and its words to nobody, the parent included, on the database's clock.

-- As little about the child as possible: a first name or nickname, and the opening moment.
create table public.children (
  id        uuid primary key default gen_random_uuid(),
  -- Null only for the made-up example at the end of this file: no client may write this column.
  parent_id text default auth.uid() references auth."user"(id) on delete cascade,
  name      text not null check (char_length(name) between 1 and 40),
  opens_at  timestamptz not null
);
create index children_parent_id_idx on public.children (parent_id);
alter table public.children enable row level security;

create policy "children_select_own_or_example" on public.children for select to anon, authenticated
  using (parent_id is null or (select auth.uid()) = parent_id);
-- A policy cannot count rows of its own table (42P17), so this function does it. It lives outside
-- public, where the Data API does not serve it, and counts only the caller's own rows.
create schema private;
create function private.my_children() returns bigint
language sql stable security definer set search_path = ''
as $$ select count(*) from public.children where parent_id = (select auth.uid()) $$;
revoke execute on function private.my_children() from public;
grant usage on schema private to authenticated;
grant execute on function private.my_children() to authenticated;

-- 18 years ahead at most, and 12 rows for one account: a shelf for a family, not free storage.
create policy "children_insert_own" on public.children for insert to authenticated
  with check (
    (select auth.uid()) = parent_id
    and opens_at > now() and opens_at < now() + interval '18 years 2 days'
    and (select private.my_children()) < 12
  );
create policy "children_delete_own" on public.children for delete to authenticated
  using ((select auth.uid()) = parent_id);

-- No update grant on any of the three tables: a date cannot be moved, an answer cannot be changed.
grant select on public.children to anon, authenticated;
grant insert (name, opens_at) on public.children to authenticated;
grant delete on public.children to authenticated;

-- The child's age in full years, from the opening moment (07:00 on the 18th birthday).
create function public.age_at(p_opens_at timestamptz, p_at timestamptz default now()) returns int
language sql stable set search_path = ''
as $$
  select extract(year from pg_catalog.age(
    p_at at time zone 'UTC',
    (p_opens_at - interval '7 hours') at time zone 'UTC' - interval '18 years'))::int
$$;
revoke execute on function public.age_at(timestamptz, timestamptz) from public;
grant execute on function public.age_at(timestamptz, timestamptz) to authenticated;

create table public.envelopes (
  id        uuid primary key default gen_random_uuid(),
  child_id  uuid not null references public.children(id) on delete cascade,
  age       int not null check (age between 0 and 18),
  sealed_at timestamptz not null default now(),
  unique (child_id, age) -- one envelope for each year
);
alter table public.envelopes enable row level security;

create policy "envelopes_select_own_or_example" on public.envelopes for select to anon, authenticated
  using (exists (
    select 1 from public.children c
    where c.id = child_id and (c.parent_id is null or c.parent_id = (select auth.uid()))
  ));
create policy "envelopes_insert_this_year" on public.envelopes for insert to authenticated
  with check (exists (
    select 1 from public.children c
    where c.id = child_id and c.parent_id = (select auth.uid())
      and c.opens_at > now() and age = public.age_at(c.opens_at)
  ));
create policy "envelopes_delete_own" on public.envelopes for delete to authenticated
  using (exists (
    select 1 from public.children c where c.id = child_id and c.parent_id = (select auth.uid())
  ));

grant select on public.envelopes to anon, authenticated;
grant insert (child_id, age) on public.envelopes to authenticated;
grant delete on public.envelopes to authenticated;

create table public.answers (
  envelope_id uuid not null references public.envelopes(id) on delete cascade,
  question_no int not null check (question_no between 1 and 5),
  question    text not null check (char_length(question) between 1 and 120),
  words       text check (char_length(words) between 1 and 500),
  -- shortcut: recordings live in Postgres because Amplify Gen 3 has no file storage. 30 s of speech is
  -- about 180 kB and the free plan holds 1 GB; move them to S3 when the database gets near its limit.
  audio       bytea check (octet_length(audio) between 1 and 600000),
  audio_type  text check (audio_type in ('audio/mp4', 'audio/webm', 'audio/ogg')),
  primary key (envelope_id, question_no),
  check (words is not null or audio is not null),
  check ((audio is null) = (audio_type is null))
);
alter table public.answers enable row level security;

-- THE LOCK. A recording and its words leave the database only once now() has reached opens_at.
create policy "answers_select_when_open" on public.answers for select to anon, authenticated
  using (exists (
    select 1 from public.envelopes e join public.children c on c.id = e.child_id
    where e.id = envelope_id
      and c.opens_at <= now()
      and (c.parent_id is null or c.parent_id = (select auth.uid()))
  ));
-- sealed_at = now() holds only inside the transaction that made the envelope: once it is closed,
-- nothing can be slipped into it.
create policy "answers_insert_while_sealing" on public.answers for insert to authenticated
  with check (exists (
    select 1 from public.envelopes e join public.children c on c.id = e.child_id
    where e.id = envelope_id and e.sealed_at = now()
      and c.parent_id = (select auth.uid()) and c.opens_at > now()
  ));

grant select on public.answers to anon, authenticated;
grant insert (envelope_id, question_no, question, words, audio, audio_type) on public.answers to authenticated;

-- Close an envelope in one transaction: all of its answers, or nothing.
-- security invoker: it runs with the caller's grants and the policies above.
-- p_answers: [{"question_no": 1, "question": "...", "words": "...", "audio": "<hex>", "audio_type": "audio/mp4"}]
create function public.seal_envelope(p_child_id uuid, p_answers jsonb) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare v_id uuid;
begin
  insert into public.envelopes (child_id, age)
  select c.id, public.age_at(c.opens_at) from public.children c where c.id = p_child_id
  returning id into v_id;
  insert into public.answers (envelope_id, question_no, question, words, audio, audio_type)
  select v_id, a.question_no, a.question, nullif(btrim(a.words), ''), decode(a.audio, 'hex'), a.audio_type
  from jsonb_to_recordset(p_answers)
    as a(question_no int, question text, words text, audio text, audio_type text);
  if not found then
    raise exception 'an envelope needs at least one answer' using errcode = '23514';
  end if;
  return v_id;
end $$;
revoke execute on function public.seal_envelope(uuid, jsonb) from public, anon;
grant execute on function public.seal_envelope(uuid, jsonb) to authenticated;

-- A made-up child, so that a visitor without an account can try the lock on a real row.
-- Her answers are below in plain sight, and the database still refuses to hand them out before 2041.
insert into public.children (id, parent_id, name, opens_at)
values ('00000000-0000-4000-8000-000000002041', null, 'Mila (made-up example)', '2041-04-02 07:00+00');
insert into public.envelopes (id, child_id, age, sealed_at)
values ('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000002041', 3, '2026-04-02 15:00+00');
insert into public.answers (envelope_id, question_no, question, words) values
  ('00000000-0000-4000-8000-000000000003', 1, 'What do you want to be?', 'A bus.'),
  ('00000000-0000-4000-8000-000000000003', 2, 'What makes you laugh?', 'Papa''s nose. Do it again.'),
  ('00000000-0000-4000-8000-000000000003', 3, 'What scares you?', 'The vacuum cleaner.'),
  ('00000000-0000-4000-8000-000000000003', 4, 'What do you love most right now?', 'Blue.'),
  ('00000000-0000-4000-8000-000000000003', 5, 'What do you want to tell yourself at eighteen?', 'Hello, me!');
