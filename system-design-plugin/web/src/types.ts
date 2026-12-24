// The page contract shared with PageState.java and PageEvent.java. Keep both sides in step.

export type Theme = {
  dark: boolean;
  background: string;
  foreground: string;
  secondary: string;
  border: string;
  accent: string;
  fontFamily: string;
  fontSize: number;
};

export type RecencyLevel = 'high' | 'medium' | 'low';

export type TrackRecency = {
  updatedAt: string;
  note: string;
  levels: Record<string, RecencyLevel>;
};

export type TrackItem = {
  id: string;
  title: string;
  summary: string;
  problemIds: string[];
  recency: TrackRecency | null;
};

export type GuideItem = {
  id: string;
  title: string;
  summary: string;
  /** Escaped by MarkdownHtml on the Java side. */
  bodyHtml: string;
  relatedProblemIds: string[];
};

export type ProblemItem = {
  id: string;
  title: string;
  difficulty: string;
  summary: string;
  tracks: string[];
  reviewed: boolean;
  verdict: string;
  selected: boolean;
};

export type Attempt = {
  id: string;
  label: string;
  customLabel: string;
  latest?: { level: string; verdict: string; scores: Record<string, number>; createdAt: string } | null;
};

export type SelectedProblem = {
  id: string;
  title: string;
  difficulty: string;
  /** Opening prompt paragraph only, escaped by MarkdownHtml. */
  promptHtml: string;
  /** Escaped by MarkdownHtml on the Java side. */
  statementHtml: string;
  /** Revealed hints only, escaped by MarkdownHtml. */
  hintsHtml: string[];
  hintCount: number;
  attempts: Attempt[];
  selectedAttempt: string;
};

export type Dimension = { name: string; score: number; strengths: string[]; gaps: string[] };

export type DimensionSummary = {
  name: string;
  averageScore: number;
  reviewedCount: number;
  guideId: string;
  guideTitle: string;
};

export type Feedback = {
  parsed: boolean;
  verdict: string;
  summary: string;
  dimensions: Dimension[];
  followUpQuestions: string[];
  nextSteps?: string[];
  missedExpectations: string[];
  raw: string;
  model: string;
  createdAt: string;
  level: string;
  round: string;
  followUpAnswers: string;
  stale: boolean;
};

export type CoachTurn = {
  role: 'user' | 'assistant';
  text: string;
  html: string;
  mode?: 'coach' | 'clarify';
  archived?: boolean;
};

export type QuestionsState = {
  running: boolean;
  messages: CoachTurn[];
  /** The question being answered, or one that failed or was stopped. */
  pending: string;
  error: string;
};

export type CoachState = {
  /** A Coach or clarification request; side questions report their own state. */
  running: boolean;
  messages: CoachTurn[];
  error: string;
  questions?: QuestionsState;
};

export type PageState = {
  theme: Theme;
  levels: string[];
  targetLevel: string;
  tracks: TrackItem[];
  guides: GuideItem[];
  dimensionSummary: DimensionSummary[];
  problems: ProblemItem[];
  selected: SelectedProblem | null;
  running: boolean;
  reviews: Feedback[];
  feedback: Feedback | null;
  stale: boolean;
  error: string;
  coach?: CoachState;
};

export type PageEvent =
  | {
      type:
        | 'selectProblem'
        | 'newAttempt'
        | 'selectAttempt'
        | 'openAttempt'
        | 'deleteAttempt'
        | 'recoverDiagram'
        | 'revealHint'
        | 'newCoach'
        | 'clearCoach';
      id: string;
    }
  | { type: 'renameAttempt'; id: string; label: string }
  | { type: 'requestFeedback'; id: string; trackId?: string }
  | { type: 'submitFollowUp'; id: string; answers: string; trackId?: string }
  | { type: 'askCoach' | 'askFreshCoach' | 'askClarify' | 'askQuestion'; id: string; message: string }
  | { type: 'selectLevel'; level: string }
  | { type: 'cancelFeedback' | 'cancelCoach' | 'dismissQuestion' | 'openSettings' | 'manageStorage' };

export type EditorMessage =
  | { type: 'ready' }
  | { type: 'flushed'; seq: number }
  | { type: 'save'; seq: number; scene: string };