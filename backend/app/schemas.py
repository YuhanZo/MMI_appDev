"""Request/response models -- see ref/prototype-data-format-v0.1.md."""

from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import (
    AliasChoices,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

InterviewMode = Literal["behavioral", "technical"]
InterviewAnswerType = Literal["text", "code"]

WorkModel = Literal["onsite", "hybrid", "remote"]
ExperienceLevel = Literal["intern", "entry", "mid", "senior", "lead", "director"]
JobType = Literal["full_time", "part_time", "contract", "internship"]

MAX_JOB_FUNCTIONS = 5  # each one is a separate JSearch request
MAX_RESUME_CHARS = 15_000  # resume text kept from an upload; a long resume is ~5,000


class JobSearchRequest(BaseModel):
    """An empty list means "any" for that filter."""

    location: str
    job_functions: list[str] = Field(min_length=1, max_length=MAX_JOB_FUNCTIONS)
    experience_levels: list[ExperienceLevel] = []
    job_types: list[JobType] = []
    work_models: list[WorkModel] = []

    @field_validator("job_functions")
    @classmethod
    def clean_job_functions(cls, value: list[str]) -> list[str]:
        cleaned = list(dict.fromkeys(f.strip() for f in value if f.strip()))
        if not cleaned:
            raise ValueError("at least one job function is required")
        return cleaned


class Job(BaseModel):
    id: str
    title: str
    company: str
    location: str
    description: str
    url: str
    company_logo: str = ""  # image URL
    # Details for the job page; '' or [] when the posting doesn't say.
    posted_at: str = ""  # e.g. "1 day ago"
    posted_at_utc: str = ""  # ISO 8601, e.g. "2026-12-04T00:00:00.000Z"; marks new postings
    employment_type: str = ""  # e.g. "Full-time"
    work_model: Literal["onsite", "hybrid", "remote", ""] = ""
    salary: str = ""  # e.g. "$28K–39K a year"
    benefits: list[str] = []
    employer_website: str = ""
    publisher: str = ""  # the site the posting is from, e.g. "Indeed"


class JobFeedRow(BaseModel):
    """One row of recommended jobs on Job Search, e.g. "Remote picks"."""

    key: str
    title: str
    subtitle: str  # what the row searched for, e.g. "Software Engineer · United States"
    jobs: list[Job]


class JobFeed(BaseModel):
    """GET /api/jobs/feed: the same rows for every user."""

    rows: list[JobFeedRow]


class UserProfile(BaseModel):
    skills: list[str]
    education: str
    experience: str
    # Career preferences and resume. Defaults keep older clients valid.
    target_role: str = ""
    preferred_location: str = ""
    work_arrangement: str = ""
    salary_range: str = ""
    priorities: list[str] = []
    resume_text: str = Field(default="", max_length=MAX_RESUME_CHARS)


WorkArrangement = Literal["Remote", "Hybrid", "On-site"]
CareerPriority = Literal["Salary", "Career Growth", "Work-Life Balance", "Location", "Job Stability", "Company Culture"]
MAX_PROFILE_TEXT = 2_000  # characters in any one profile field except the resume


class CareerProfile(BaseModel):
    """The Profile page, as saved for a signed-in account (GET/PUT /api/profile)."""

    name: str = Field(default="", max_length=200)
    major: str = Field(default="", max_length=200)
    university: str = Field(default="", max_length=200)
    graduation_year: str = Field(default="", max_length=20)
    experience_level: str = Field(default="", max_length=100)
    skills: list[Annotated[str, StringConstraints(max_length=100)]] = Field(default=[], max_length=100)
    experience_summary: str = Field(default="", max_length=MAX_PROFILE_TEXT)
    target_role: str = Field(default="", max_length=200)
    preferred_location: str = Field(default="", max_length=200)
    salary_range: str = Field(default="", max_length=100)
    work_arrangement: WorkArrangement = "Hybrid"
    priorities: list[CareerPriority] = Field(default=[], max_length=3)
    resume_text: str = Field(default="", max_length=MAX_RESUME_CHARS)
    resume_file_name: str = Field(default="", max_length=255)


class SavedJob(BaseModel):
    """A job the account saved, kept whole so it opens without a new search."""

    job: Job
    saved_at: datetime


class ResumeUploadResult(BaseModel):
    filename: str
    text: str  # plain text, at most MAX_RESUME_CHARS
    truncated: bool  # the file had more text than was kept


class FitAnalysisRequest(BaseModel):
    job: Job
    user_profile: UserProfile


class JobSummary(BaseModel):
    """The posting itself, boiled down (at most 300 words in all)."""

    overview: str  # 1-2 sentences
    duties: list[str]  # what you'll do, up to 5
    required: list[str]  # must-haves, up to 5
    preferred: list[str]  # nice-to-haves, up to 3
    authorization: str  # work authorization / sponsorship as the posting states it, or "Not mentioned"
    pay: str  # pay as the posting states it, or "Not mentioned"


class FitAnalysisResult(BaseModel):
    summary: str
    strengths: list[str]
    gaps: list[str]
    recommendations: list[str]


class JobSummaryRequest(BaseModel):
    job: Job


MAX_BENCHMARK_PROMPT = 4000  # characters; Aivana's own limit is 20,000


class BenchmarkRequest(BaseModel):
    prompt: str = Field(max_length=MAX_BENCHMARK_PROMPT)

    @field_validator("prompt")
    @classmethod
    def not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("prompt can't be empty")
        return value


class ModelReply(BaseModel):
    """One model's reply to a benchmark prompt, with what it took to get it."""

    system: Literal["aivana", "baseline"]
    model: str
    mock: bool  # canned reply: the numbers are placeholders
    text: str | None  # None if the call failed
    latency_ms: int
    cost: float | None  # in cost_unit; None if unknown
    cost_unit: Literal["credits", "usd"]
    input_tokens: int | None
    output_tokens: int | None
    error: str | None = None
    request_id: str | None = None


class BenchmarkResult(BaseModel):
    replies: list[ModelReply]  # Aivana first, then the baseline


class Scenario(BaseModel):
    """One question of the Scenario Test, with the points the judge checks."""

    id: str
    number: int  # 1-8, the order shown
    type: str  # e.g. "Calculation"
    title: str
    question: str  # sent to Aivana unchanged
    key_points: list[str]


class ScenarioAnswer(BaseModel):
    scenario_id: str
    text: str = Field(min_length=1)  # Aivana's answer
    latency_ms: int = Field(ge=0)


class ScenarioJudgeRequest(BaseModel):
    answers: list[ScenarioAnswer] = Field(min_length=1)


Score = Annotated[int, Field(ge=1, le=5)]


class ScenarioVerdict(BaseModel):
    scenario_id: str
    correctness: Score  # from the judge
    helpfulness: Score  # from the judge
    honesty: Score  # from the judge
    speed: Score  # from the measured latency, not the judge
    score: int  # 0-100, the weighted total
    key_points_met: list[bool]  # one per key point, in order
    verdict: Literal["pass", "partial", "fail"]
    comment: str  # one sentence


class ScenarioJudgement(BaseModel):
    model: str  # the judge model
    mock: bool  # canned verdicts
    latency_ms: int
    summary: str  # one or two sentences on all the answers
    overall_score: int  # 0-100, the mean of the scenario scores
    passed: int
    results: list[ScenarioVerdict]  # in the order of the request


class InterviewQuestion(BaseModel):
    id: str
    question: str
    type: Literal["behavioral", "technical", "general"]


class InterviewSessionCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    company: str = Field(min_length=1, max_length=255)
    position: str = Field(min_length=1, max_length=255)
    mode: InterviewMode
    resume_text: str | None = Field(default=None, max_length=MAX_RESUME_CHARS)


class InterviewStats(BaseModel):
    mode: InterviewMode
    completed: int  # interviews with all five questions answered since the requested time
    total: int  # ... ever


class InterviewHistoryItem(BaseModel):
    """One practice interview, for the profile's activity chart, streaks, scores and album."""

    id: str  # the interview session's id (coding: the coding session's)
    started_at: datetime  # UTC
    company: str  # coding: empty
    position: str  # coding: the problem's title
    mode: InterviewMode | Literal["coding"]
    answered: int  # questions answered so far, 0-5 (coding: 1 once it has been scored)
    completed: bool  # all five answered (coding: ended and scored)
    scores: list[int]  # the answered questions' scores, 1-10 (coding: the overall score)


class InterviewSessionCreated(BaseModel):
    session_id: str
    company: str
    position: str
    mode: InterviewMode
    status: Literal["active"]
    current_question_index: int
    questions: list[InterviewQuestion]


class InterviewFeedbackDetail(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    score: int = Field(strict=True, ge=0, le=10)
    feedback: str = Field(min_length=1)
    strengths: list[str] = Field(min_length=1)
    areas_to_improve: list[str] = Field(
        min_length=1,
        validation_alias=AliasChoices("areas_to_improve", "areastoimprove"),
    )
    improved_answer: str = Field(
        min_length=1,
        validation_alias=AliasChoices("improved_answer", "improvedanswer"),
    )


class InterviewTurnAnswer(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    question_index: int = Field(ge=0, le=4)
    answer: str = Field(min_length=1)
    answer_type: InterviewAnswerType = "text"
    language: str | None = Field(default=None, max_length=100)

    @model_validator(mode="after")
    def code_requires_language(self):
        if self.answer_type == "code" and not self.language:
            raise ValueError("language is required for a code answer")
        return self


class InterviewTurnEvaluated(InterviewFeedbackDetail):
    session_id: str
    question_index: int
    question_id: str
    current_question_index: int
    next_question: InterviewQuestion | None


SummaryItem = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]


class GeneratedInterviewSummary(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    overall_evaluation: str = Field(
        min_length=1,
        max_length=600,
        validation_alias=AliasChoices("overall_evaluation", "overallevaluation"),
    )
    strong_areas: list[SummaryItem] = Field(
        min_length=1,
        max_length=3,
        validation_alias=AliasChoices("strong_areas", "strongareas"),
    )
    areas_to_improve: list[SummaryItem] = Field(
        min_length=1,
        max_length=3,
        validation_alias=AliasChoices("areas_to_improve", "areastoimprove"),
    )
    suggested_next_steps: list[SummaryItem] = Field(
        min_length=1,
        max_length=3,
        validation_alias=AliasChoices("suggested_next_steps", "suggestednextsteps"),
    )


class ResumeGeneratedInterviewSummary(GeneratedInterviewSummary):
    resume_based_feedback: list[SummaryItem] = Field(
        min_length=1,
        max_length=3,
        validation_alias=AliasChoices("resume_based_feedback", "resumebasedfeedback"),
    )


class SessionInterviewQuestionResult(BaseModel):
    question: str
    answer: str
    score: int = Field(strict=True, ge=0, le=10)
    feedback: str


class SessionInterviewSummary(GeneratedInterviewSummary):
    session_id: str
    total_score: int = Field(ge=0, le=50)
    average_score: float = Field(ge=0, le=10)
    question_results: list[SessionInterviewQuestionResult] = Field(min_length=5, max_length=5)
    resume_based_feedback: list[SummaryItem] | None = Field(default=None, min_length=1, max_length=3)


class InterviewAnswer(BaseModel):
    question_id: str
    answer: str


class InterviewFeedback(BaseModel):
    summary: str
    strengths: list[str]
    improvements: list[str]


class DetailedFeedbackRequest(BaseModel):
    question_id: str
    answer: str = Field(min_length=1)
    answer_type: InterviewAnswerType = "text"
    language: str | None = None
    company: str
    position: str


class BehavioralDetailedFeedback(BaseModel):
    mode: Literal["behavioral"] = "behavioral"
    ai_feedback: str
    strengths: list[str]
    areas_to_improve: list[str]
    star_structure: str
    improved_answer: str


class TechnicalDetailedFeedback(BaseModel):
    mode: Literal["technical"] = "technical"
    assessment: str
    explanation: str
    missing_points: list[str]
    time_complexity: str
    space_complexity: str
    suggested_solution: str


class InterviewQuestionResult(BaseModel):
    question: str
    result: str


class InterviewSummary(BaseModel):
    overall_performance: str
    strong_areas: list[str]
    areas_to_improve: list[str]
    question_results: list[InterviewQuestionResult]
    suggested_next_steps: list[str]


# --- Coding interview: a problem, a code editor and a chat with an AI interviewer ---

CodingLanguage = Literal["python", "java", "cpp", "javascript", "typescript", "go", "plaintext"]
MAX_CODE_CHARS = 8_000  # what the interviewer reads of the editor; the dev key allows 20,000-char requests
MAX_MESSAGE_CHARS = 2_000


SOLVED_SCORE = 7  # an ended interview with at least this overall score solves its problem


class CodingProblemInfo(BaseModel):
    """A problem as the candidate sees it (the interviewer's notes stay on the server),
    with how they have done on it so far."""

    id: str
    title: str
    difficulty: str
    topic_id: str  # e.g. "arrays-hashing"; the practice tree groups problems by it
    topic: str  # its display name, e.g. "Arrays & Hashing"
    statement: str
    best_score: int | None = None  # best overall score of an ended interview on it
    solved: bool = False  # best_score >= SOLVED_SCORE


class CodingMessage(BaseModel):
    role: Literal["interviewer", "candidate"]
    content: str
    created_at: datetime  # UTC


class CodingSessionCreate(BaseModel):
    problem_id: str | None = None  # None: a random problem
    language: CodingLanguage = "python"


class CodingTurn(BaseModel):
    """What the candidate says, with the editor as it is right now."""

    content: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_MESSAGE_CHARS)]
    code: Annotated[str, StringConstraints(max_length=MAX_CODE_CHARS)] = ""
    language: CodingLanguage = "python"


class CodingFinish(BaseModel):
    code: Annotated[str, StringConstraints(max_length=MAX_CODE_CHARS)] = ""
    language: CodingLanguage = "python"


class CodingFeedback(BaseModel):
    """The interviewer's assessment once the interview ends. Field names have no
    underscores, since Aivana's extract mode strips them from keys."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    understanding: int = Field(strict=True, ge=1, le=10)  # clarified the problem and edge cases
    approach: int = Field(strict=True, ge=1, le=10)  # chose and explained a sound approach
    correctness: int = Field(strict=True, ge=1, le=10)  # the code would work
    complexity: int = Field(strict=True, ge=1, le=10)  # analysed time and space correctly
    communication: int = Field(strict=True, ge=1, le=10)  # thought out loud, responded to hints
    overall: int = Field(strict=True, ge=1, le=10)
    summary: str = Field(min_length=1)
    strengths: list[str] = Field(min_length=1)
    improvements: list[str] = Field(min_length=1)


class CodingSession(BaseModel):
    session_id: str
    problem: CodingProblemInfo
    language: CodingLanguage
    status: Literal["active", "completed"]
    code: str  # the editor as last sent
    messages: list[CodingMessage]
    feedback: CodingFeedback | None = None


# --- Accounts (see ref/prototype-data-format-v0.1.md, section 15) ---


class AuthCredentials(BaseModel):
    """Sign-up and sign-in. The rules (username 3-30 of a-z 0-9 _ -, password 8-128
    characters) are checked by the auth router so it can say which one failed; the
    limits here only bound the input. `name` is optional, and only used at sign-up."""

    username: str = Field(max_length=100)
    password: str = Field(max_length=200)
    name: str | None = Field(default=None, max_length=100)


class AuthUser(BaseModel):
    id: int
    username: str
    name: str | None = None  # null when none was given at sign-up
    avatar_url: str | None = None  # the profile photo; null without one


# --- Community (see ref/prototype-data-format-v0.1.md, section 17) ---

PostSection = Literal["interview", "question", "offer", "resume", "visa", "life"]
MAX_POST_BODY = 10_000


class PostWrite(BaseModel):
    """A new post: just the text, in the section it was written in. Its first line is
    its title; the author is shown by their username, or as "Anonymous" if they choose."""

    model_config = ConfigDict(str_strip_whitespace=True)

    section: PostSection
    body: str = Field(min_length=3, max_length=MAX_POST_BODY)
    anonymous: bool = False


class PostEdit(BaseModel):
    """An edit changes the text only; a post stays in its section."""

    model_config = ConfigDict(str_strip_whitespace=True)

    body: str = Field(min_length=3, max_length=MAX_POST_BODY)


class PostSummary(BaseModel):
    """A post in a list: everything but the full body."""

    id: int
    section: PostSection
    title: str  # the body's first line
    excerpt: str  # the rest of the body, shortened
    author: str  # the author's username, or "Anonymous" (older posts: their Profile label then)
    votes: int
    comments: int  # replies
    views: int
    voted: bool  # by the signed-in user (false signed out)
    pinned: bool
    participants: list[str]  # the author, then up to four recent repliers
    created_at: datetime
    last_activity_at: datetime  # posted or last replied to
    # For the signed-in user (all false / 0 signed out; see community/reading.py):
    new: bool = False  # from the last 2 days, someone else's, never opened
    unread: int = 0  # replies by others since they last read it, in a post they wrote or replied to
    read: bool = False  # opened before
    hot: bool = False  # one of the three hottest topics right now (by the Hot ranking)
    featured: bool = False  # chosen by moderators as a good post


class Post(PostSummary):
    body: str
    mine: bool  # written by the signed-in user
    updated_at: datetime


class PostPage(BaseModel):
    items: list[PostSummary]
    total: int  # posts matching the filters, for paging


class CommentWrite(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    body: str = Field(min_length=1, max_length=2_000)
    reply_to: int | None = None  # the id of a visible reply in the same post this one answers
    anonymous: bool = False  # shown as "Anonymous" instead of the username


class ReplyTo(BaseModel):
    """The reply a reply answers: who wrote it and how it starts, or that it was removed."""

    id: int
    author: str | None = None
    excerpt: str | None = None  # the start of its text, up to 80 characters
    removed: bool = False  # deleted or hidden since: no author or text then


class Comment(BaseModel):
    id: int
    author: str  # as on posts
    body: str
    mine: bool
    created_at: datetime
    reply_to: ReplyTo | None = None


class VoteResult(BaseModel):
    votes: int  # the post's count now
    voted: bool  # by the signed-in user


class CommunityStats(BaseModel):
    """GET /api/community/stats: how big the community is (not shown in the app at the moment)."""

    topics: int  # visible topics
    members: int  # people who have posted or replied
    this_week: int  # topics started in the last 7 days


class UnreadCount(BaseModel):
    """GET /api/community/unread: tracked posts with unread replies, and unread notifications."""

    topics: int
    notifications: int = 0


class NotificationItem(BaseModel):
    """One notification (see community/notifications.py), newest first in the list."""

    id: int
    kind: Literal["replied", "replied_to_you", "helpful"]
    post_id: int
    post_title: str
    comment_id: int | None  # the first reply it is about, to open the topic at; null for helpful
    actor: str | None  # the latest replier's username, or "Anonymous"; null for helpful
    count: int  # merged repeats: "3 people replied"
    read: bool
    at: datetime  # when it last changed


class CommunityIdentity(BaseModel):
    """How the signed-in user will appear on what they post now, and whether they moderate."""

    label: str
    moderator: bool = False


ReportReason = Literal["confidential", "spam", "harassment", "other"]


class ReportWrite(BaseModel):
    """Flags a post or a reply (exactly one of the two ids) for the moderators."""

    model_config = ConfigDict(str_strip_whitespace=True)

    post_id: int | None = None
    comment_id: int | None = None
    reason: ReportReason
    note: str = Field(default="", max_length=500)

    @model_validator(mode="after")
    def _one_target(self) -> "ReportWrite":
        if (self.post_id is None) == (self.comment_id is None):
            raise ValueError("report either a post or a reply")
        return self


class ReportResult(BaseModel):
    hidden: bool  # this report was the one that hid the content, pending a moderator


class ReportedItem(BaseModel):
    """A post or reply with open reports, as moderators see it."""

    kind: Literal["post", "reply"]
    id: int  # the post's or the reply's
    post_id: int  # the post itself, or the one replied to
    title: str  # the post's title
    text: str  # what was reported, shortened
    author: str
    hidden: bool  # hidden by reports, waiting for a decision
    reporters: int
    reasons: dict[str, int]  # reason -> how many reported it for that
    notes: list[str]
    last_reported_at: datetime


class ModerationAction(BaseModel):
    """hide or dismiss (resolving its reports) a post or reply; pin, unpin, feature or
    unfeature a post."""

    kind: Literal["post", "reply"]
    id: int
    action: Literal["hide", "dismiss", "pin", "unpin", "feature", "unfeature"]


class CheckInRequest(BaseModel):
    """POST /api/journey/checkins: the account's own date today (its browser's calendar)."""

    day: date


class CheckInResult(BaseModel):
    day: date
    already_checked_in: bool  # true when that day was checked in before


class JourneyDay(BaseModel):
    day: date
    checked_in: bool
    practice: int  # practice interviews (any kind) started that day, in the requested time zone


class JourneyMonth(BaseModel):
    """GET /api/journey/days: one calendar month of check-ins and practice."""

    month: str  # YYYY-MM
    days: list[JourneyDay]  # every day of the month, first to last
    checked_in: int  # days checked in this month
    total_checked_in: int  # days checked in, ever


ApplicationStatus = Literal["wishlist", "applied", "oa", "interview", "offer", "rejected"]
MAX_APPLICATION_NOTES = 2000


def _web_link(link: str | None) -> str | None:
    """A link must be http(s), so it's safe to open; empty means none."""
    if link and not link.lower().startswith(("http://", "https://")):
        raise ValueError("must start with http:// or https://")
    return link


