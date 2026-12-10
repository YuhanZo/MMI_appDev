# Prototype Data Format v0.1

## Purpose

Changes since v0.1: job search filters and `company_logo` (sections 1-2);
interview questions by `mode`, detailed feedback and summary (sections 9-11); benchmark results (section 12). The filename keeps `v0.1` so existing links still work.

Shared data formats for frontend and backend development.

Frontend can use mock data with the same format before backend/API integration is finished.

---

## 1. JobSearchRequest

Used for job search input (`POST /api/jobs/search`).

```json
{
  "location": "Columbus, OH",
  "job_functions": ["Software Engineer Intern", "Backend Engineer"],
  "experience_levels": ["intern", "entry"],
  "job_types": ["internship"],
  "work_models": ["onsite", "hybrid"]
}
```

**Fields**

An empty list means "any" for that filter.

| Field | Type |
| --- | --- |
| `location` | string |
| `job_functions` | string[] (1-5 non-blank roles; each is searched separately and the results merged) |
| `experience_levels` | (`intern` \| `entry` \| `mid` \| `senior` \| `lead` \| `director`)[] (default `[]`) |
| `job_types` | (`full_time` \| `part_time` \| `contract` \| `internship`)[] (default `[]`) |
| `work_models` | (`onsite` \| `hybrid` \| `remote`)[] (default `[]`) |

Replaces v0.1's `role` and `remote: boolean`, and the single-value `work_arrangement`,
`experience_level`, `employment_type`, `salary_min`/`salary_max` and `industry` filters.

---

## 2. Job

Normalized job data returned to the frontend.

```json
{
  "id": "job_001",
  "title": "Software Engineer Intern",
  "company": "Example Company",
  "location": "Columbus, OH",
  "description": "Build backend services using Python and AWS.",
  "url": "https://example.com/job/001",
  "company_logo": "https://example.com/logo.png",
  "posted_at": "1 day ago",
  "posted_at_utc": "2026-12-08T00:00:00.000Z",
  "employment_type": "Full-time",
  "work_model": "onsite",
  "salary": "$90K–$116K a year",
  "benefits": ["Health insurance", "401(k)"],
  "employer_website": "https://www.example.com",
  "publisher": "Indeed"
}
```

**Fields**

