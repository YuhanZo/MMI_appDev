# Features in detail

How each part of the app behaves and how to configure it. Setup, Aivana and the
resume-aware interview are in the [README](../README.md).

## Practice interview setup

Practice interviews start from a real opening. On the interview setup, the typed
company and title are looked up first (`/api/jobs/search`, so JSearch in
`JOB_API_MODE=jsearch`), with common abbreviations spelled out ("swe" -> software
engineer, "sde", "pm", "mle", "ds", "sre", ...; `roleMatching.ts`). Up to five openings
at that company are listed, best title match first. The company matches by whole words,
ignoring legal endings like Inc. or Corporation ("nvidia" finds "2100 NVIDIA USA";
"Meta" doesn't find "Metaverse Labs"). If none of the results are from that company, a
second search for the company alone ("jobs at nvidia") runs. If the company has openings
but none fit the title, its other open roles are offered instead. The interview uses the
chosen posting's own company and title. If neither search finds the company, the
interview can't start until the input is changed. Editing the fields or starting a new
lookup drops a lookup still in progress (so does leaving the setup), so a late reply
can't show the wrong company or make a second JSearch request. JSearch results are cached for 24 h regardless
of case, so "SWE" and "swe" cost one request. (In
mock mode only the three canned jobs exist, e.g. "Example Company" / "Software Engineer
Intern".) An interview started from a job's page skips the lookup. The setup page also shows how many
interviews of that mode were completed this week (all five questions answered,
counted from Monday 00:00 local time) against a goal of 5 per week, and how many were
completed in total ("Solved").

Answers can also be spoken: **Speak** starts the browser's own speech recognition (Web
Speech API: Chrome, Edge and Safari; not Firefox, where the button is disabled), and
the words appear in the answer box as they're said, after anything already typed.
**Stop**, **Send**, a new question or switching to a code answer ends it. Chrome sends
the audio to Google for recognition; nothing goes through our backend.

## Coding practice (Technical Interview)

The Technical Interview page has two tabs: **General questions** (the five-question interview
above) and **Coding practice**, a live coding interview with an AI interviewer on Aivana
MMI (`backend/app/coding_ai.py`). The chosen tab is remembered; an interview started
from a job's page opens General questions.
The candidate picks a problem written for this project (`coding_problems.py`: 13 topics
from Arrays & Hashing to 2-D Dynamic Programming, three problems each from Easy to Hard;
each has notes for the interviewer -- expected approach, complexity, edge cases -- that
never reach the browser) and a language, writes code in the editor and talks it through.
The code is never run, as in a real interview.

- **Each turn** sends a system prompt (interviewer persona and rules: short replies, one
  question at a time, nudges not answers; the problem and its notes) and the conversation
  as `messages`, since the API keeps no history. Only the newest message carries the
  editor's code; older code isn't resent. The 30 newest messages are sent (the API takes
  40), trimmed further so system + messages stay under 18,000 characters (the dev key
  refuses prompts over 20,000). A non-streaming call is used: in testing, streaming
  showed its first text after ~10 s while a normal call finished in ~6 s.
- **Ending** sends the problem, the notes, the final code and the transcript in one
  `extract` call and validates the scores (two attempts). Field names have no
  underscores, because extract mode strips them.
- **One AI call at a time per interview.** Before calling Aivana, a request marks the
  session busy with a single conditional `UPDATE` (`busy_until`, two minutes); a second
  message or finish meanwhile gets `409 busy` without calling the AI, so two tabs or a
  double click can't pay twice or save two replies. The mark is cleared when the call
  ends, and lapses by itself if the request dies.
- **The practice tree** (`CodingTree.tsx`, layout and rules in `practiceTree.ts`): the
  13 topics drawn as a tree from basic to advanced. A topic lights up (and the lines
  leaving it turn green) once all its problems are solved, i.e. scored 7 or more; a bar
  in each node shows how many are. Every topic can be opened; "Next" marks the first one,
  top to bottom, whose prerequisites are all done. Picking a topic lists its problems
  with their best score and selects the first unsolved one (a solved one can be picked to
  redo); a "(shared)" note by the topic's progress says scores are shared per server. When the tree
  has less than about 470px (phones), it becomes a list in the same order.
- **The page** (`frontend/src/features/coding`): pick a problem from the tree (it opens
  in Python; the language is chosen in the interview's header); the problem sits above a CodeMirror 6 editor (syntax highlighting for
  Python, Java, C++, JavaScript, TypeScript and Go; colors follow light/dark mode), with
  the chat beside it. While a reply is on its way the chat shows "Interviewer is
  typing…" and the seconds waited, and Send is disabled. If a reply fails, the message
  stays in the box to resend. **Speak** reuses the interview pages' speech recognition.
  Starting needs an account. The open interview (per account) and its unsent code are
  kept in the browser, so a reload resumes it;
  it is forgotten only when the server says it is gone (404) or over, and a temporary
  failure offers Retry. A character count under the editor turns red past the server's
  8,000-character limit, and Send stays disabled until the code is shorter; messages are
  capped at 2,000 characters.
  The editor is a separate chunk loaded on first visit, so other pages don't download it.
- **Ending:** **End interview** asks for confirmation, then shows "Scoring your
  interview…" with the seconds waited (about half a minute) and disables the chat. The
  score page shows the overall score, a meter per area, the summary, strengths, things to
  improve, and (folded) the conversation and final code; **Try another problem** goes
  back to the list. If scoring fails the interview stays open. A finished interview
  still opens on its score after a reload. Its overall score counts in the profile's
  practice calendar and average.
- Live turns took 3-10 s and scoring ~30 s in testing. Mock mode answers with canned
  replies and a canned score, so the page works without a key.

## Job listings (JSearch)

Set in `backend/.env`:

| Variable | Value |
| --- | --- |
| `JOB_API_MODE` | `mock` (default): canned jobs, no key needed. `jsearch`: real listings. |
| `JSEARCH_API_KEY` | Key from https://www.openwebninja.com/api/jsearch (free tier: 200 requests/month) |

The Job Search page has one free-text box, "Describe a job you want" (up to 200
characters), sent as the request's single job function; JSearch takes natural
language, so a description like "remote backend internship with Python" works as is.
The API still accepts up to five job functions.

Results are listed without being analyzed. Opening a job shows its page: company,
title, when and where it was posted, Apply externally / Save / Share / Practice
interview, "At a glance" (pay, work model and location, job type), the description
(long ones folded behind "Show more"), "What this job offers" (benefits), and the fit
analysis, which starts when the page opens. Instead of the raw description the page
shows a job summary (overview, what you'll do, must-haves, nice-to-haves, work
authorization, pay; at most 300 words, the full text folded below). Summaries come from
the fast baseline model rather than Aivana so they're ready on opening: right after a
search the results are summarized one at a time, and a job opened before its turn is
summarized at once. Until a summary arrives, or if it can't be made, the description is
shown as written. Anything the posting doesn't say is left
out. Saved jobs belong to the account; the account menu's "Saved jobs" opens
the list. Signed out, Save asks to sign in first and then saves the job. Share uses the
browser's share sheet, or copies the posting link where there is none. An interview started
with Practice interview links back to the job; opening an interview from the sidebar
or Home instead starts from an empty setup if the current one came from a job, while
an interview the user set up themselves keeps its progress.

`backend/app/job_api.py` sends one request per job function (merging the results),
with location, job types, experience and remote-only as JSearch parameters. It
filters on-site / hybrid / mixed work models itself. JSearch only knows "no
experience", "under 3 years" and "over 3 years", so Senior, Lead/Staff and
Director/Executive are matched by job title (approximate). Raw results are cached in
`backend/.job_cache/` for 24 h per request, so repeating a search doesn't spend a request. With
`JOB_API_MODE=jsearch` and no key, the backend refuses to start. Tests never
call JSearch: `conftest.py` forces mock mode and fails on any real request.

## Accounts

Sign up with a username and password, and optionally your name (shown in the account
menu and as the Profile's starting name, never in the community); no email yet. The code lives in
`backend/app/auth/`, apart from the features:

- **Passwords** are hashed with Argon2id (`argon2-cffi`), with a random salt per
  password. Accounts made before that have scrypt hashes; they still sign in, and the
  hash is replaced with an Argon2 one at that sign-in (likewise when the library's
  recommended settings get stronger).
- **Sessions** are server-side. Signing in creates a random token, sent to the browser
  as an HttpOnly, SameSite=Lax `session` cookie for 30 days; the database keeps only its
  SHA-256, so signing out (or deleting the row) ends it for good. An account's expired
  sessions are deleted when it next signs in. Set
  `SESSION_COOKIE_SECURE=true` wherever the app is served over HTTPS. If the frontend
  and API are deployed on different sites, also set `SESSION_COOKIE_SAMESITE=none`
  (the backend refuses to start with `none` but not secure).
- **Using it in a feature**: add `user: User = Depends(current_user)` (401 when signed
  out) or `Depends(optional_user)` (None when signed out) to an endpoint, importing
  from `app.auth.deps`. Nothing else in the package is meant to be imported elsewhere.
- **Old databases**: the first prototype had an unused email-only `users` table (and an
  unused `profiles` table). At startup, if `users` has the old shape and both are empty,
  they are dropped and recreated; if they hold rows, startup stops with a message
  instead of deleting anything.
- **The profile and saved jobs** belong to the account (`/api/profile`,
  `/api/saved-jobs`). Signed out, the account menu offers only Sign in. Profiles and
  saved jobs kept in the browser before accounts are offered once after signing in
  ("Add your earlier data?"), then removed from the browser either way.
- **In the frontend**, `useAuth()` gives the signed-in user and `requireSignIn()`, which
  opens the sign-in dialog and resolves once signed in (false if closed); `useProfile()`
  gives the account's profile. If the "who is signed in?" check can't reach the backend
  (or gets a server error), the page is shown signed out with a banner saying so and a
  Try again button, rather than silently looking signed out.
- **Practice belongs to the account.** Interviews, coding interviews and fit analyses
  need one (each is an Aivana call): signed out, starting one opens the sign-in dialog,
  and the API answers `401 not_signed_in`. Each account sees only its own sessions
  (anyone else's are `404`), statistics, history and coding scores. Browsing jobs and
  the coding problems works signed out. Signing out, or in as someone else, resets the
  pages, so nothing of the previous account stays on screen.
- **Added columns**: `create_all` doesn't change existing tables, so
  `backend/app/migrations.py` adds the `user_id` columns to `interview_sessions` and
  `coding_sessions` at startup when they're missing (until the project moves to Alembic).
- Not built yet: email sign-up and verification, password reset, and rate limiting of
  sign-in attempts.

## Community

A place to share interview experiences and talk about the job hunt, like a forum with six
categories: Interview Experiences, Questions, Offers, Resumes, Visa and Life (the old
Experience section's posts moved to Life at startup). The code lives in `backend/app/community/`.

- **Posting is just text**, in the category that's chosen (Interview Experiences,
  Questions, Offers, Resumes, Visa or Life; under All the writer picks one): no form to fill in. The first
  line is the title.
- **Authors are shown by their username** (`community/identity.py`), kept with each post
  and reply. Ticking "Post anonymously" (or "Reply anonymously") shows it as "Anonymous": other members can't tell
  who wrote it, but the post keeps its author's account, so the site's admins can. Sign-up
  says the username is shown on community posts. Posts and replies from before usernames
  were shown keep their old label (the author's Profile then, or "Anonymous" when it was
  empty).
- **No exact questions.** The editor's prompt and the pinned About post ask for the
  process and what was covered in general terms, never an exact question or anything
  under an NDA.
- **Who can do what**: anyone can read; posting needs an account; only the author edits
  or deletes a post. Removed posts are hidden from everyone.
- **Daily limits**: an account may post 10 topics and 50 replies in any 24 hours, so one
  person or a script can't flood a section; moderators aren't limited. Only posts still
  there count, so deleting one frees a place. Sign-up has no email check yet, so a
  determined spammer could make more accounts, and three of them could hide anyone's post
  by reporting it until a moderator restores it; email verification would close both.
- **Reports**: signed-in members report a post or reply (Report, then a reason: exact
  questions or confidential info, spam, harassment, something else), once each and not
  their own, and not a reply under a hidden post. Reports from three different people
  hide it until a moderator looks. Hiding
  is one guarded update, so a reply's count stays right even if two requests hide it at
  the same moment.
- **Moderators** are the usernames in `COMMUNITY_MODERATORS` (backend/.env, comma-separated):
  sign up in the app, add your username there, and restart the backend.
  They get a Reports button: each reported post or reply with its reasons and notes, to
  Hide, or Dismiss (Restore, if reports had hidden it; what a moderator hid stays hidden). On a topic they can also Pin or
  Unpin it, Feature or Unfeature it (★ Featured in lists, and the Featured tab, open to
  everyone, lists them), and Hide it or any reply. Pinned posts come first in every section's Latest.
- **The list** follows Discourse (and US Card Forum): one row with a category menu
  ("All categories" or one), the Latest / Hot / Featured / Unread / My topics tabs, a search icon
  that opens a search field, and New topic. Latest is latest activity with pinned posts
  first; Hot is the last two weeks by replies x2 + Helpful x3 + views / 20. Every
  category shows together by default, each topic with its category under the title
  (click it to see only that category); replies and views turn orange as a topic gets
  busier, and the three hottest topics (the top of Hot) get a 🔥. It pages 20 at a time.
- **Comments and votes**: signed-in members comment and mark posts helpful (once each,
  not their own). Counts are kept on the post so lists sort by votes without counting.
- **The page** (`frontend/src/features/community`, in the sidebar) looks like a forum:
  the toolbar above, and a topic table with each topic's category, participants' letter
  avatars (the author first), replies, views and last activity. New topic opens
  one text box that says where it posts and as whom, with a "Post anonymously" box. A topic shows the post with
  Helpful, a summary bar, then the replies and a reply box; its author can edit or
  delete it. Reply under a reply answers that one: the box says "Replying to …", and the
  new reply starts with a quote of it (author and opening words) that jumps to it. Signed out, New topic, Helpful and Reply open the sign-in dialog.
- **Views** count each time a topic is opened (no per-person tracking).
- **New and unread** (`reading.py`, like Discourse's New and Unread, simplified): posts you
  wrote or replied to are tracked; replies by others since you last opened one are
  unread. A post from the last 2 days by someone else that you haven't opened is new.
  Opening a post, posting or replying marks it read up to its newest reply; reading time
  isn't measured. `community_reads` keeps, per account and post, the newest reply seen.
  In the list a new topic has a blue dot, a topic with unread replies a count, and a read
  one a grey title. The Unread and My topics tabs (signed in) list your topics, and the sidebar's Community shows how many have unread
  replies (`useUnreadTopics`: asked on sign-in, every minute, when the tab comes back
  into view, and after leaving a topic; no live updates).
- **Notifications** (`notifications.py`, like Discourse's, simplified): a reply in your
  topic, an answer to one of your replies (only that one if it's also your topic), and
  Helpful on your topic (no names: votes are anonymous). Repeats about the same topic
  are merged while unread ("3 people replied"); nobody is told about their own doings.
  Opening the topic reads its notifications, and Mark all read reads them all. Signed in,
  a bell in the top bar shows how many are unread (asked with the unread replies:
  `useCommunityUnread`) and lists the latest 30; choosing one opens its topic at the
  reply it's about.
- **Sample posts**, so a demo or a fresh database isn't empty: a pinned "About the
  Community" post with the rules (the process not the questions, no NDA content, no
  names), and ten posts (six interview experiences, two questions, two experience posts)
  with replies, votes and views, written for this project in the style of public
  interview experiences, none copied from one. Their authors are `sample-...` accounts that
  can't be signed into, shown with Profile-style labels. From `backend/`:
  `.venv/bin/python -m app.community.samples` adds them (once); `--remove` takes the
  sample accounts and everything they posted away again.
