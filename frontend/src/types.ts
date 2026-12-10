// Mirrors ref/prototype-data-format-v0.1.md -- keep in sync with backend/app/schemas.py.

export type WorkModel = 'onsite' | 'hybrid' | 'remote'
export type ExperienceLevel = 'intern' | 'entry' | 'mid' | 'senior' | 'lead' | 'director'
export type JobType = 'full_time' | 'part_time' | 'contract' | 'internship'

export const MAX_JOB_FUNCTIONS = 5 // each one is a separate JSearch request
export const MAX_JOB_DESCRIPTION = 200 // characters in the Job Search description box

// An empty list means "any" for that filter.
export interface JobSearchRequest {
  location: string
  job_functions: string[] // 1-5
  experience_levels: ExperienceLevel[]
  job_types: JobType[]
  work_models: WorkModel[]
}

export interface Job {
  id: string
  title: string
  company: string
  location: string
  description: string
  url: string
  company_logo: string // image URL
  // Details for the job page; '' or [] when the posting doesn't say.
  posted_at?: string // e.g. "1 day ago"
  posted_at_utc?: string // ISO 8601, e.g. "2026-12-08T00:00:00.000Z"; marks new postings
  employment_type?: string // e.g. "Full-time"
  work_model?: 'onsite' | 'hybrid' | 'remote' | ''
  salary?: string // e.g. "$28K–39K a year"
  benefits?: string[]
  employer_website?: string
  publisher?: string // the site the posting is from, e.g. "Indeed"
}

/** One row of recommended jobs on Job Search (GET /api/jobs/feed), e.g. "Remote picks". */
export interface JobFeedRow {
  key: string
  title: string
  subtitle: string // what the row searched for
  jobs: Job[]
}

/** The same rows for every user. */
export interface JobFeed {
  rows: JobFeedRow[]
}

export interface UserProfile {
  skills: string[]
  education: string
  experience: string
  target_role: string
  preferred_location: string
  work_arrangement: string
  salary_range: string
  priorities: string[]
  resume_text: string // '' when no resume is uploaded
}

export interface ResumeUploadResult {
  filename: string
  text: string // plain text extracted from the file
  truncated: boolean // the file had more text than was kept
}

export interface FitAnalysisRequest {
  job: Job
  user_profile: UserProfile
}

// The posting itself, boiled down by the fast baseline model (at most 300 words in all).
export interface JobSummary {
  overview: string // 1-2 sentences
  duties: string[] // up to 5
  required: string[] // up to 5
  preferred: string[] // up to 3
  authorization: string // as the posting states it, or "Not mentioned"
  pay: string // as the posting states it, or "Not mentioned"
}

export interface FitAnalysisResult {
  summary: string
  strengths: string[]
  gaps: string[]
  recommendations: string[]
}

export const MAX_BENCHMARK_PROMPT = 4000 // characters

export interface ModelReply {
  system: 'aivana' | 'baseline'
  model: string
  mock: boolean // canned reply: the numbers are placeholders
  text: string | null // null if the call failed
  latency_ms: number
  cost: number | null // in cost_unit; null if unknown
  cost_unit: 'credits' | 'usd'
  input_tokens: number | null
  output_tokens: number | null
  error: string | null
  request_id: string | null
}

export interface BenchmarkResult {
  replies: ModelReply[] // Aivana first, then the baseline
}

/** One question of the Scenario Test, with the points the judge checks. */
export interface Scenario {
  id: string
  number: number // 1-8, the order shown
  type: string // e.g. "Calculation"
  title: string
  question: string // sent to Aivana unchanged
  key_points: string[]
}

export interface ScenarioAnswer {
  scenario_id: string
  text: string // Aivana's answer
  latency_ms: number
}

export interface ScenarioVerdict {
  scenario_id: string
  correctness: number // 1-5, from the judge
  helpfulness: number // 1-5, from the judge
  honesty: number // 1-5, from the judge
  speed: number // 1-5, from the measured latency
  score: number // 0-100, the weighted total
  key_points_met: boolean[] // one per key point, in order
  verdict: 'pass' | 'partial' | 'fail'
  comment: string
}

export interface ScenarioJudgement {
  model: string // the judge model
  mock: boolean // canned verdicts
  latency_ms: number
  summary: string
  overall_score: number // 0-100, the mean of the scenario scores
  passed: number
  results: ScenarioVerdict[] // in the order of the request
}

export interface InterviewQuestion {
  id: string
  question: string
  type: 'behavioral' | 'technical' | 'general'
}

