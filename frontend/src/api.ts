import type {
  AuthCredentials,
  AuthUser,
  CareerProfileData,
  Comment,
  CommunityIdentity,
  UnreadCount,
  NotificationItem,
  ModerationAction,
  ReportedItem,
  ReportResult,
  ReportWrite,
  Post,
  PostPage,
  PostSection,
  PostWrite,
  VoteResult,
  SavedJob,
  CreateInterviewSessionRequest,
  CreatedInterviewSession,
  BenchmarkResult,
  DetailedFeedbackRequest,
  DetailedInterviewFeedback,
  FitAnalysisRequest,
  FitAnalysisResult,
  InterviewAnswer,
  InterviewFeedback,
  InterviewTurnAnswerRequest,
  InterviewTurnEvaluated,
  InterviewMode,
  InterviewQuestion,
  InterviewHistoryItem,
  CheckInRequest,
  Application,
  ResumeVersion,
  ResumeSource,
  ResumeVersions,
  ResumeChat,
  ResumeChatTurn,
  ResumeEditRequest,
  ResumeEditResult,
  UploadedResumeVersion,
  ApplicationInput,
  ApplicationUpdate,
  CheckInResult,
  JourneyMonth,
  JourneySummary,
  InterviewStats,
  InterviewSummary,
  Job,
  JobFeed,
  JobSearchRequest,
  JobSummary,
  ResumeUploadResult,
  ModelReply,
  Scenario,
  ScenarioAnswer,
  ScenarioJudgement,
  CodingFeedback,
  CodingLanguage,
  CodingMessage,
  CodingProblemInfo,
  CodingSession,
} from './types'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })
  if (!res.ok) {
    throw await apiError(res)
  }
  if (res.status === 204) return undefined as T // no body
  return res.json() as Promise<T>
}

/** A failed API call. `code` is the backend's error code when it sent one
 * (e.g. Aivana's "rate_limit_exceeded"); the message is what the user sees. */
export class ApiError extends Error {
  code: string | null
  retryAfterS: number | null // seconds to wait before retrying, when the backend says
  status: number | null // the HTTP status, when the backend answered

  constructor(message: string, code: string | null, retryAfterS: number | null = null, status: number | null = null) {
    super(message)
    this.code = code
    this.retryAfterS = retryAfterS
    this.status = status
  }
}

// Backend errors look like {"detail": ...}. Aivana failures put {message, code, request_id}
// there; anything else (e.g. a 422's list of field errors) falls back to the status line.
async function apiError(res: Response): Promise<ApiError> {
  try {
    const detail = (await res.json())?.detail
    if (typeof detail?.message === 'string') {
      const message = detail.request_id ? `${detail.message} (request ${detail.request_id})` : detail.message
      const retryAfterS = typeof detail.retry_after_s === 'number' ? detail.retry_after_s : null
      return new ApiError(message, typeof detail.code === 'string' ? detail.code : null, retryAfterS, res.status)
    }
  } catch {
    // body wasn't JSON
  }
  return new ApiError(`${res.status} ${res.statusText}`, null, null, res.status)
}

const post = <T>(path: string, body: unknown) =>
  request<T>(path, { method: 'POST', body: JSON.stringify(body) })


// Accounts. The session lives in an HttpOnly cookie the browser sends on its own.
export const register = (creds: AuthCredentials) => post<AuthUser>('/api/auth/register', creds)
export const login = (creds: AuthCredentials) => post<AuthUser>('/api/auth/login', creds)
export const logout = () => request<void>('/api/auth/logout', { method: 'POST' })
export const currentUser = () => request<AuthUser>('/api/auth/me')

// The signed-in account's profile and saved jobs.
export const getProfile = () => request<CareerProfileData | null>('/api/profile')
export const saveProfile = (profile: CareerProfileData) =>
  request<CareerProfileData>('/api/profile', { method: 'PUT', body: JSON.stringify(profile) })
export const listSavedJobs = () => request<SavedJob[]>('/api/saved-jobs')
export const saveJob = (job: Job) => post<SavedJob>('/api/saved-jobs', job)
export const unsaveJob = (jobId: string) =>
  request<void>(`/api/saved-jobs?job_id=${encodeURIComponent(jobId)}`, { method: 'DELETE' })

