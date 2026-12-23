#!/bin/sh
# Are the checks worth anything? Take one part of the lock away at a time and expect check-envelopes.mjs to
# notice. It leaves the LOCAL database unlocked: run `aws amplifygen3 local reset` afterwards. CI throws it away.
set -u
failed=0
without() { # $1: what is taken away, $2: the SQL, $3: the check that has to fail
  aws amplifygen3 local db query "$2" >/dev/null || { echo "could not change the database: $1"; exit 1; }
  log=$(mktemp)
  sh scripts/check-seal.sh scripts/check-envelopes.mjs > "$log" 2>&1
  if grep -q "^FAIL  $3" "$log"; then echo "NOTICED  $1 ($(grep -c '^FAIL' "$log") checks failed)"
  else echo "MISSED   $1"; cat "$log"; failed=1; fi
}
without 'the closing moment in the insert policy' \
  "alter policy answers_insert_while_sealing on public.answers with check (exists (select 1 from public.envelopes e join public.children c on c.id = e.child_id where e.id = envelope_id and c.parent_id = (select auth.uid()) and c.opens_at > now()))" \
  'nothing can be slipped into a closed envelope'
without 'the missing right to change a date' \
  "grant update (opens_at) on public.children to authenticated; create policy move_date on public.children for update to authenticated using ((select auth.uid()) = parent_id) with check ((select auth.uid()) = parent_id)" \
  'the opening date cannot be moved'
without 'the opening date in the read policy' \
  "alter policy answers_select_when_open on public.answers using (exists (select 1 from public.envelopes e join public.children c on c.id = e.child_id where e.id = envelope_id and (c.parent_id is null or c.parent_id = (select auth.uid()))))" \
  'BEFORE: the parent gets no recording and no words'
exit $failed