export interface CreateInterviewSessionRequest {
  company: string
  position: string
  mode: InterviewMode
  resume_text?: string
}

export interface InterviewStats {
  mode: InterviewMode
  completed: number // interviews with all five questions answered since the requested time
  total: number // ... ever
}

/** One practice interview, for the profile's activity chart, streaks and scores. */
export interface InterviewHistoryItem {
  id: string // the interview session's id (coding: the coding session's)
  started_at: string // ISO time, UTC
  company: string // coding: empty
  position: string // coding: the problem's title
  mode: InterviewMode | 'coding'
  answered: number // questions answered so far, 0-5 (coding: 1 once scored)
  completed: boolean // all five answered (coding: ended and scored)
  scores: number[] // the answered questions' scores, 1-10 (coding: the overall score)
}

export interface CreatedInterviewSession {
  session_id: string
  company: string
  position: string
  mode: InterviewMode
  status: 'active'
  current_question_index: number
  questions: InterviewQuestion[]
}

export interface InterviewFeedbackDetail {
  score: number
  feedback: string
  strengths: string[]
  areas_to_improve: string[]
  improved_answer: string
}

export interface InterviewTurnAnswerRequest {
  question_index: number
  answer: string
  answer_type: InterviewAnswerType
  language: string | null
}

export interface InterviewTurnEvaluated extends InterviewFeedbackDetail {
  session_id: string
  question_index: number
  question_id: string
  current_question_index: number
  next_question: InterviewQuestion | null
}

export interface InterviewAnswer {
  question_id: string
  answer: string
}

export interface InterviewFeedback {
  summary: string
  strengths: string[]
  improvements: string[]
}

export type InterviewMode = 'behavioral' | 'technical'

export type InterviewAnswerType = 'text' | 'code'

export interface DetailedFeedbackRequest {
  question_id: string
  answer: string
  answer_type: InterviewAnswerType
  language: string | null
  company: string
  position: string
}

export interface BehavioralDetailedFeedback {
  mode: 'behavioral'
  ai_feedback: string
  strengths: string[]
  areas_to_improve: string[]
  star_structure: string
  improved_answer: string
}

export interface TechnicalDetailedFeedback {
  mode: 'technical'
  assessment: string
  explanation: string
  missing_points: string[]
  time_complexity: string
  space_complexity: string
  suggested_solution: string
}

export type DetailedInterviewFeedback = BehavioralDetailedFeedback | TechnicalDetailedFeedback

export interface InterviewSummary {
  session_id: string
  overall_evaluation: string
  strong_areas: string[]
  areas_to_improve: string[]
  total_score: number
  average_score: number
  question_results: Array<{
    question: string
    answer: string
    score: number
    feedback: string
  }>
  suggested_next_steps: string[]
  resume_based_feedback?: string[]
}

// --- Coding interview (see ref/prototype-data-format-v0.1.md, section 14) ---

export type CodingLanguage = 'python' | 'java' | 'cpp' | 'javascript' | 'typescript' | 'go' | 'plaintext'

export interface CodingProblemInfo {
  id: string
  title: string
  difficulty: string
  topic_id: string // e.g. 'arrays-hashing'; the practice tree groups problems by it
  topic: string // its display name
  statement: string
  best_score: number | null // best overall score of an ended interview on it
  solved: boolean // best_score >= 7
}

export interface CodingMessage {
  role: 'interviewer' | 'candidate'
  content: string
  created_at: string // ISO time, UTC
}

export interface CodingFeedback {
  understanding: number // 1-10
  approach: number
  correctness: number
  complexity: number
  communication: number
  overall: number
  summary: string
  strengths: string[]
  improvements: string[]
}

export interface CodingSession {
  session_id: string
  problem: CodingProblemInfo
  language: CodingLanguage
  status: 'active' | 'completed'
  code: string
  messages: CodingMessage[]
  feedback: CodingFeedback | null
}

// --- Accounts (see ref/prototype-data-format-v0.1.md, section 15) ---

export interface AuthCredentials {
  username: string
  password: string
  name?: string // optional, sign-up only
}

export interface AuthUser {
  id: number
  username: string
  name?: string | null // null when none was given at sign-up
  avatar_url?: string | null // the profile photo; null without one
}

// --- Profile and saved jobs (see ref/prototype-data-format-v0.1.md, section 16) ---

export type WorkArrangementValue = 'Remote' | 'Hybrid' | 'On-site'