// The community. Reading is open; writing needs an account.
export interface PostFilters {
  section: PostSection | null // null: every section together
  q: string
  sort: 'latest' | 'hot' // latest activity, or the hottest of the last two weeks
  // unread: your posts with unread replies; mine: posts you wrote or replied to (signed in,
  // still narrowed by `section`). Left out means everyone's posts.
  view?: 'unread' | 'mine' | 'featured' // featured: moderators' picks, open to everyone
}
export function listPosts(filters: PostFilters, offset = 0, limit = 20) {
  const params = new URLSearchParams({ sort: filters.sort, offset: String(offset), limit: String(limit) })
  if (filters.section) params.set('section', filters.section)
  if (filters.q.trim()) params.set('q', filters.q.trim())
  if (filters.view) params.set('view', filters.view)
  return request<PostPage>(`/api/community/posts?${params}`)
}
export const unreadCounts = () => request<UnreadCount>('/api/community/unread')
export const listNotifications = () => request<NotificationItem[]>('/api/community/notifications')
export const readAllNotifications = () => request<void>('/api/community/notifications/read', { method: 'POST' })
export const myCommunityIdentity = () => request<CommunityIdentity>('/api/community/me')
export const getPost = (id: number) => request<Post>(`/api/community/posts/${id}`)
export const createPost = (write: PostWrite) => post<Post>('/api/community/posts', write)
export const updatePost = (id: number, body: string) =>
  request<Post>(`/api/community/posts/${id}`, { method: 'PUT', body: JSON.stringify({ body }) })
export const deletePost = (id: number) => request<void>(`/api/community/posts/${id}`, { method: 'DELETE' })
export const votePost = (id: number) => post<VoteResult>(`/api/community/posts/${id}/vote`, {})
export const unvotePost = (id: number) => request<VoteResult>(`/api/community/posts/${id}/vote`, { method: 'DELETE' })
export const listComments = (postId: number) => request<Comment[]>(`/api/community/posts/${postId}/comments`)
export const addComment = (postId: number, body: string, replyTo: number | null = null, anonymous = false) =>
  post<Comment>(`/api/community/posts/${postId}/comments`, {
    body,
    ...(replyTo !== null && { reply_to: replyTo }),
    ...(anonymous && { anonymous: true }),
  })
export const deleteComment = (id: number) => request<void>(`/api/community/comments/${id}`, { method: 'DELETE' })
export const reportContent = (report: ReportWrite) => post<ReportResult>('/api/community/reports', report)
export const openReports = () => request<ReportedItem[]>('/api/community/reports')
export const moderate = (action: ModerationAction) => post<void>('/api/community/moderate', action)

export const searchJobs = (req: JobSearchRequest) => post<Job[]>('/api/jobs/search', req)

export const jobFeed = () => request<JobFeed>('/api/jobs/feed')

export const summarizeJob = (job: Job) => post<JobSummary>('/api/jobs/summary', { job })

export const fitAnalysis = (req: FitAnalysisRequest) =>
  post<FitAnalysisResult>('/api/jobs/fit-analysis', req)

/** Sends a resume file and gets its text back. Not through `request`: a file upload must
 * not set a JSON Content-Type, so the browser can set multipart with its boundary. */
export async function uploadResume(file: File): Promise<ResumeUploadResult> {
  const body = new FormData()
  body.append('file', file)
  const res = await fetch('/api/profile/resume', { method: 'POST', body })
  if (!res.ok) throw await apiError(res)
  return res.json() as Promise<ResumeUploadResult>
}

/** Sets the account's profile photo (already cropped); returns the account with its new avatar_url. */
export async function uploadAvatar(photo: Blob): Promise<AuthUser> {
  const body = new FormData()
  body.append('file', photo, 'avatar.jpg')
  const res = await fetch('/api/profile/avatar', { method: 'POST', body })
  if (!res.ok) throw await apiError(res)
  return res.json() as Promise<AuthUser>
}

export const removeAvatar = () => request<AuthUser>('/api/profile/avatar', { method: 'DELETE' })

export const askBenchmark = (prompt: string) => post<BenchmarkResult>('/api/benchmark/chat', { prompt })

export const getScenarios = () => request<Scenario[]>('/api/scenarios')
export const answerScenario = (id: string) => post<ModelReply>(`/api/scenarios/${encodeURIComponent(id)}/answer`, {})
export const judgeScenarios = (answers: ScenarioAnswer[]) =>
  post<ScenarioJudgement>('/api/scenarios/judge', { answers })

export const getQuestions = (mode?: InterviewMode) =>
  request<InterviewQuestion[]>(
    `/api/interview/questions${mode ? `?mode=${encodeURIComponent(mode)}` : ''}`,
  )

export const createInterviewSession = (req: CreateInterviewSessionRequest) =>
  post<CreatedInterviewSession>('/api/interview/sessions', req)

export const submitInterviewAnswer = (sessionId: string, req: InterviewTurnAnswerRequest) =>
  post<InterviewTurnEvaluated>(`/api/interview/sessions/${encodeURIComponent(sessionId)}/answers`, req)

export const getFeedback = (answer: InterviewAnswer) =>
  post<InterviewFeedback>('/api/interview/feedback', answer)

export const getDetailedFeedback = (answer: DetailedFeedbackRequest) =>
  post<DetailedInterviewFeedback>('/api/interview/detailed-feedback', answer)

/** Every practice interview started since `since` (default: all of them), oldest first. */
export const getInterviewHistory = (since = new Date(0)) =>
  request<InterviewHistoryItem[]>(`/api/interview/history?since=${encodeURIComponent(since.toISOString())}`)