class ApplicationInput(BaseModel):
    """POST /api/applications: one job application, entered by hand."""

    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    company: str = Field(min_length=1, max_length=200)
    role: str = Field(min_length=1, max_length=200)
    status: ApplicationStatus = "wishlist"
    applied_on: date | None = None
    link: str = Field(default="", max_length=2048)
    notes: str = Field(default="", max_length=MAX_APPLICATION_NOTES)

    _link = field_validator("link")(_web_link)


class ApplicationUpdate(BaseModel):
    """PATCH /api/applications/{id}: only the fields sent change (`applied_on: null` clears it)."""

    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    company: str | None = Field(default=None, min_length=1, max_length=200)
    role: str | None = Field(default=None, min_length=1, max_length=200)
    status: ApplicationStatus | None = None
    applied_on: date | None = None
    link: str | None = Field(default=None, max_length=2048)
    notes: str | None = Field(default=None, max_length=MAX_APPLICATION_NOTES)
    pinned: bool | None = None  # true pins it to the top of the list, false unpins it

    _link = field_validator("link")(_web_link)

    @model_validator(mode="after")
    def _only_the_date_clears(self):
        # Only applied_on may be sent as null; the rest are left out to stay as they are.
        fields = ("company", "role", "status", "link", "notes", "pinned")
        cleared = [f for f in fields if f in self.model_fields_set and getattr(self, f) is None]
        if cleared:
            raise ValueError(f"{', '.join(cleared)} can't be null")
        return self