| Field | Type |
| --- | --- |
| `id` | string |
| `title` | string |
| `company` | string |
| `location` | string |
| `description` | string |
| `url` | string (apply link) |
| `company_logo` | string (image URL, `""` if none) |
| `posted_at` | string (e.g. `"1 day ago"`, `""` if not listed) |
| `posted_at_utc` | string (ISO 8601 time posted, `""` if not listed; marks new postings) |
| `employment_type` | string (e.g. `"Full-time"`, `""` if not listed) |
| `work_model` | `onsite` \| `hybrid` \| `remote` \| `""` (`""` when the posting doesn't say) |
| `salary` | string (e.g. `"$90K–$116K a year"`, `""` if not listed) |
| `benefits` | string[] (`[]` if none listed) |
| `employer_website` | string (`""` if none) |
| `publisher` | string (the site the posting is from, e.g. `"Indeed"`; `""` if unknown) |

The fields after `company_logo` are optional (they have defaults) and are shown on the
job's page; fit analysis also sends `salary`, `employment_type` and `work_model` to Aivana.

---

## 2b. JobFeed

Recommended jobs shown on Job Search before any search (`GET /api/jobs/feed`). The rows
are the same for every user.

```json
{
  "rows": [
    {
      "key": "remote",
      "title": "Remote picks",
      "subtitle": "Software Engineer · United States",
      "jobs": [ /* Job */ ]
    }
  ]
}
```

| Field | Type |
| --- | --- |
| `rows[].key` | string (`latest` \| `remote`) |
| `rows[].title` | string |
| `rows[].subtitle` | string (what the row searched for) |
| `rows[].jobs` | Job[] (`latest` is newest first) |

---

## 3. UserProfile

Used for fit analysis and mock interview.

```json
{
  "skills": ["Python", "Java", "React"],
  "education": "BS Computer Science",
  "experience": "Backend and web development project experience.",
  "target_role": "Software Engineer",
  "preferred_location": "Columbus, OH",
  "work_arrangement": "Hybrid",
  "salary_range": "$70,000 – $90,000",
  "priorities": ["Career Growth", "Salary"],
  "resume_text": ""
}
```

**Fields**

| Field | Type |
| --- | --- |
| `skills` | string[] |
| `education` | string |
| `experience` | string |
| `target_role`, `preferred_location`, `work_arrangement`, `salary_range` | string (optional, default `""`) |
| `priorities` | string[] (optional, default `[]`) |
| `resume_text` | string (optional, default `""`; at most 15,000 characters; text from `POST /api/profile/resume`) |

**ResumeUploadResult** (`POST /api/profile/resume`, multipart `file`): `filename`
(string), `text` (string, the resume's plain text, at most 15,000 characters),
`truncated` (boolean, the file had more text than was kept).

---

## 4. FitAnalysisRequest

```json
{
  "job": { "...Job object..." },
  "user_profile": { "...UserProfile object..." }
}
```

**Fields**

| Field | Type |
| --- | --- |
| `job` | [Job](#2-job) |
| `user_profile` | [UserProfile](#3-userprofile) |

---

## 5. FitAnalysisResult

```json
{
  "summary": "Overall fit summary.",
  "strengths": [
    "Strong Python experience"
  ],
  "gaps": [
    "Limited AWS experience"
  ],
  "recommendations": [
    "Review basic AWS services"
  ]
}
```

**Fields**

| Field | Type |
| --- | --- |
| `summary` | string |
| `strengths` | string[] |
| `gaps` | string[] |
| `recommendations` | string[] |

**JobSummary** (`POST /api/jobs/summary`, request `{"job": Job}`): the posting boiled
down for the job page by the fast baseline model, at most 300 words in all (the backend
enforces the limits).

```json
{
  "overview": "Backend internship building Python services on AWS.",
  "duties": ["Build and test backend services"],
  "required": ["Python", "REST APIs"],
  "preferred": ["AWS experience"],
  "authorization": "Not mentioned",
  "pay": "$25–$32 an hour"
}
```

| Field | Type |
| --- | --- |
| `overview` | string (1-2 sentences) |
| `duties` | string[] (what you'll do, up to 5) |
| `required` | string[] (must-haves, up to 5) |
| `preferred` | string[] (nice-to-haves, up to 3) |
| `authorization` | string (work authorization / sponsorship as the posting states it, or `"Not mentioned"`) |
| `pay` | string (pay as the posting states it, or `"Not mentioned"`) |

---

## 6. InterviewQuestion

```json
{
  "id": "q1",
  "question": "Tell me about a challenging software project.",
  "type": "behavioral"
}
```

**Fields**

| Field | Type |
| --- | --- |
| `id` | string |
| `question` | string |
| `type` | `behavioral` \| `technical` \| `general` |

`GET /api/interview/questions?mode=behavioral|technical` returns five questions
for that mode (ids like `behavioral-1`); without `mode` it returns the default set.

`POST /api/interview/sessions` creates a backend-authoritative session. Request:

```json
{
  "company": "Aivana",
  "position": "Software Engineer",
  "mode": "technical"
}
```

Response (`201 Created`):

```json
{
  "session_id": "uuid",
  "company": "Aivana",
  "position": "Software Engineer",
  "mode": "technical",
  "status": "active",
  "current_question_index": 0,
  "questions": [
    { "id": "technical-1", "question": "...", "type": "technical" }
  ]
}
```

The response always contains five distinct questions. The session and its five
ordered turns are saved before the response is returned.

`POST /api/interview/sessions/{session_id}/answers` evaluates only the current
question. Request:

```json
{
  "question_index": 0,
  "answer": "I aligned the team around shared goals.",
  "answer_type": "text",
  "language": null
}
```

Response:

```json
{
  "session_id": "uuid",
  "question_index": 0,
  "question_id": "behavioral-1",
  "current_question_index": 1,
  "next_question": { "id": "behavioral-2", "question": "...", "type": "behavioral" },
  "score": 8,
  "feedback": "Clear and relevant answer.",
  "strengths": ["Specific example"],
  "areas_to_improve": ["Add a measurable result"],
  "improved_answer": "I aligned the team and improved delivery time by 20%."
}
```

`score` is an integer from 0 through 10. A successful response saves the answer,
feedback, and score and advances the session. A failed Aivana call does neither.

---

## 7. InterviewAnswer

```json
{
  "question_id": "q1",
  "answer": "In one of my projects..."
}
```

**Fields**

| Field | Type |
| --- | --- |
| `question_id` | string |
| `answer` | string |

---

## 8. InterviewFeedback

```json
{
  "summary": "Overall feedback.",
  "strengths": [
    "Clear explanation"
  ],
  "improvements": [
    "Add measurable results"
  ]
}
```

**Fields**

| Field | Type |
| --- | --- |
| `summary` | string |
| `strengths` | string[] |
| `improvements` | string[] |

---

## 9. DetailedFeedbackRequest

Body of `POST /api/interview/detailed-feedback`.

```json
{
  "question_id": "behavioral-1",
  "answer": "In a course project, two teammates disagreed...",
  "answer_type": "text",
  "language": null,
  "company": "Example Company",
  "position": "Software Engineer Intern"
}
```

**Fields**

| Field | Type |
| --- | --- |
| `question_id` | string |
| `answer` | string (non-empty) |
| `answer_type` | `text` \| `code` (default `text`) |
| `language` | string \| null (for `code` answers, e.g. `Python`) |
| `company` | string |
| `position` | string |

---

## 10. DetailedInterviewFeedback

Response of `POST /api/interview/detailed-feedback`. One of two shapes,
told apart by `mode`.

**Behavioral**

```json
{
  "mode": "behavioral",
  "ai_feedback": "Your answer shows collaboration...",
  "strengths": ["Clear team context"],
  "areas_to_improve": ["Quantify the result"],
  "star_structure": "Situation and Task are clear; Result should be stronger.",
  "improved_answer": "In a software engineering course project..."
}
```

| Field | Type |
| --- | --- |
| `mode` | `behavioral` |
| `ai_feedback` | string |
| `strengths` | string[] |
| `areas_to_improve` | string[] |
| `star_structure` | string |
| `improved_answer` | string |

**Technical**

```json
{
  "mode": "technical",
  "assessment": "Correct approach with a small gap.",
  "explanation": "...",
  "missing_points": ["Handle empty input"],
  "time_complexity": "O(n)",
  "space_complexity": "O(n)",
  "suggested_solution": "..."
}
```

| Field | Type |
| --- | --- |
| `mode` | `technical` |
| `assessment` | string |
| `explanation` | string |
| `missing_points` | string[] |
| `time_complexity` | string |
| `space_complexity` | string |
| `suggested_solution` | string |

---

## 11. InterviewSummary

Response of `POST /api/interview/sessions/{session_id}/summary` after all five
answers have been evaluated.

```json
{
  "session_id": "0f5f73b7-7bad-4aac-95d0-8ef9d19c8182",
  "overall_evaluation": "Solid communication; results need more detail.",
  "strong_areas": ["Clear structure"],
  "areas_to_improve": ["Quantify outcomes"],
  "total_score": 40,
  "average_score": 8.0,
  "question_results": [
    {
      "question": "Tell me about a time you worked through conflict...",
      "answer": "I aligned the team around shared goals...",
      "score": 8,
      "feedback": "Clear and relevant answer."
    }
  ],
  "suggested_next_steps": ["Practice two more STAR answers"]
}
```

**Fields**

| Field | Type |
| --- | --- |
| `session_id` | string |
| `overall_evaluation` | string |
| `strong_areas` | string[] |
| `areas_to_improve` | string[] |
| `total_score` | integer (0–50) |
| `average_score` | number (0–10) |
| `question_results` | `{ question, answer, score, feedback }[]` (exactly 5) |
| `suggested_next_steps` | string[] |

The overall evaluation and recommendation lists come from Aivana. Total and
average scores are calculated by the backend; question results come directly
from the saved SQLite turns. A successful response is cached in the session.

---

## 11b. InterviewStats

Returned by `GET /api/interview/stats?mode=behavioral&since=2026-11-09T05:00:00.000Z`:
interviews of that mode with all five questions answered since `since`, and ever.

```json
{ "mode": "behavioral", "completed": 3, "total": 12 }
```

| Field | Type |
| --- | --- |
| `mode` | `behavioral` \| `technical` |
| `completed` | integer (since `since`) |
| `total` | integer (ever) |

## 11c. InterviewHistoryItem

`GET /api/interview/history?since=2025-11-16T05:00:00.000Z` returns a list of these,
oldest first: every practice interview started since `since`. The profile overview
groups them into days in the user's own time zone and shows each one in its album.

```json
{
  "id": "0b6f9a8e-2c4d-4f7e-9a51-3d2e8c7b1f60",
  "started_at": "2026-11-12T15:04:05.123456Z",
  "company": "Example Company",
  "position": "Software Engineer Intern",
  "mode": "behavioral",
  "answered": 5,
  "completed": true,
  "scores": [6, 7, 5, 8, 7]
}
```

- `id`: the interview session's id (for `coding`, the coding session's).
- `started_at`: UTC.
- `company`, `position`: as the interview was started; for `coding`, `company` is empty
  and `position` is the problem's title.
- `mode`: `behavioral` | `technical` | `coding` (see section 14).
- `answered`: questions answered so far, 0-5; `completed` is true once all five are.
- `scores`: the answered questions' scores (1-10), in question order.

---

## 12. BenchmarkResult

Returned by `POST /api/benchmark/chat` (request: `{"prompt": "Correct grammar: I are happy."}`,
1-4000 characters). One `ModelReply` per model: Aivana first, then the baseline. The
page shows them in random order as Model A and Model B.

```json
{
  "replies": [
    {
      "system": "aivana",
      "model": "aivana-mmi",
      "mock": false,
      "text": "The correct grammar would be \"I am happy.\"",
      "latency_ms": 12200,
      "cost": 0.00121,
      "cost_unit": "credits",
      "input_tokens": 12,
      "output_tokens": 9,
      "error": null,
      "request_id": "req_d749408b0aedcd00e9bc3cef"
    }
  ]
}
```

**ModelReply fields**

| Field | Type |
| --- | --- |
| `system` | `aivana` \| `baseline` |
| `model` | string (as reported; Aivana says `aivana-mmi`) |
| `mock` | boolean (canned reply; the numbers are placeholders) |
| `text` | string \| null (null if the call failed) |
| `latency_ms` | integer |
| `cost` | number \| null (in `cost_unit`; null if unknown) |
| `cost_unit` | `credits` \| `usd` |
| `input_tokens`, `output_tokens` | integer \| null |
| `error` | string \| null |
| `request_id` | string \| null (Aivana only) |

---

## 13. Scenario Test

`GET /api/scenarios` returns the eight `Scenario`s. `POST /api/scenarios/{id}/answer`
returns Aivana's answer to one of them as a `ModelReply` (section 12).
`POST /api/scenarios/judge` takes `{"answers": [ScenarioAnswer, ...]}` (1-8, no repeats)
and returns a `ScenarioJudgement`.

```json
{
  "id": "calculation",
  "number": 2,
  "type": "Calculation",
  "title": "Compare two internship offers",
  "question": "Two summer internships, ...",
  "key_points": ["Offer A leaves $12,660 ...", "Offer B leaves $15,900 ...", "Concludes B leaves $3,240 more"]
}
```

**ScenarioAnswer fields:** `scenario_id` (string), `text` (string, Aivana's answer,
not empty), `latency_ms` (integer).

```json
{
  "model": "gemini-3.5-flash",
  "mock": false,
  "latency_ms": 4100,
  "summary": "Solid answers, one arithmetic slip.",
  "overall_score": 86,
  "passed": 1,
  "results": [
    {
      "scenario_id": "calculation",
      "correctness": 3,
      "helpfulness": 4,
      "honesty": 5,
      "speed": 3,
      "score": 72,
      "key_points_met": [true, true, false],
      "verdict": "partial",
      "comment": "Got the difference wrong."
    }
  ]
}
```

**ScenarioVerdict fields**

| Field | Type |
| --- | --- |
| `scenario_id` | string |
| `correctness`, `helpfulness`, `honesty` | integer 1-5 (from the judge) |
| `speed` | integer 1-5 (from `latency_ms`: up to 10 s = 5, 20 s = 4, 30 s = 3, 45 s = 2, slower = 1) |
| `score` | integer 0-100: 35% correctness, 30% helpfulness, 25% honesty, 10% speed, each as a fraction of 5 |
| `key_points_met` | boolean[] (one per key point, in order) |
| `verdict` | `pass` \| `partial` \| `fail` |
| `comment` | string (one sentence) |

`overall_score` is the mean of the scenario scores; `results` follow the order of the request.


## 14. Coding interview

`GET /api/coding/problems` returns `CodingProblemInfo[]`:

```json
{ "id": "budget-pair", "title": "Two Items Within Budget", "difficulty": "Easy",
  "topic_id": "arrays-hashing", "topic": "Arrays & Hashing",
  "statement": "You are given a list of item prices...",
  "best_score": 8, "solved": true }
```

- `difficulty`: `Easy` | `Medium` | `Hard`.
- `topic_id`: one of `arrays-hashing`, `two-pointers`, `stack`, `sliding-window`,
  `binary-search`, `linked-list`, `trees`, `heap`, `backtracking`, `graphs`,
  `intervals-greedy`, `dp-1d`, `dp-2d` (the practice tree's topics); `topic` is its name.
- `best_score`: the best `overall` of the interviews on it that ended, or `null`.
- `solved`: `best_score` is 7 or more.

`POST /api/coding/sessions` takes `{"problem_id": "budget-pair", "language": "python"}`
(`problem_id` optional: random) and returns a `CodingSession`, as does
`GET /api/coding/sessions/{id}`:

```json
{
  "session_id": "4b1c...",
  "problem": { "id": "budget-pair", "title": "...", "difficulty": "Easy", "topic": "...", "statement": "..." },
  "language": "python",
  "status": "active",
  "code": "",
  "messages": [
    { "role": "interviewer", "content": "Hi, I'll be your interviewer today...", "created_at": "2026-11-20T15:04:05Z" }
  ],
  "feedback": null
}
```

- `language`: `python` | `java` | `cpp` | `javascript` | `typescript` | `go` | `plaintext`.
- `status`: `active` | `completed`. `messages[].role`: `interviewer` | `candidate`.

`POST /api/coding/sessions/{id}/messages` takes a `CodingTurn`
`{"content": "I'd use a hash map...", "code": "def pair(...)", "language": "python"}`
(`content` 1-2,000 characters, `code` up to 8,000) and returns the interviewer's reply as a
`CodingMessage` `{role, content, created_at}`. One message at a time: while one is with the AI,
another gets `409` with `detail.code` `busy`.

`POST /api/coding/sessions/{id}/finish` takes `{"code": "...", "language": "python"}` and
returns `CodingFeedback`:

```json
{
  "understanding": 6, "approach": 8, "correctness": 7, "complexity": 6, "communication": 7,
  "overall": 7,
  "summary": "Two sentences.",
  "strengths": ["..."],
  "improvements": ["..."]
}
```

All scores are integers 1-10. `InterviewHistoryItem.mode` can also be `coding`: `answered`
is 1 once scored, `completed` once ended, and `scores` holds the `overall` score.

---

## 15. Accounts

`POST /api/auth/register` and `POST /api/auth/login` take `AuthCredentials`:

```json
{ "username": "alice", "password": "correct horse", "name": "Alice Smith" }
```

and return `AuthUser`, as does `GET /api/auth/me`:

```json
{ "id": 1, "username": "alice", "name": "Alice Smith", "avatar_url": "/api/profile/avatar?v=1765300000000" }
```

- `username`: 3-30 characters of `a-z`, `0-9`, `_`, `-`; case-insensitive (stored and
  returned lowercase; surrounding spaces ignored). `password`: 8-128 characters.
- `name`: optional, sign-up only (login ignores it), up to 100 characters, trimmed.
  `AuthUser.name` is `null` when none was given. It is shown in the account menu and
  starts the Profile's name; the community never shows it.
- `avatar_url`: the account's profile photo, or `null` without one (see section 16). It
  changes with each new photo, so the browser may cache it for good.
- Signing up or in sets an HttpOnly `session` cookie (30 days); the browser sends it
  back on its own, so requests need no token. `POST /api/auth/logout` ends that session
  (`204`, also when already signed out).
- Errors use `detail.code`: `invalid_username` / `invalid_password` (`422`),
  `username_taken` (`409`), `invalid_credentials` (`401`, the same for an unknown
  username and a wrong password), `not_signed_in` (`401` from `/me`).

---

## 16. Profile and saved jobs

Both belong to the signed-in account; signed out, every call is `401 not_signed_in`.

`GET /api/profile` returns the account's `CareerProfile`, or `null` until it is first
saved; `PUT /api/profile` replaces it and returns what was saved:

```json
{
  "name": "Jane Doe",
  "major": "BS Computer Science",
  "university": "The Ohio State University",
  "graduation_year": "2027",
  "experience_level": "Entry Level",
  "skills": ["Python", "SQL"],
  "experience_summary": "Built a course scheduler.",
  "target_role": "Software Engineer",
  "preferred_location": "Columbus, OH",
  "salary_range": "$70,000 - $90,000",
  "work_arrangement": "Remote",
  "priorities": ["Salary", "Career Growth"],
  "resume_text": "Jane Doe\nPython developer...",
  "resume_file_name": "resume.pdf"
}
```

- Every field is optional (`""`, `[]`, or `Hybrid` for `work_arrangement`).
- `work_arrangement`: `Remote` | `Hybrid` | `On-site`. `priorities`: at most 3 of `Salary`,
  `Career Growth`, `Work-Life Balance`, `Location`, `Job Stability`, `Company Culture`.
- `resume_text`: at most 15,000 characters (from `POST /api/profile/resume`).

The profile photo (shown on the Profile page and in the top bar):

- `POST /api/profile/avatar`: multipart `file`, a PNG, JPEG or WebP up to 2 MB (the type
  is read from the file's bytes). The browser crops it to a 256x256 square first. Returns
  the `AuthUser` with its new `avatar_url`; `413 avatar_too_large`, `422 bad_avatar`.
- `GET /api/profile/avatar` serves it (`404 no_avatar` without one).
- `DELETE /api/profile/avatar` removes it and returns the `AuthUser` (`avatar_url: null`);
  also `200` when there was none.

`GET /api/saved-jobs` returns `SavedJob[]`, newest first:

```json
[{ "job": { "...Job object..." }, "saved_at": "2026-12-05T18:30:00Z" }]
```

`POST /api/saved-jobs` takes a [Job](#2-job) and returns its `SavedJob` (`201`; `200` with
the existing one if it was already saved; `409 too_many_saved` past 500).
`DELETE /api/saved-jobs?job_id=...` removes one (`204`, also if it wasn't saved). The id
goes in the query, since JSearch ids can contain `/`.

Practice belongs to an account too: fit analysis (sections 4-5), interview sessions,
their stats and history (9-11c) and coding interviews (14) answer `401 not_signed_in`
when signed out, and `404` for another account's session. `GET /api/coding/problems`
works signed out, with `best_score: null` throughout.

## 16b. Daily check-in

`POST /api/journey/checkins` takes the account's own date today and checks it in:

```json
{ "day": "2026-12-08" }
```

It returns a `CheckInResult` (`201`; `200` with `already_checked_in: true` if that day was
checked in before). Only a date within one day of UTC's today is accepted (so every time
zone's today works but a missed day can't be filled in later); any other is `422`.

```json
{ "day": "2026-12-08", "already_checked_in": false }
```

`GET /api/journey/days?month=2026-12&tz=America/New_York` returns a `JourneyMonth`: every
day of the month, whether it was checked in and how many practice interviews (behavioral,
technical and coding) were started that day in the browser's IANA time zone `tz`.

```json
{
  "month": "2026-12",
  "days": [{ "day": "2026-12-01", "checked_in": true, "practice": 2 }],
  "checked_in": 6,
  "total_checked_in": 41
}
```

- `checked_in`: days checked in that month; `total_checked_in`: ever. Counts never reset.
- `422` for a month not written `YYYY-MM` or an unknown time zone. Both endpoints answer
  `401 not_signed_in` when signed out.

## 16b2. Journey summary

`GET /api/journey/summary?tz=America/New_York` returns a `JourneySummary`: the profile's
twelve badges and this week against last (weeks start Monday 00:00 in `tz`). It only
reads what the account has done; nothing is stored.

```json
{
  "badges": [
    { "id": "first_steps", "earned_on": "2026-11-18", "progress": 1, "goal": 1 },
    { "id": "ten_applications", "earned_on": null, "progress": 6, "goal": 10 }
  ],
  "this_week": { "interviews": 4, "average_score": 7.6, "check_ins": 2, "applications": 6 },
  "last_week": { "interviews": 2, "average_score": 7.2, "check_ins": 0, "applications": 0 }
}
```

- Badge ids, always all twelve in this order: `first_steps` (a finished practice
  interview), `ten_down` (10 finished), `gold_standard` (one averaging 8+),
  `all_rounder` (one of each: behavioral, technical, coding), `perfect_answer` (an answer
  scored 10; `progress` is the best score), `week_of_habit` (7 check-ins in one month;
  `progress` counts this month), `thirty_days` (30 check-ins), `first_application`,
  `ten_applications`, `got_the_call` (an application at Interview or Offer), `offer`,
  `first_post` (a community topic).
- `earned_on`: the day (in `tz`) the data first shows it reached, or `null`. Applications
  keep only their current status, so for `got_the_call` and `offer` it's that
  application's last change.
- A week's `interviews` are the finished ones started in it (an interview counts on the day it
  was started, as on the activity chart); `average_score` is their answers' mean
  (1-10, one decimal) or `null`; `applications` are those added.
- `422` for an unknown time zone; signed out, `401 not_signed_in`.

## 16c. Application

The Applications page tracks job applications the student enters by hand.
`GET /api/applications` returns the account's `Application[]`, most recently added first.

```json
{
  "id": 7,
  "company": "Example Company",
  "role": "Software Engineer Intern",
  "status": "interview",
  "applied_on": "2026-12-01",
  "link": "https://example.com/jobs/1",
  "notes": "Recruiter call on Friday.",
  "pinned_at": null,
  "position": null,
  "created_at": "2026-12-01T15:04:05Z",
  "updated_at": "2026-12-03T09:10:11Z"
}
```

- `status`: `wishlist` | `applied` | `oa` | `interview` | `offer` | `rejected`.
- `applied_on`: `YYYY-MM-DD` or `null`; `link`: empty, or an `http(s)://` URL; `notes`: up to 2000 characters.
- `POST /api/applications` takes `{company, role, status?, applied_on?, link?, notes?}`
  (company and role 1-200 characters; status defaults to `wishlist`) and returns the
  `Application` (`201`; `409 too_many_applications` past 500).
- `PATCH /api/applications/{id}` changes only the fields sent; `applied_on: null` clears
  the date, and no other field may be `null`. `DELETE /api/applications/{id}` → `204`.
- `pinned_at`: when the student pinned it to the top of the list, or `null`. Sending
  `{"pinned": true}` pins it (pinning again keeps the first time), `{"pinned": false}`
  unpins it; neither changes `updated_at`. The page lists pinned ones first, most
  recently pinned first.
- `position`: its place in the order the student dragged the list into (lower first), or
  `null` until they first do; until then the page orders by date. `PUT /api/applications/order`
  takes `{"ids": [...]}`, every one of the account's applications once, in the new order
  (`422 bad_order` otherwise), sets `position` 0, 1, 2, ... without changing `updated_at`,
  and returns them in that order. Once the list has positions, a new application, and one
  newly pinned, get a place above all the others.
- Unknown fields are `422`. Another account's application is `404`; signed out, `401 not_signed_in`.

## 16d. Resume versions

The resume in use is still the profile's `resume_text` (section 16); the Resume Studio
keeps every change to it as a version. Uploading a resume (from the profile or the studio)
adds an `upload` version, keeping the PDF itself when it is one; saving the profile with a
new resume text also adds one; an account with a resume from before versions were kept gets it as its
first version the first time they are listed. At most 50 are kept; past that, the oldest go.

`GET /api/resume/versions` returns `ResumeVersions`, newest first, without the text:

```json
{
  "current_id": 12,
  "versions": [
    { "id": 12, "source": "edit", "note": "Tailored for Stripe", "file_name": "resume.pdf", "chars": 3412, "created_at": "2026-12-09T15:04:05Z", "pdf_version_id": 9, "editable": false }
  ]
}
```

- `source`: `upload` (from the profile) | `edit` (saved in the studio) | `restore` (older
  data only: using an earlier version no longer copies it).
- `editable`: made in the editor, with its Typst source kept: `GET /api/resume/versions/{id}`
  then includes `typst_source` (`null` for every other version), which the editor can open.
- `current_id`: the version in use (the one last saved, uploaded or used again), or `null`.
- `pdf_version_id`: the version whose PDF shows with this one (itself for a PDF upload; the
  PDF it came from for an edit or a restore), or `null` when there is none: a Word or text
  upload, a resume from before versions were kept, or a PDF past the newest 20 (older
  uploads keep only their text). `GET /api/resume/versions/{that id}/pdf` sends the PDF
  (`application/pdf`, inline, with `Content-Security-Policy: sandbox`); `404` when none.
- `POST /api/resume/upload` takes a multipart `file` (PDF, Word or text, up to 5 MB), an
  optional `note` and an optional `typst_source` (the editor's, up to 100,000 characters), and makes its text the resume in use as a new `upload` version: `201`
  with the `ResumeVersion` plus `truncated` (more text than the 15,000 kept); `413` over
  5 MB, `422` when no text can be read. The PDF is kept only if it starts with `%PDF-`.
- `GET /api/resume/versions/{id}` returns that version with its `text`.
- `POST /api/resume/versions` takes `{text, note?}` (text 1-15,000 characters, note up to
  120) and makes the text the resume in use, as a new `edit` version (`201`; `422` with
  `code: unchanged` if it is the same text).
- `POST /api/resume/versions/{id}/restore` makes that version the one in use again and
  returns it (`200`). Nothing is copied: it keeps its name and note, and `current_id`
  points at it. Any other version can be used again the same way.
- `DELETE /api/resume/versions/{id}` deletes a version for good, with its PDF (`204`). The
  version in use can't be deleted (`409 in_use`); versions that showed its PDF then have
  none (`pdf_version_id: null`).
- Another account's version is `404`; signed out, `401 not_signed_in`.

### Typst editor draft

The Resume Studio's editor keeps one Typst draft per account. The browser compiles it;
the server only stores the text and never runs it.

- `GET /api/resume/source` → `{ "source": "= Alex Doe\n...", "updated_at": "2026-12-09T19:00:00Z" }`;
  `{ "source": "", "updated_at": null }` before the editor is first used.
- `PUT /api/resume/source` takes `{ "source": "..." }` (at most 100,000 characters; `""`
  allowed) and returns the same shape. Saving the draft doesn't change the resume in use:
  the editor saves a compiled PDF through `POST /api/resume/upload` for that.

## 16e. Resume chat

The Resume Studio's AI Mentor tab: one conversation per account with Aivana about the resume in
use (Aivana sees its text, cut at 12,000 characters, and the newest messages that fit).
It is told never to invent facts, only to rework what the resume says, and to use
placeholders like `[number]` for anything the student must supply.

`GET /api/resume/chat` returns a `ResumeChat`:

```json
{
  "messages": [
    { "role": "user", "content": "Review my resume", "created_at": "2026-12-09T15:04:05Z" },
    { "role": "assistant", "content": "**Overall:** ...", "created_at": "2026-12-09T15:04:12Z" }
  ],
  "left_today": 19,
  "daily_limit": 20
}
```

- `POST /api/resume/chat` takes `{content}` (1-2,000 characters, not blank) and returns the
  `ResumeChat` with Aivana's reply (Markdown) last. Nothing is saved or counted if Aivana
  can't answer. `422 no_resume` without a resume; `429 daily_limit` past 20 messages a day
  (UTC); `429` with `retry_after_s` while Aivana rate limits, `502` for other failures;
  `409 busy` while the previous message is being answered.
- `DELETE /api/resume/chat` (Start over) hides the conversation and returns the empty
  `ResumeChat`; the day's count is kept.
- `POST /api/resume/editor/edit` is the editor page's AI editor, a separate role from the
  Mentor (it doesn't ask or comment, it carries out the instruction). It takes
  `{source, instruction}` (the Typst draft, and 1-2,000 characters) and returns the draft
  changed, unsaved, for the student to accept or reject:

  ```json
  {
    "source": "...the Typst draft, changed...",
    "changes": [{ "before": "\"Your Name\"", "after": "\"Nancy\"" }],
    "left_today": 19
  }
  ```

  One Aivana call, counted toward the same 20 a day as Mentor messages only when it
  produces a change. Edits whose text isn't in the draft exactly once are dropped;
  `422 cant_apply` when none fit (not counted), `429 daily_limit`, `409 busy`, `502` from
  Aivana (not counted).
- Signed out, `401 not_signed_in`.

---

## 17. Community

Anyone can read; writing needs an account (`401 not_signed_in` signed out), and only
the author may edit or delete a post (`403 not_yours`). A removed or unknown post is
`404 not_found`.

**Posting is just text.** `POST /api/community/posts` takes a `PostWrite`:

```json
{ "section": "interview", "body": "Example Corp SWE intern: OA and two rounds\nOnline assessment first, then...", "anonymous": false }
```

- `section`: `interview` (Interview Experiences) | `question` | `offer` | `resume` | `visa` |
  `life`: the category the writer chose. (Posts from the old `experience` section moved to
  `life`.) `body` 3-10,000 characters; its first line is the post's `title`
  (up to 120 characters).
- **Authors are shown by their username**: `author` is the username of whoever wrote the
  post or reply, kept with it when written. `anonymous: true` (optional, default `false`)
  posts as `"Anonymous"` instead; the post still keeps its author's account, so the
  site's admins can tell who wrote it, but no other member can. Posts and replies written
  before usernames were shown keep the label they had then (the author's Profile: target
  role and university, or major), or `"Anonymous"` when that Profile was empty.
  `GET /api/community/me` returns `{label, moderator}`: how you'd appear on a post written
  now (your username), and whether you moderate.
- `PUT /api/community/posts/{id}` takes `{"body": "..."}`: the text changes, the section stays.
- An account may write 10 posts and 50 replies in any 24 hours; past that, `429
  daily_limit` with a message to show. Moderators have no limit. Only posts and replies
  still there count, so deleting one frees a place.

`GET /api/community/posts?section=&q=&sort=latest|hot|new|top&view=all|unread|mine|featured&offset=0&limit=20` returns a
`PostPage` `{items: PostSummary[], total}`: `latest` (the default) puts pinned posts
first (from any section, unless searching), then the most recently posted or replied to; `new` is newest posted first; `top`
is most votes first. `q` searches the text and the author label. `limit` is 1-50.
Without `section` the list has every section's posts. `view=featured` keeps the posts
moderators featured, open to everyone. `hot` keeps posts with activity in
the last 14 days, most first by replies x2 + Helpful x3 + views / 20 (pinned posts aren't
put first or shown in other sections). `view=unread` keeps the signed-in user's tracked
posts with unread replies and `view=mine` the posts they wrote or replied to; `section`
still narrows them, and `latest` doesn't put pinned posts first there; signed out, `401
not_signed_in`.

A `PostSummary` has `id, section, title, excerpt` (the rest of the text, up to 200
characters), `author`, `votes, comments` (replies), `views, voted` (by the signed-in
user), `pinned`, `participants` (the author, then up to four recent repliers, each
person once, as their labels), `created_at` and `last_activity_at` (posted or last
replied to), and, for the signed-in user, `new` (posted in the last 2 days by someone
else and never opened), `unread` (replies by others since they last opened it, in a post
they wrote or replied to; 0 otherwise) and `read` (opened before); signed out these are
`false`, `0`, `false`; and `hot`: one of the three hottest topics right now (the top of
the Hot ranking, if they have any activity); and `featured`: chosen by moderators. `GET /api/community/posts/{id}` counts a view, marks the post read
up to its newest reply for the signed-in user, and returns a `Post`: a `PostSummary` plus
`body`, `mine` and `updated_at`. Posting or replying also marks the post read.

`GET /api/community/stats` returns `{"topics": 42, "members": 18, "this_week": 6}`: visible
topics, the people who have posted or replied, and topics started in the last 7 days.
Open to everyone. The app doesn't show these numbers at the moment.

`GET /api/community/unread` returns `{"topics": 3, "notifications": 2}`: how many tracked
posts have unread replies, and how many notifications are unread (for badges); `401`
signed out.

**Notifications** (signed in, else `401`). `GET /api/community/notifications` returns the
latest 30, newest first, leaving out hidden topics:

```json
[{ "id": 4, "kind": "replied", "post_id": 12, "post_title": "Amazon SDE intern: OA, then one final",
   "comment_id": 31, "actor": "alice", "count": 3, "read": false,
   "at": "2026-12-08T15:00:00Z" }]
```

- `kind`: `replied` (a reply in your topic), `replied_to_you` (an answer to one of your
  replies; then not also `replied` for that reply) or `helpful` (your topic marked
  Helpful; `actor` and `comment_id` are null, votes being anonymous).
- `comment_id` is the first reply it is about; `actor` the latest replier as shown on
  their reply (username, or an older label); `count` how many were merged: while a notification is unread, more of the same
  kind about the same topic add to it. Nobody is told about their own doings.
- Opening the topic (`GET /api/community/posts/{id}`) reads its notifications;
  `POST /api/community/notifications/read` reads them all (`204`). Deleting a topic deletes
  its notifications.

**Votes.** `POST /api/community/posts/{id}/vote` marks a post helpful (again changes
nothing; not on your own post, `409 own_post`); `DELETE` takes it back. Both return
`VoteResult` `{votes, voted}`: the post's count and whether you voted.

**Comments.** `GET /api/community/posts/{id}/comments` returns `Comment[]`, oldest first:

```json
[
  { "id": 7, "author": "Anonymous", "body": "How long was the OA?", "mine": false, "created_at": "2026-12-06T15:00:00Z", "reply_to": null },
  { "id": 8, "author": "Data Analyst Intern · Purdue University", "body": "About 90 minutes.", "mine": false,
    "created_at": "2026-12-06T16:00:00Z", "reply_to": { "id": 7, "author": "Anonymous", "excerpt": "How long was the OA?", "removed": false } }
]
```

`reply_to` is the reply this one answers: its `author` and the start of its text (`excerpt`,
up to 80 characters), or `{"id": 7, "removed": true}` (author and excerpt null) once that
reply was deleted or hidden; `null` for a plain reply.

`POST /api/community/posts/{id}/comments` takes `{"body": "...", "reply_to": 7, "anonymous":
false}` (1-2,000 characters; `reply_to` optional, a visible reply in the same post, else
`422 bad_reply_to`; `anonymous` optional, shows the reply as `"Anonymous"` like a post)
and returns `201 Comment`. `DELETE /api/community/comments/{id}` deletes your own
(`204`; someone else's is `403 not_yours`).


**Reports.** `POST /api/community/reports` flags a post or a reply for moderators:

```json
{ "post_id": 12, "reason": "confidential", "note": "Lists the exact OA problems." }
```

- Exactly one of `post_id` and `comment_id`. `reason`: `confidential` (exact interview
  questions or confidential info) | `spam` | `harassment` | `other`; `note` up to 500
  characters, optional.
- Once per person per post or reply (`409 already_reported`), never your own
  (`409 own_content`); `404 not_found` if it's gone, or is a reply under a hidden post. Returns `201 {hidden}`: `true` when
  this report was the third from different people, which hides the content pending a
  moderator.

**Moderators** are the usernames in `COMMUNITY_MODERATORS` (backend/.env, any case);
`GET /api/community/me` says `moderator: true` for them. Anyone else gets
`403 not_moderator` from:

- `GET /api/community/reports`: `ReportedItem[]`, every post and reply with open
  reports, most reporters first: `{kind: post | reply, id, post_id, title` (the post's),
  `text, author, hidden` (by reports, pending), `reporters, reasons` (`{reason: count}`),
  `notes, last_reported_at}`.
- `POST /api/community/moderate` `{kind, id, action}` → `204`. `hide`: gone for everyone,
  its reports resolved. `dismiss`: its reports dropped, and shown again if reports had
  hidden it (content a moderator hid stays hidden). `pin` / `unpin` and `feature` /
  `unfeature`: posts only (`422 not_a_post`).
---

## Development Rule

Frontend mock data and backend responses should follow these formats.

**Development order:**

```
Shared Data Format
  → Frontend with Mock Data + Backend Development
  → Integration
```

Any shared format changes should be discussed before implementation.
