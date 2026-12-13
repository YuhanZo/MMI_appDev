# Development guide

## Code map

```
.
├── README.md                  you are here
├── dev.sh                     start backend + frontend together (`make dev` calls it)
├── Makefile
├── .github/workflows/ci.yml   CI: backend pytest; frontend test, build, lint
├── ref/
│   ├── overview.txt           Aivana's project brief
│   └── prototype-data-format-v0.1.md   shared request/response format (source of truth)
│
├── backend/
│   ├── requirements.txt
│   ├── requirements-evaluation.txt  standalone evaluation dependencies
│   ├── .env.example           DATABASE_URL, CORS origins, Aivana, JSearch, baseline model
│   ├── .env.evaluation.example  standalone evaluation credentials and model settings
│   ├── evaluate_scenarios.py   standalone CLI: Mock/Live, checkpoint/resume, report export
│   ├── data/
│   │   └── evaluation_scenarios_v2.json  200 scenarios for standalone evaluation
│   ├── evaluation_tests/
│   │   └── test_groq_cooldowns.py  local Groq cooldown parsing regression tests
│   ├── pytest.ini
│   ├── app/
│   │   ├── main.py            app setup, CORS, table creation, /api/health
│   │   ├── community/         posts in six categories (see Community)
│   │   │   ├── models.py      community_posts, community_comments, community_votes, community_reads
│   │   │   ├── identity.py    how authors are shown: their username, or Anonymous
│   │   │   ├── reading.py     what's new and unread for each account (tracked posts, last reply seen)
│   │   │   ├── notifications.py  replies to your topic or your reply, Helpful on your topic
│   │   │   ├── moderation.py  moderators (COMMUNITY_MODERATORS): the report queue, hide, restore, pin
│   │   │   ├── reports.py     /api/community/reports: flagging posts and replies
│   │   │   ├── router.py      /api/community/...
│   │   │   └── samples.py     sample posts for a demo: python -m app.community.samples [--remove]
│   │   ├── auth/              accounts, kept apart from the features (see Accounts)
│   │   │   ├── models.py      users, auth_sessions tables
│   │   │   ├── passwords.py   Argon2id hashing
│   │   │   ├── sessions.py    random session tokens, stored only as hashes
│   │   │   ├── deps.py        current_user / optional_user: all a feature needs
│   │   │   ├── legacy.py      replaces the first prototype's unused users table
│   │   │   └── router.py      /api/auth/register, login, logout, me
│   │   ├── aivana.py          Aivana MMI client: timeout, retries, typed errors
│   │   ├── fit_analysis.py    prompt + format check for AI fit analysis
│   │   ├── job_summary.py     short structured summary of a posting (baseline model, cached)
│   │   ├── interview_ai.py    standard and resume-aware five-question generation
│   │   ├── coding_problems.py 13 practice topics x 3 problems (easy to hard) + interviewer-only notes
│   │   ├── coding_ai.py       coding interview: AI interviewer turns and the final score
│   │   ├── resume.py          text from an uploaded resume (PDF, .docx, .txt)
│   │   ├── avatars.py         profile photos: image type check, storage, the URL in AuthUser
│   │   ├── baseline.py        general model for the Benchmark (OpenAI-compatible chat API)
│   │   ├── benchmark.py       the same prompt to Aivana and the baseline: reply, speed, cost
│   │   ├── scenarios.py       Scenario Test: 8 questions, Aivana's answers, one judge call, scores
│   │   ├── scenario_evaluation.py  shared dataset loading, validation and version hashing
│   │   ├── evaluation_protocol.py  standalone Judge rubric and structured output validation
│   │   ├── evaluation_comparison.py  MMI/Groq runs, retries, checkpoints and consistency testing
│   │   ├── evaluation_report.py  statistics and Excel/JSON/CSV/Summary exports
│   │   ├── job_api.py         JSearch client: query params, post-filters, 24 h disk cache (3 days for the shared feed)
│   │   ├── config.py          env-driven settings (reads .env)
│   │   ├── db.py              engine + get_db session dependency
│   │   ├── migrations.py      columns added to existing tables at startup (until Alembic)
│   │   ├── models.py          SQLAlchemy tables: profiles, profile photos, saved jobs, interview and coding sessions, check-ins, applications, resume versions, the editor's draft and chat
│   │   ├── schemas.py         Pydantic models  <-- mirrors the shared format
│   │   ├── journey_summary.py the profile's badges and weekly recap, worked out from what the account has done
│   │   ├── resume_ai.py   the Resume Studio's coach on Aivana: the resume in the prompt, never invent facts
│   │   ├── resume_edit.py the editor page's AI editor: carries out an instruction on the Typst draft, each edit checked against it
│   │   ├── resume_versions.py keeps every change to the resume in use as a version (at most 50)
│   │   ├── mock_data.py       placeholder jobs, questions, analysis, feedback
│   │   └── routers/
│   │       ├── jobs.py        /api/jobs/search, /api/jobs/fit-analysis
│   │       ├── interview.py   interview session, questions, and feedback APIs
│   │       ├── profile.py     /api/profile (the account's profile), /api/profile/resume, /api/profile/avatar
│   │       ├── saved_jobs.py  /api/saved-jobs
│   │       ├── benchmark.py   /api/benchmark/chat
│   │       ├── scenarios.py   /api/scenarios, /api/scenarios/{id}/answer, /api/scenarios/judge
│       ├── coding.py      /api/coding/problems, /api/coding/sessions...
│       ├── journey.py     /api/journey/checkins, /api/journey/days (the top bar's Daily Check-in), /api/journey/summary
│       ├── applications.py /api/applications (the Applications page)
│       └── resume.py      /api/resume/versions, /api/resume/upload, /api/resume/source, /api/resume/chat, /api/resume/editor/edit (the Resume Studio)
│   └── tests/                 pytest, one test module per feature; conftest.py gives each test a throwaway SQLite
│
└── frontend/
    ├── package.json
    ├── index.html
    ├── vite.config.ts         /api proxy + Vitest config
    └── src/
        ├── main.tsx           React entry
        ├── App.tsx            shell: top bar, account menu, sidebar, and which view is showing
        ├── features/home      Home: a personal dashboard (greeting and streak, quick buttons,
        │                      this week's practice, applications, new jobs from the shared feed,
        │                      the resume in use, the community's hottest topics)
        ├── features/jobs      description box + filter chips, result cards, job page with
        │                      fit analysis, saved jobs (the account's)
        ├── features/interview setup with resume status, five-question session,
        │                      feedback, completion and summary components; the
        │                      Technical Interview's General questions / Coding practice tabs
        ├── features/coding    coding practice (a tab of the Technical Interview): problem
        │                      picker, code editor (CodeMirror 6, loaded only when the tab
        │                      first opens) and the interviewer chat
        ├── features/auth      sign-in dialog, AuthProvider / useAuth (who is signed in, requireSignIn)
        ├── features/community the Community page: section tabs and a topic table, a topic with its
        │                      replies, and a one-box editor that posts in the open section
        ├── features/profile   profile overview (practice calendar, streaks, scores, interview album: a cover with the latest cards fanned out, opening every interview as a card; a one-time note at 10, 25 and 50 completed interviews) and the editable profile with resume upload,
        │                      saved to the account (ProfileProvider / useProfile); LegacyImport moves pre-account browser data over
        ├── features/applications the Applications page: job applications entered by hand, status changed in the table, filter by status, pin and drag to reorder, export to CSV
        ├── features/resume    the Resume Studio: the resume in use as its PDF (fit analysis and interviews read the text taken from it, not shown), upload a new PDF, every earlier one beside it to compare line by line, use again or delete; an AI Mentor tab to talk it through with Aivana (20 messages a day, suggestions to copy); `editor/` an Overleaf-style Typst editor (source left, live preview right) compiled in the browser by typst.ts in a Web Worker, loaded only when opened (about 11 MB gzipped wasm); its font, Libertinus Serif (SIL OFL), is served from `public/typst-fonts/`
        ├── features/journey   the top bar's Daily Check-in: a calendar stamp, marked until today is checked in, opening the month's check-ins and practice days; the profile's Badges entry and page (this week against last, twelve badges)
        ├── features/benchmark Aivana vs a general model: anonymous A/B answers, votes
        │                      (scoreboard saved in the browser)
        ├── features/scenarios (hidden) Scenario Test dashboard: 8 questions, Aivana's answers,
        │                      the judge's verdicts (last run saved in the browser)
        ├── App.css            layout and component styles (Google Drive-inspired)
        ├── index.css          color tokens (light + dark), base styles
        ├── icons.tsx          inline SVG icons
        ├── api.ts             typed fetch wrappers, one per endpoint
        ├── types.ts           TypeScript mirror of the shared format
        └── test/              shared test setup and the App-level tests
```

`backend/dev.db` is created on first startup and is gitignored. The
project brief PDFs in `ref/` are local-only (gitignored).