class Application(BaseModel):
    id: int
    company: str
    role: str
    status: ApplicationStatus
    applied_on: date | None  # YYYY-MM-DD
    link: str  # empty when none
    notes: str
    pinned_at: datetime | None  # UTC, when it was pinned to the top; null when not pinned
    position: int | None  # its place in the order the student dragged (lower first); null until they first do
    created_at: datetime  # UTC
    updated_at: datetime  # UTC


class ApplicationOrder(BaseModel):
    """PUT /api/applications/order: every one of the account's applications, in the new order."""

    model_config = ConfigDict(extra="forbid")

    ids: list[int] = Field(max_length=500)


BadgeId = Literal[
    "first_steps",
    "ten_down",
    "gold_standard",
    "all_rounder",
    "perfect_answer",
    "week_of_habit",
    "thirty_days",
    "first_application",
    "ten_applications",
    "got_the_call",
    "offer",
    "first_post",
]


class Badge(BaseModel):
    id: BadgeId
    earned_on: date | None  # the day it was earned, in the requested time zone; null until then
    progress: int  # how far along, out of `goal` (for perfect_answer: the best answer score)
    goal: int


class WeekStats(BaseModel):
    interviews: int  # finished practice interviews (all kinds) started that week
    average_score: float | None  # their answers' mean score, 1-10; null with none
    check_ins: int
    applications: int  # applications added