export interface CareerProfileData {
  name: string
  major: string
  university: string
  graduation_year: string
  experience_level: string
  skills: string[]
  experience_summary: string
  target_role: string
  preferred_location: string
  salary_range: string
  work_arrangement: WorkArrangementValue
  priorities: string[]
  resume_text: string
  resume_file_name: string
}

export interface SavedJob {
  job: Job
  saved_at: string
}

// --- Community (see ref/prototype-data-format-v0.1.md, section 17) ---

export type PostSection = 'interview' | 'question' | 'offer' | 'resume' | 'visa' | 'life'

/** A new post: just the text (its first line is the title), in the section it was written in. */
export interface PostWrite {
  section: PostSection
  body: string
  anonymous: boolean // shown as "Anonymous" instead of the username
}

export interface PostSummary {
  id: number
  section: PostSection
  title: string // the body's first line
  excerpt: string
  author: string // the author's username, or "Anonymous" (older posts: their Profile label then)
  votes: number
  comments: number // replies
  views: number
  voted: boolean
  pinned: boolean
  participants: string[] // the author, then up to four recent repliers
  created_at: string
  last_activity_at: string
  // For the signed-in user (false / 0 signed out). Optional here so test data can leave them out.
  new?: boolean // from the last 2 days, someone else's, never opened
  unread?: number // replies by others since you last opened it, in a post you wrote or replied to
  read?: boolean // opened before
  hot?: boolean // one of the three hottest topics right now
  featured?: boolean // chosen by moderators as a good post
}

/** GET /api/community/stats: how big the community is (not shown in the app at the moment). */
export interface CommunityStats {
  topics: number
  members: number // people who have posted or replied
  this_week: number // topics started in the last 7 days
}

export interface Post extends PostSummary {
  body: string
  mine: boolean
  updated_at: string
}

export interface PostPage {
  items: PostSummary[]
  total: number
}

/** GET /api/community/unread: posts you wrote or replied to that have unread replies. */
export interface UnreadCount {
  topics: number
  notifications: number
}

/** A notification: replies to your topic, an answer to your reply, or Helpful on your topic. */
export interface NotificationItem {
  id: number
  kind: 'replied' | 'replied_to_you' | 'helpful'
  post_id: number
  post_title: string
  comment_id: number | null // the first reply it is about; null for helpful
  actor: string | null // the latest replier's label; null for helpful (votes are anonymous)
  count: number // merged repeats
  read: boolean
  at: string
}

/** How the signed-in user appears on what they post, and whether they moderate. */
export interface CommunityIdentity {
  label: string
  moderator: boolean
}

/** The reply a reply answers: its author and opening words, or that it was removed. */
export interface ReplyTo {
  id: number
  author: string | null
  excerpt: string | null // up to 80 characters
  removed: boolean // deleted or hidden since
}

export interface Comment {
  id: number
  author: string
  body: string
  mine: boolean
  created_at: string
  reply_to?: ReplyTo | null // optional here so test data can leave it out
}

export interface VoteResult {
  votes: number
  voted: boolean
}

export type ReportReason = 'confidential' | 'spam' | 'harassment' | 'other'

/** Flags a post or a reply (exactly one of the ids) for the moderators. */
export interface ReportWrite {
  post_id?: number
  comment_id?: number
  reason: ReportReason
  note: string
}

export interface ReportResult {
  hidden: boolean // this report hid the content, pending a moderator
}

/** A post or reply with open reports, as moderators see it. */
export interface ReportedItem {
  kind: 'post' | 'reply'
  id: number
  post_id: number
  title: string
  text: string
  author: string
  hidden: boolean // hidden by reports, waiting for a decision
  reporters: number
  reasons: Partial<Record<ReportReason, number>>
  notes: string[]
  last_reported_at: string
}

export interface ModerationAction {
  kind: 'post' | 'reply'
  id: number
  action: 'hide' | 'dismiss' | 'pin' | 'unpin' | 'feature' | 'unfeature'
}

/** POST /api/journey/checkins: the browser's own date today, YYYY-MM-DD. */
export interface CheckInRequest {
  day: string
}

export interface CheckInResult {
  day: string // YYYY-MM-DD
  already_checked_in: boolean // true when that day was checked in before
}

export interface JourneyDay {
  day: string // YYYY-MM-DD
  checked_in: boolean
  practice: number // practice interviews (any kind) started that day, in the requested time zone
}

/** GET /api/journey/days: one calendar month of check-ins and practice. */
export interface JourneyMonth {
  month: string // YYYY-MM
  days: JourneyDay[] // every day of the month, first to last
  checked_in: number // days checked in this month
  total_checked_in: number // days checked in, ever
}