// The Resume Studio: the resume in use (the profile's) and every earlier version of it.
export const listResumeVersions = () => request<ResumeVersions>('/api/resume/versions')
export const getResumeVersion = (id: number) => request<ResumeVersion>(`/api/resume/versions/${id}`)
export const restoreResumeVersion = (id: number) => post<ResumeVersion>(`/api/resume/versions/${id}/restore`, {})
export const deleteResumeVersion = (id: number) => request<void>(`/api/resume/versions/${id}`, { method: 'DELETE' })
// The Resume Studio's AI Mentor tab: a conversation with Aivana about the resume in use.
export const getResumeChat = () => request<ResumeChat>('/api/resume/chat')
export const sendResumeChat = (content: string) => post<ResumeChat>('/api/resume/chat', { content } satisfies ResumeChatTurn)
export const editResumeDraft = (req: ResumeEditRequest) => post<ResumeEditResult>('/api/resume/editor/edit', req)
export const clearResumeChat = () => request<ResumeChat>('/api/resume/chat', { method: 'DELETE' })

/** Where a version's PDF is served, for the browser's own viewer. */
export const resumePdfUrl = (pdfVersionId: number) => `/api/resume/versions/${pdfVersionId}/pdf`

/** Uploads a resume file as the new resume in use (a new version, keeping a PDF itself).
 * Not through `request`, for the same reason as uploadResume. */
export const getResumeSource = () => request<ResumeSource>('/api/resume/source')
export const saveResumeSource = (source: string) =>
  request<ResumeSource>('/api/resume/source', { method: 'PUT', body: JSON.stringify({ source }) })

/** `typstSource`: the editor's, so the version can be opened in the editor again later. */
export async function uploadResumeVersion(file: File, note = '', typstSource?: string): Promise<UploadedResumeVersion> {
  const body = new FormData()
  body.append('file', file)
  body.append('note', note)
  if (typstSource !== undefined) body.append('typst_source', typstSource)
  const res = await fetch('/api/resume/upload', { method: 'POST', body })
  if (!res.ok) throw await apiError(res)
  return res.json() as Promise<UploadedResumeVersion>
}

// The Applications page: job applications tracked by hand.
export const listApplications = () => request<Application[]>('/api/applications')
export const addApplication = (input: ApplicationInput) => post<Application>('/api/applications', input)
export const updateApplication = (id: number, changes: ApplicationUpdate) =>
  request<Application>(`/api/applications/${id}`, { method: 'PATCH', body: JSON.stringify(changes) })
/** Saves the order the list was dragged into: every application's id, once each. */
export const reorderApplications = (ids: number[]) =>
  request<Application[]>('/api/applications/order', { method: 'PUT', body: JSON.stringify({ ids }) })
export const deleteApplication = (id: number) => request<void>(`/api/applications/${id}`, { method: 'DELETE' })

// The profile's Daily Check-in card. `day` is the browser's own date (YYYY-MM-DD).
export const checkIn = (day: string) => post<CheckInResult>('/api/journey/checkins', { day } satisfies CheckInRequest)

/** The profile's badges and this week against last, weeks starting Monday in the browser's time zone. */
export const getJourneySummary = (tz = Intl.DateTimeFormat().resolvedOptions().timeZone) =>
  request<JourneySummary>(`/api/journey/summary?tz=${encodeURIComponent(tz)}`)

/** One month (YYYY-MM) of check-ins and practice, days counted in the browser's time zone. */
export const getJourneyMonth = (month: string, tz = Intl.DateTimeFormat().resolvedOptions().timeZone) =>
  request<JourneyMonth>(`/api/journey/days?month=${encodeURIComponent(month)}&tz=${encodeURIComponent(tz)}`)

export const getInterviewStats = (mode: InterviewMode, since: Date) =>
  request<InterviewStats>(
    `/api/interview/stats?mode=${encodeURIComponent(mode)}&since=${encodeURIComponent(since.toISOString())}`,
  )

export const getInterviewSummary = (sessionId: string) =>
  post<InterviewSummary>(`/api/interview/sessions/${encodeURIComponent(sessionId)}/summary`, undefined)

// --- Coding interview ---

export const getCodingProblems = () => request<CodingProblemInfo[]>('/api/coding/problems')

/** Starts an interview on a problem (or a random one when `problemId` is null). */
export const startCodingInterview = (problemId: string | null, language: CodingLanguage) =>
  post<CodingSession>('/api/coding/sessions', { problem_id: problemId, language })

export const getCodingSession = (sessionId: string) =>
  request<CodingSession>(`/api/coding/sessions/${encodeURIComponent(sessionId)}`)

export const sendCodingMessage = (sessionId: string, content: string, code: string, language: CodingLanguage) =>
  post<CodingMessage>(`/api/coding/sessions/${encodeURIComponent(sessionId)}/messages`, { content, code, language })

/** Ends the interview and returns its score (the stored one if it already ended). */
export const finishCodingInterview = (sessionId: string, code: string, language: CodingLanguage) =>
  post<CodingFeedback>(`/api/coding/sessions/${encodeURIComponent(sessionId)}/finish`, { code, language })