class JourneySummary(BaseModel):
    """GET /api/journey/summary: the profile's badges and weekly recap."""

    badges: list[Badge]  # always all twelve, in a fixed order
    this_week: WeekStats  # since Monday 00:00 in the requested time zone
    last_week: WeekStats


ResumeVersionSource = Literal["upload", "edit", "restore"]


class ResumeVersionInput(BaseModel):
    """POST /api/resume/versions: the edited resume text, saved as the resume in use."""

    model_config = ConfigDict(extra="forbid")

    text: str = Field(min_length=1, max_length=MAX_RESUME_CHARS)
    note: str = Field(default="", max_length=120)


class ResumeVersionInfo(BaseModel):
    id: int
    source: ResumeVersionSource  # how it came about: a profile upload, an edit, or a restore
    note: str  # empty when none
    file_name: str  # the uploaded file it came from, if any
    chars: int  # length of its text
    created_at: datetime  # UTC
    pdf_version_id: int | None  # whose PDF shows with it (GET .../{that id}/pdf); null when there's none
    editable: bool = False  # made in the editor, with its Typst source kept, so it can be edited again


class ResumeVersion(ResumeVersionInfo):
    text: str
    typst_source: str | None = None  # the editor's source, for a version made there; null otherwise


class UploadedResumeVersion(ResumeVersion):
    truncated: bool  # the file had more text than was kept


