-- open letters through one function
-- A date in a select policy hides a sealed letter, but it does not hide it well enough: Postgres may compare a text
-- column before it looks at the policy, so response times and estimated row counts could tell its author or its
-- recipient whether a guess about the words was right. So nobody may read the table any more. One function looks at
-- the clock and at the caller first, and only then at the letter.
revoke select on public.letter_bodies from authenticated;
drop policy "bodies_select_when_open" on public.letter_bodies;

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
