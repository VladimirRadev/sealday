-- open letters through one function
-- A date in a select policy hides a sealed letter, but it does not hide it well enough: Postgres may compare a text
-- column before it looks at the policy, so the response time could tell its author or its recipient
-- whether a guess about the words was right. So nobody may read the table any more. One function looks at
-- the clock and at the caller first, and only then at the letter.
revoke select on public.letter_bodies from authenticated;
drop policy "bodies_select_when_open" on public.letter_bodies;

-- The same for the way in: a letter and its words are written together or not at all. With an insert right on the two
-- tables an author could have sealed an empty letter and added the words later.
revoke insert (title, recipient_label, seal_color, open_at) on public.letters from authenticated;
revoke insert (letter_id, body) on public.letter_bodies from authenticated;
drop policy "letters_insert_own_future" on public.letters;
drop policy "bodies_insert_own_sealed" on public.letter_bodies;

create or replace function public.seal_letter(
  p_title text, p_body text, p_open_at timestamptz,
  p_recipient_label text default 'Future me', p_seal_color text default 'crimson'
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'sign in to seal a letter' using errcode = '42501';
  end if;
  if p_open_at is null or p_open_at <= now() then
    raise exception 'the opening time must be in the future' using errcode = '23514';
  end if;
  insert into public.letters (title, recipient_label, seal_color, open_at) -- author_id and author_name: the defaults
  values (p_title, p_recipient_label, p_seal_color, p_open_at)
  returning id into v_id;
  insert into public.letter_bodies (letter_id, body) values (v_id, p_body);
  return v_id;
end $$;

create function public.open_letter(p_letter_id uuid) returns table (body text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.letters l
    where l.id = p_letter_id
      and l.open_at <= now()
      and ((select auth.uid()) = l.author_id or (select auth.uid()) = l.recipient_id)
  ) then
    return; -- an empty list
  end if;
  return query select b.body from public.letter_bodies b where b.letter_id = p_letter_id;
end $$;
revoke execute on function public.open_letter(uuid) from public, anon;
grant execute on function public.open_letter(uuid) to authenticated;
