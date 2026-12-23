# Sealday

**She is three. She has something to tell herself at eighteen.**

Once a year, on the birthday, a parent opens one page with five short questions, presses one large button, and the
child answers out loud. The envelope closes. Nobody can listen again, not even the parents. On the morning of the
eighteenth birthday all envelopes open, and she hears herself grow up.

The lock is not a check in the app. It is a row level security policy in Postgres, on the database's own clock: until
the day comes, the Data API answers `[]` to everybody, the parent who made the recording included.

Built for the AWS **Amplify Your Ideas** competition, category **Personal Expression**, on **AWS Amplify Gen 3**
(hosting, managed Postgres, sign-in and the Data API, all from one `amplify.jsonc`).

- Live app: added here after the first `aws amplifygen3 deploy`
- Video: added here after upload
- Licence: MIT

![The first screen](docs/screenshots/1-first.png)

## Try it in one minute, without an account

1. Press **Close the envelope**. A made-up child, Mila, has just said that she wants to be a bus.
2. Press **Try to listen**. The page sends a real request for a real row and shows the real reply: `[]`.
3. Press **Go to the morning of 2 April 2041**. This page is acted out, and it says so: fifteen envelopes are open, and
   you read one question through all the years, from "A bus." to "First I drive the night bus for one summer."

Mila does not exist. Her answers are invented, her sound waves are drawn, and there is no sound, because we did not want
to borrow a real child's voice. To hear a real recording come out of the lock, make an account and record a **practice
envelope** for yourself: it opens one minute after you close it.

| Closed | The real refusal | The eighteenth birthday (acted out) |
|---|---|---|
| ![Closed envelope](docs/screenshots/2-closed.png) | ![The database answers with an empty list](docs/screenshots/3-refused.png) | ![One question through fifteen years](docs/screenshots/4-example.png) |

## Who it is for

Mira has a three-year-old who wants to be a bus. Mira could film it, and the film would lie between four thousand others.
She could write it down, and it would be Mira's sentence, not her daughter's. What she wants to give her daughter is the
voice itself, and the promise that nobody laughed at it in the years between.

The app gives her a reason to come back once a year: the shelf shows an empty place for each birthday until the
eighteenth, and the same five questions, so that the answers can be heard side by side.

## How it works

| The birthday page | The shelf | A practice envelope after its minute |
|---|---|---|
| ![Recording](docs/screenshots/5-recording.png) | ![The shelf](docs/screenshots/7-shelf.png) | ![An opened envelope](docs/screenshots/8-opened.png) |

- **One button.** It says *Record the answer*, *Stop*, *Next question* and at the end *Close the envelope*. It is the same
  element all the way, so it works with one thumb, or with the space bar alone.
- **Up to 30 seconds an answer**, about 150 kB. The words can be written beside the sound. When the microphone is refused
  or missing, the page says what to do and offers to write the answer down instead.
- **No play button before the envelope closes.** The page shows a sound wave and warns when it heard almost nothing.
- **One envelope for each year of age**, counted by the database. Missed years stay empty.
- **After the date** the shelf plays one question through all the years, each answer as a sound wave with its words.

The letters that Sealday began with are still here, under *Letters*: text, any opening date, and a link for the recipient.

## The lock lives in the database

The schema is [`create_yearly_envelopes`](migrations/20261223212000_create_yearly_envelopes.sql).

- `children` holds a first name and the opening moment. `envelopes` holds the age and the moment of closing. `answers`
  holds the question, the words and the recording (`bytea`).
- The select policy on `answers` lets a row out only when `opens_at <= now()` **and** the caller is the parent. `now()` is
  the database clock, so changing the clock of a computer changes nothing.
- There is no `update` grant on any of the three tables: a date cannot be moved, an envelope cannot be given to another
  child, an answer cannot be changed.
- The insert policy on `answers` asks for `sealed_at = now()`. That is true only inside the transaction that made the
  envelope, so nothing can be slipped into a closed one.
- `seal_envelope()` writes the envelope and its answers in one call, with the caller's own rights (security invoker).
  The one security definer function counts the caller's own children, lives outside the `public` schema and is not
  reachable through the Data API.

