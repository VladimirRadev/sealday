-- The author's name comes from the sign-up name in the token, which the API does not limit:
-- cut it to 80 characters when a letter is sealed, and refuse longer values outright.
alter table public.letters
  alter column author_name set default left(coalesce(auth.jwt() ->> 'name', ''), 80);

alter table public.letters
  add constraint letters_author_name_length check (char_length(author_name) <= 80);