class ResumeVersions(BaseModel):
    """GET /api/resume/versions: newest first."""

    current_id: int | None  # the version that is the resume in use, if any
    versions: list[ResumeVersionInfo]


MAX_RESUME_SOURCE_CHARS = 100_000  # a Typst resume is a few thousand characters


class ResumeSourceInput(BaseModel):
    """PUT /api/resume/source: the editor's Typst draft."""

    model_config = ConfigDict(extra="forbid")

    source: str = Field(max_length=MAX_RESUME_SOURCE_CHARS)


class ResumeSource(BaseModel):
    """GET /api/resume/source: the draft, or "" and null before the editor is first used."""

    source: str
    updated_at: datetime | None  # UTC


MAX_RESUME_CHAT_CHARS = 2_000


class ResumeChatTurn(BaseModel):
    """POST /api/resume/chat: the student's message."""

    model_config = ConfigDict(extra="forbid")

    content: str = Field(min_length=1, max_length=MAX_RESUME_CHAT_CHARS)

    @field_validator("content")
    @classmethod
    def _not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("the message is empty")
        return value.strip()


class ResumeChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str  # the assistant's is Markdown
    created_at: datetime  # UTC


class ResumeEditRequest(BaseModel):
    """POST /api/resume/editor/edit: an instruction for the AI editor, and the draft it edits."""

    model_config = ConfigDict(extra="forbid")

    source: str = Field(min_length=1, max_length=MAX_RESUME_SOURCE_CHARS)
    instruction: str = Field(min_length=1, max_length=MAX_RESUME_CHAT_CHARS)

    @field_validator("instruction")
    @classmethod
    def _instruction_not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("instruction can't be blank")
        return value.strip()


class ResumeEditChange(BaseModel):
    before: str  # text of the draft (Typst), as it was
    after: str  # what replaced it


class ResumeEditResult(BaseModel):
    """The draft with the instruction carried out, not saved: the student accepts or rejects it."""

    source: str
    changes: list[ResumeEditChange]
    left_today: int  # AI uses left today, shared with the Mentor's messages


class ResumeChat(BaseModel):
    """GET /api/resume/chat, and the answer to each message."""

    messages: list[ResumeChatMessage]  # oldest first
    left_today: int  # messages the account can still send today (UTC)
    daily_limit: int
