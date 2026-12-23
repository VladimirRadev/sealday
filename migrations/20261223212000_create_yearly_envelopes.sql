-- create yearly envelopes
-- Once a year a child answers five questions. The answers go into one envelope, and every envelope
-- of that child opens at the same moment: 07:00 on the eighteenth birthday. Until then the database
-- gives the recording and its words to nobody, the parent included, on its own clock.
--
-- seal_envelope() is the only way in for an answer, open_answers() is the only way out, and nobody
-- has any right on the table itself.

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
-- 18 years ahead at most.
create policy "children_insert_own" on public.children for insert to authenticated
  with check (
    (select auth.uid()) = parent_id
    and opens_at > now() and opens_at < now() + interval '18 years 2 days'
  );
create policy "children_delete_own" on public.children for delete to authenticated
  using ((select auth.uid()) = parent_id);

-- No update grant on any table: a date cannot be moved, an envelope cannot be given to another child.
grant select on public.children to anon, authenticated;
grant insert (name, opens_at) on public.children to authenticated;
grant delete on public.children to authenticated;

-- 12 children for one account: a shelf for a family, not free storage. A trigger and not a policy, because a policy
-- does not see the other rows of the same insert. The lock makes parallel requests of one account wait for each other.
create schema private; -- the Data API does not serve it
create function private.limit_children() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(coalesce(auth.uid(), '')));
  if (select count(*) from public.children where parent_id = auth.uid()) > 12 then
    raise exception 'one account can have 12 children at most' using errcode = '23514';
  end if;
  return null;
end $$;
revoke execute on function private.limit_children() from public;
create trigger limit_children after insert on public.children
  for each statement execute function private.limit_children();

-- The child's age in full years, from the opening moment (07:00 on the 18th birthday). src/lib/time.ts counts the
-- same way for the screen, and scripts/check-envelopes.mjs compares the two.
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
create policy "envelopes_delete_own" on public.envelopes for delete to authenticated
  using (exists (
    select 1 from public.children c where c.id = child_id and c.parent_id = (select auth.uid())
  ));

grant select on public.envelopes to anon, authenticated;
grant delete on public.envelopes to authenticated;

create table public.answers (
  envelope_id uuid not null references public.envelopes(id) on delete cascade,
  question_no int not null check (question_no between 1 and 5),
  question    text not null check (char_length(question) between 1 and 120),
  words       text check (char_length(words) between 1 and 500),
  -- shortcut: recordings live in Postgres because Amplify Gen 3 has no file storage. 30 s of speech is
  -- 150 to 180 kB and the free plan holds 1 GB; move them to S3 when the database gets near its limit.
  audio       bytea check (octet_length(audio) between 1 and 600000),
  audio_type  text check (audio_type in ('audio/mp4', 'audio/webm', 'audio/ogg')),
  primary key (envelope_id, question_no),
  check (words is not null or audio is not null),
  check ((audio is null) = (audio_type is null))
);
-- Row level security is on, and there is no policy and no grant: nobody can read, filter or count this table.
-- A date in a select policy would not be enough. Postgres may compare a text or bytea column before it looks at the
-- policy, and then response times and estimated row counts tell whether a guess about a sealed answer was right.
alter table public.answers enable row level security;

-- The way in. Closes an envelope in one transaction: all of its answers, or nothing. Nothing can be added later.
-- p_answers: [{"question_no": 1, "question": "...", "words": "...", "audio": "<hex>", "audio_type": "audio/mp4"}]
create function public.seal_envelope(p_child_id uuid, p_answers jsonb) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  insert into public.envelopes (child_id, age)
  select c.id, public.age_at(c.opens_at) from public.children c
  where c.id = p_child_id and c.parent_id = (select auth.uid()) and c.opens_at > now()
  returning id into v_id;
  if v_id is null then
    raise exception 'this shelf is not yours, or it is open already' using errcode = '42501';
  end if;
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

-- THE LOCK. The way out: it looks at the clock and at the caller first, and only then at the answers.
create function public.open_answers(p_child_id uuid, p_question_no int default null)
returns table (age int, question_no int, question text, words text, audio bytea, audio_type text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.children c
    where c.id = p_child_id
      and c.opens_at <= now()
      and (c.parent_id is null or c.parent_id = (select auth.uid()))
  ) then
    return; -- an empty list
  end if;
  return query
    select e.age, a.question_no, a.question, a.words, a.audio, a.audio_type
    from public.envelopes e join public.answers a on a.envelope_id = e.id
    where e.child_id = p_child_id and (p_question_no is null or a.question_no = p_question_no)
    order by e.age, a.question_no;
end $$;
revoke execute on function public.open_answers(uuid, int) from public;
grant execute on function public.open_answers(uuid, int) to anon, authenticated;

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
