#!/bin/sh
# Are the checks worth anything? Take one part of the lock away, expect check-envelopes.mjs to notice, put it back, and
# go on with the next part. The last part is not put back: run `aws amplifygen3 local reset` afterwards. CI throws the
# database away. Never run this against a deployed backend.
set -u
failed=0
sql() { aws amplifygen3 local db query "$1" >/dev/null || { echo "could not run: $1"; exit 1; }; }
without() { # $1: what is taken away, $2: the SQL, $3: the check that has to fail, $4: the SQL that puts it back
  sql "$2"
  log=$(mktemp)
  sh scripts/check-seal.sh scripts/check-envelopes.mjs > "$log" 2>&1
  if grep -q "^FAIL  $3" "$log"; then echo "NOTICED  $1 ($(grep -c '^FAIL' "$log") checks failed)"
  else echo "MISSED   $1"; cat "$log"; failed=1; fi
  [ -z "$4" ] || sql "$4"
}
# A check that is red already proves nothing when it fails, so everything has to be green first.
sh scripts/check-seal.sh scripts/check-envelopes.mjs > /dev/null 2>&1 || { echo "MISSED   the checks fail with the lock in place"; exit 1; }
without 'a date that cannot be moved' \
  "grant update (opens_at) on public.children to authenticated; create policy move_date on public.children for update to authenticated using ((select auth.uid()) = parent_id) with check ((select auth.uid()) = parent_id)" \
  'the opening date cannot be moved' \
  "drop policy move_date on public.children; revoke update (opens_at) on public.children from authenticated"
without 'the closed table, with a date in a policy instead' \
  "grant select on public.answers to authenticated; create policy by_date on public.answers for select to authenticated using (exists (select 1 from public.envelopes e join public.children c on c.id = e.child_id where e.id = envelope_id and c.opens_at <= now() and c.parent_id = (select auth.uid())))" \
  'the table of answers is closed to the parent' \
  "drop policy by_date on public.answers; revoke select on public.answers from authenticated"
without 'the look at the clock' \
  "$(sed -n '/^create function public.open_answers/,/^end \$\$;/p' migrations/20261223212000_create_yearly_envelopes.sql | sed 's/^create function/create or replace function/; /c.opens_at <= now()/d')" \
  'BEFORE: the parent gets no recording and no words' \
  ''
exit $failed
