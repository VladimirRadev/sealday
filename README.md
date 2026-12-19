# Sealday

[![CI](https://github.com/VladimirRadev/sealday/actions/workflows/ci.yml/badge.svg)](https://github.com/VladimirRadev/sealday/actions/workflows/ci.yml)

**Write it now. Open it when it matters.**

Sealday keeps a letter sealed until the day you choose: your daughter's 18th birthday, a year from today, the
morning after the exam. No signed-in user can get the words early, the person who wrote it included. The lock
is not a check in the app: it is a row level security policy in Postgres, on the database's own clock, so the
Data API itself answers `[]` until the day comes.

Built for the AWS **Amplify Your Ideas** competition, category **Personal Expression**, on **AWS Amplify Gen 3**
(hosting, managed Postgres, Better Auth sign-in and the Data API, all from one `amplify.jsonc`).

- Live app: added here after the first `aws amplifygen3 deploy`
- Video: added here after upload
- Licence: MIT

![Landing page](docs/screenshots/1-landing.png)

## Who it is for

Mira is a mother of a three-year-old. Today her daughter told her that the moon follows their car. Mira wants
her daughter to read about that day on her 18th birthday, in 2041, and she wants to be sure that nobody reads it
before then: not her daughter at fifteen, not Mira herself in a weak moment. Paper letters get lost or opened;
a note in a notes app can be read any day. Sealday gives her a letter with a real lock and a date on it.

The same need shows up for a letter to your future self, a note to a friend for the morning after an exam, or a
message for a partner on an anniversary.

## How it works

1. **Write.** Pick who it is for, write the letter, choose when it opens: in a minute (to try it), a week, a
   year, five years, a birthday at a given age, or any date. Choose a wax seal colour. Press **Seal it**.
2. **Give.** Each letter has a private link. The recipient opens it, sees the envelope (who it is from, who it
   is for, the countdown) but not the words, and keeps it on their shelf with one sign-up.
3. **Wait.** The shelf shows each sealed envelope with a live countdown that follows the database clock.
   **Try to read it now** sends the real Data API request and shows its real answer: `[]`.
4. **Open.** On the day the envelope opens and the letter unfolds for both the author and the recipient.

| Write | Claim link (signed out) | Shelf |
|---|---|---|
| ![Write](docs/screenshots/2-write.png) | ![Claim](docs/screenshots/3-claim.png) | ![Shelf](docs/screenshots/4-shelf.png) |

| Try to read it early | Opened on its day |
|---|---|
| ![Peek returns an empty list](docs/screenshots/5-peek.png) | ![Opened letter](docs/screenshots/6-opened.png) |

## The lock lives in the database

The schema is in [`migrations/`](migrations/): [`create_sealed_letters`](migrations/20261219143921_create_sealed_letters.sql) and a follow-up that limits the author's name to 80 characters.

- `letters` holds the envelope: title, recipient label, seal colour, `open_at`, the author and, once claimed,
  the recipient. Its select policy lets only the author and the recipient see it.
- `letter_bodies` holds the words. Its select policy lets a row out only when the matching letter has
  `open_at <= now()` **and** the caller is its author or recipient. `now()` is the database clock, so changing
  the clock on your laptop changes nothing.
- Nobody can move the date: there is no `update` grant on either table, so a re-date fails with `42501`.
  A new letter must open in the future (`with check (open_at > now())`), and a body can only be written while
  its letter is still sealed and only by its author.
- `author_name` is filled by the database from the signed-in user's token (the name they gave at sign-up, cut to
  80 characters); the client is not granted that column, so it cannot put a different name on a letter after
  signing in.
- `seal_letter()` writes the envelope and the body in one call (security invoker, so the policies above still
  apply). `claim_letter()` and `peek_letter()` are the only security definer functions; both set
  `search_path = ''` and return only envelope fields, never a body. `claim_letter()` requires a signed-in caller,
  refuses the author's own letter and a letter someone already kept. `peek_letter()` is open to signed-out
  visitors on purpose: whoever holds the link sees the author's name, the recipient label, the seal colour, the
  opening time and whether it was kept. The link carries a random 122-bit token in the URL fragment, so it is
  never sent to any server.

### What the lock does not cover

Row level security binds everyone who reaches the data through the app's Data API. It does not bind the
database owner: whoever runs the Amplify backend can read the table directly. Encrypting the body in the browser
with a key released only on the opening day would close that gap; it is the next step, not part of this
version.

### Measured

| Check | Result |
|---|---|
| RLS integration test against the real local Amplify backend (`npm run check:seal`): 3 throwaway users plus a signed-out client | **20/20 checks passed** |
| Unit tests for countdowns and opening dates, leap days included (`npm test`) | **10/10 passed** |
| `aws amplifygen3 local db lint` | `[]` (no findings) |
| Production bundle (`npm run build`) | 364 kB JS, 114 kB gzip |

The 20 checks: the author seals a letter; sees the envelope at once; cannot read the body early; cannot re-date
it (`42501`); cannot create a letter that opens in the past (`WRITE_CONFLICT`); cannot forge `author_name`
(`42501`); a 120-character sign-up name is cut to 80 on the envelope; a stranger sees nothing; a signed-out peek shows the envelope only; the author cannot claim their own
letter; the recipient claims it with the link; a third user cannot take it afterwards and still sees nothing;
the recipient sees the envelope but cannot read the body early and cannot write a body into it
(`WRITE_CONFLICT`); after `open_at` the recipient and the author read it, while the stranger and a signed-out
client still read nothing.

## Run it locally

Needs Node 24, the AWS CLI v2.44 or later (for `aws amplifygen3`) and a Docker engine. No AWS account is needed
for the local stack.

```sh
brew install colima docker && colima start   # or Docker Desktop
npm ci
aws amplifygen3 local run       # Postgres, auth, Data API and the Vite dev server on http://localhost:5173
npm test                        # unit tests
npm run check:seal              # the 20 RLS checks against the running local backend
```

CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs lint, the unit tests and the build, and boots
the same local Amplify backend on the GitHub runner to run the 20 RLS checks on every push.

## Deploy

```sh
aws amplifygen3 deploy                 # preview environment: creates the app and backend, applies migrations
aws amplifygen3 deploy -e production   # after the preview is checked
```

`amplify.jsonc` holds the whole app: build command, output folder and the auth config. The browser only ever
receives the publishable key; there are no server secrets.

## Cost

The app runs on the Amplify Gen 3 Basic (free) plan: one static frontend, one managed Postgres backend and
email/password sign-in. There is no paid AI or third-party service. Expected cost: **USD 0** per month at
hackathon traffic.

## Built with the AWS Agent Toolkit

The app was built with the AWS Agent Toolkit's **aws-amplify** skill in Claude Code. The skill chose Gen 3 for a
new project, set up the local stack (`local init --type fullstack`, `local run`), and its rules shaped the
schema: tables in `public`, grants plus RLS plus policies in the same migration, `(select auth.uid())` in
policies, `search_path = ''` on definer functions, never `USING (true)` on private data. Types come from
`aws amplifygen3 local gen-types`, and `local db lint` checks the schema.

## Project layout

```
amplify.jsonc                 the Amplify Gen 3 app: build, output, auth
migrations/                   the schema, grants, RLS policies and functions
scripts/check-seal.mjs        the 20-check RLS integration test
src/App.tsx                   the whole UI (hash router, shelf, writer, letter page, claim page)
src/lib/backend.ts            the typed Amplify client and error messages
src/lib/time.ts               countdown and opening-date helpers (unit tested)
src/lib/db.types.ts           generated by aws amplifygen3 local gen-types
```
