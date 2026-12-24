-- create sealed letters
-- A letter is two rows: the envelope (public.letters), which its author and its
-- recipient can see at once, and the body (public.letter_bodies), which row level
-- security hides from everyone, the author included, until open_at has passed on
-- the database's clock. Nothing in the browser decides when a letter opens.

create table public.letters (
  id              uuid primary key default gen_random_uuid(),
  author_id       text not null default auth.uid() references auth."user"(id) on delete cascade,
  author_name     text not null default coalesce(auth.jwt()->>'name', ''),
  recipient_id    text references auth."user"(id) on delete set null,
  recipient_label text not null default 'Future me' check (char_length(recipient_label) between 1 and 80),
  title           text not null check (char_length(title) between 1 and 120),
  seal_color      text not null default 'crimson'
                  check (seal_color in ('crimson', 'forest', 'navy', 'gold', 'plum')),
  open_at         timestamptz not null,
  sealed_at       timestamptz not null default now(),
  claim_token     uuid not null unique default gen_random_uuid()
);

create index letters_author_id_idx on public.letters (author_id);
create index letters_recipient_id_idx on public.letters (recipient_id);

alter table public.letters enable row level security;

create policy "letters_select_author_or_recipient" on public.letters for select to authenticated
  using ((select auth.uid()) = author_id or (select auth.uid()) = recipient_id);
-- A new letter must open in the future: you cannot seal something already open.
create policy "letters_insert_own_future" on public.letters for insert to authenticated
  with check ((select auth.uid()) = author_id and open_at > now());
create policy "letters_delete_own" on public.letters for delete to authenticated
  using ((select auth.uid()) = author_id);

-- No update grant at all: a sealed envelope cannot be re-dated or re-addressed.
-- Column grants keep author_name, sealed_at, claim_token and recipient_id out of the client's hands.
grant select on public.letters to authenticated;
grant insert (title, recipient_label, seal_color, open_at) on public.letters to authenticated;
grant delete on public.letters to authenticated;

create table public.letter_bodies (
  letter_id uuid primary key references public.letters(id) on delete cascade,
  body      text not null check (char_length(body) between 1 and 20000)
);

alter table public.letter_bodies enable row level security;

-- The time lock. The body row is visible only once the database's now() has reached open_at.
create policy "bodies_select_when_open" on public.letter_bodies for select to authenticated
  using (exists (
    select 1 from public.letters l
    where l.id = letter_id
      and l.open_at <= now()
      and ((select auth.uid()) = l.author_id or (select auth.uid()) = l.recipient_id)
  ));
create policy "bodies_insert_own_sealed" on public.letter_bodies for insert to authenticated
  with check (exists (
    select 1 from public.letters l
    where l.id = letter_id and l.author_id = (select auth.uid()) and l.open_at > now()
  ));

grant select on public.letter_bodies to authenticated;
grant insert (letter_id, body) on public.letter_bodies to authenticated;

-- Seal a letter in one transaction: the envelope and its body, or nothing.
-- security invoker: it runs with the caller's grants and policies above.
create function public.seal_letter(
  p_title text, p_body text, p_open_at timestamptz,
  p_recipient_label text default 'Future me', p_seal_color text default 'crimson'
) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare v_id uuid;
begin
  insert into public.letters (title, recipient_label, seal_color, open_at)
  values (p_title, p_recipient_label, p_seal_color, p_open_at)
  returning id into v_id;
  insert into public.letter_bodies (letter_id, body) values (v_id, p_body);
  return v_id;
end $$;
revoke execute on function public.seal_letter(text, text, timestamptz, text, text) from public, anon;
grant execute on function public.seal_letter(text, text, timestamptz, text, text) to authenticated;

-- The recipient claims a letter with the link its author shared. security definer, because
-- the recipient cannot see the row before claiming it; it checks auth.uid() itself, touches
-- only an unclaimed letter of another author, and returns only the letter's id.
create function public.claim_letter(p_token uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid text := (select auth.uid());
  v_id  uuid;
begin
  if v_uid is null then
    raise exception 'sign in to claim a letter' using errcode = '42501';
  end if;
  update public.letters set recipient_id = v_uid
   where claim_token = p_token and recipient_id is null and author_id <> v_uid
   returning id into v_id;
  if v_id is null then
    select id into v_id from public.letters where claim_token = p_token and recipient_id = v_uid;
  end if;
  return v_id; -- null: unknown link, your own letter, or already claimed by someone else
end $$;
revoke execute on function public.claim_letter(uuid) from public, anon;
grant execute on function public.claim_letter(uuid) to authenticated;

-- What the claim page shows before sign-in: the envelope only, never the title or the body.
create function public.peek_letter(p_token uuid)
returns table (author_name text, recipient_label text, seal_color text, open_at timestamptz, claimed boolean)
language sql stable security definer set search_path = ''
as $$
  select l.author_name, l.recipient_label, l.seal_color, l.open_at, l.recipient_id is not null
  from public.letters l where l.claim_token = p_token
$$;
revoke execute on function public.peek_letter(uuid) from public;
grant execute on function public.peek_letter(uuid) to anon, authenticated;

-- The database's clock, so every countdown on screen follows the clock that decides.
create function public.server_now() returns timestamptz
language sql stable set search_path = ''
as $$ select now() $$;
revoke execute on function public.server_now() from public;
grant execute on function public.server_now() to anon, authenticated;