Amplify Gen 3 has no file storage of its own. A 30 second answer is small enough for a table, and there it sits behind the
same lock as the words. The free plan holds 1 GB, which is more than 1,300 envelopes in which all five answers are 30 seconds long.

### Measured

Every push runs these against the real Amplify backend, booted on the GitHub runner:

| Check | Result |
|---|---|
| `scripts/check-envelopes.mjs`: a parent, a stranger and a signed-out client ask for recordings before and after the date, move dates, slip answers in, delete | **43/43** |
| `scripts/check-lock-removed.sh`: takes one part of the lock away at a time and expects the checks above to fail | **3/3 noticed** |
| `scripts/e2e.mjs`: real Chrome with a fake microphone; the birthday page is driven with the space bar only; a practice envelope opens after its minute and plays | **E2E_COUNT** |
| `scripts/check-seal.mjs`: the letters | **20/20** |
| Unit tests: ages, birthdays, leap days, sound encoding (`npm test`) | **19/19** |
| `aws amplifygen3 local db lint` | no findings |

## What we keep about a child, and what can go wrong

- **Kept:** a first name or nickname, the opening date, the age at each envelope, the answers. From the opening date
  anybody with the data can work out the date of birth. **Not asked for:** surname, picture, place, school.
- **Kept about the parent:** name, email and a password hash, by Amplify's sign-in.
- The sound goes from the browser to the app's own database. No speech recognition, no AI and no other service hears it.
- **The parent can delete** one envelope, one child, or everything, at any time, before and after the date. The app cannot
  delete the sign-in itself; the operator does that with `aws amplifygen3 backend user delete`.
- **The lock binds the users of the app, not the owner of the database.** Whoever runs the backend can read the tables.
  Encrypting the sound in the browser would close that gap, and would make a lost key a lost childhood; this version
  does not do it.
- **Nobody can promise a free app until 2041.** The free plan lists no point-in-time recovery, and a backend that nobody uses for 7
  days is paused (the data stays) until its owner resumes it. A family that relies on this for fifteen years should run
  its own copy on a paid plan with backups.
- The envelopes open in the parent's account. The child does not have a key of its own yet.
- A parent who asks the questions hears the answers once, in the room. The lock covers every time after that.
- For anyone who runs this for other families: recordings of children are personal data. Get legal advice first.

## Run it locally

Needs Node 24, the AWS CLI v2.44 or later (for `aws amplifygen3`) and a Docker engine. No AWS account is needed for the local
stack.

```sh
npm ci
aws amplifygen3 local run       # Postgres, sign-in, Data API and the Vite dev server on http://localhost:5173
npm test                        # unit tests
npm run check:seal              # the lock checks against the running local backend
```

## Deploy

```sh
aws amplifygen3 deploy                 # preview environment: creates the app and backend, applies migrations
aws amplifygen3 deploy -e production   # after the preview is checked
```

`amplify.jsonc` holds the whole app: build command, output folder and the sign-in settings. The browser only ever receives
the publishable key; there are no server secrets.

## Cost

The app runs on the Amplify Gen 3 Basic (free) plan: one static frontend, one managed Postgres backend and email sign-in.
There is no paid AI or third-party service. Expected cost: **USD 0** per month at hackathon traffic.

## Built with the AWS Agent Toolkit

The app was built with the AWS Agent Toolkit's **aws-amplify** skill in Claude Code: see
[docs/agent-toolkit.md](docs/agent-toolkit.md).

## Project layout

```
amplify.jsonc                 the Amplify Gen 3 app: build, output, sign-in
migrations/                   the schema, grants, row level security policies and functions
scripts/                      the lock checks, the sabotage run and the browser test
src/First.tsx                 the first screen and the made-up example
src/Birthday.tsx              five questions, one button, the closing envelope
src/Children.tsx              the shelf, adding a child, the opened envelopes
src/Answers.tsx               the player: a sound wave with the words beside it
src/App.tsx                   the routes, sign-in and the letters
src/lib/                      the typed Amplify client, dates, sound encoding, the example's text
public/fonts/                 Gaegu, Patrick Hand and Caveat (SIL Open Font License)
```