export type ApplicationStatus = 'wishlist' | 'applied' | 'oa' | 'interview' | 'offer' | 'rejected'

/** POST /api/applications: one job application, entered by hand. */
export interface ApplicationInput {
  company: string // 1-200 characters
  role: string // 1-200 characters
  status?: ApplicationStatus // default wishlist
  applied_on?: string | null // YYYY-MM-DD
  link?: string // empty, or http(s)://
  notes?: string // up to 2000 characters
}

/** PATCH /api/applications/{id}: only the fields sent change (`applied_on: null` clears it). */
export type ApplicationUpdate = Partial<ApplicationInput> & { pinned?: boolean } // pinned: pin to the top, or unpin

export interface Application {
  id: number
  company: string
  role: string
  status: ApplicationStatus
  applied_on: string | null // YYYY-MM-DD
  link: string // empty when none
  notes: string
  pinned_at: string | null // ISO time, UTC, when pinned to the top; null when not pinned
  position: number | null // its place in the order the student dragged (lower first); null until they first do
  created_at: string // ISO time, UTC
  updated_at: string // ISO time, UTC
}

export type BadgeId =
  | 'first_steps'
  | 'ten_down'
  | 'gold_standard'
  | 'all_rounder'
  | 'perfect_answer'
  | 'week_of_habit'
  | 'thirty_days'
  | 'first_application'
  | 'ten_applications'
  | 'got_the_call'
  | 'offer'
  | 'first_post'

export interface Badge {
  id: BadgeId
  earned_on: string | null // YYYY-MM-DD in the requested time zone; null until earned
  progress: number // out of `goal` (perfect_answer: the best answer score)
  goal: number
}

export interface WeekStats {
  interviews: number // finished practice interviews (all kinds) started that week
  average_score: number | null // their answers' mean score, 1-10; null with none
  check_ins: number
  applications: number // applications added
}

/** GET /api/journey/summary: the profile's badges and weekly recap. */
export interface JourneySummary {
  badges: Badge[] // always all twelve, in a fixed order
  this_week: WeekStats // since Monday 00:00 in the requested time zone
  last_week: WeekStats
}

export type ResumeVersionSource = 'upload' | 'edit' | 'restore'

/** POST /api/resume/versions: the edited resume text, saved as the resume in use. */
export interface ResumeVersionInput {
  text: string // 1-15,000 characters
  note?: string // up to 120 characters
}

export interface ResumeVersionInfo {
  id: number
  source: ResumeVersionSource // a profile upload, an edit in the studio, or a restore
  note: string // empty when none
  file_name: string // the uploaded file it came from, if any
  chars: number // length of its text
  created_at: string // ISO time, UTC
  pdf_version_id: number | null // whose PDF shows with it (GET .../{that id}/pdf); null when there's none
  editable?: boolean // made in the editor, with its Typst source kept
}

export interface ResumeVersion extends ResumeVersionInfo {
  text: string
  typst_source?: string | null // the editor's source, for a version made there
}

/** POST /api/resume/upload: the new version, and whether its text was cut short. */
export interface UploadedResumeVersion extends ResumeVersion {
  truncated: boolean
}

/** GET /api/resume/versions: newest first. */
/** GET/PUT /api/resume/source: the Resume Studio editor's Typst draft. */
export interface ResumeSource {
  source: string // "" before the editor is first used
  updated_at: string | null // ISO time, UTC
}

export interface ResumeVersions {
  current_id: number | null // the version that is the resume in use, if any
  versions: ResumeVersionInfo[]
}

/** POST /api/resume/chat: the student's message, 1-2,000 characters. */
export interface ResumeChatTurn {
  content: string
}

/** POST /api/resume/editor/edit: an instruction for the editor page's AI editor. */
export interface ResumeEditRequest {
  source: string // the Typst draft
  instruction: string
}

/** The draft with the instruction carried out, unsaved, for the student to accept or reject. */
export interface ResumeEditResult {
  source: string
  changes: { before: string; after: string }[]
  left_today: number // AI uses left today, shared with the Mentor's messages
}

export interface ResumeChatMessage {
  role: 'user' | 'assistant'
  content: string // the assistant's is Markdown
  created_at: string // ISO time, UTC
}

/** GET /api/resume/chat, and the answer to each message. */
export interface ResumeChat {
  messages: ResumeChatMessage[] // oldest first
  left_today: number // messages the account can still send today (UTC)
  daily_limit: number
}
