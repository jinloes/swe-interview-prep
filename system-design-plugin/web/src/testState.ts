import type { PageState } from './types';

/** A selected, reviewed problem beside an unreviewed Hard one. */
export function makeState(overrides: Partial<PageState> = {}): PageState {
  const latestReview = {
    parsed: true,
    verdict: 'Hire',
    summary: 'Clean architecture; dig deeper into hot-key sharding.',
    dimensions: [
      {
        name: 'Requirements and scope',
        score: 3,
        strengths: ['Scoped latency'],
        gaps: ['Clarify retention'],
      },
    ],
    followUpQuestions: ['How would you isolate a celebrity account?'],
    missedExpectations: ['Hot-key cache replication'],
    raw: '',
    model: 'gpt-test',
    createdAt: '2026-01-15T10:30:00Z',
    level: 'Senior',
    round: 'initial',
    followUpAnswers: '',
    stale: false,
  };
  return {
    theme: {
      dark: true,
      background: '#2b2d30',
      foreground: '#dfe1e5',
      secondary: '#868a91',
      border: '#393b40',
      accent: '#548af7',
      fontFamily: 'sans-serif',
      fontSize: 13,
    },
    levels: ['Mid-Level', 'Senior', 'Staff+', 'Senior Staff'],
    targetLevel: 'Senior',
    tracks: [
      {
        id: 'core-foundations',
        title: 'Core Infrastructure Foundations',
        summary: 'Storage, caching, and rate limiting.',
        problemIds: ['url-shortener'],
        recency: null,
      },
      {
        id: 'realtime-and-social',
        title: 'Real-Time & High-Fanout Systems',
        summary: 'Live fan-out and feeds.',
        problemIds: ['news-feed'],
        recency: null,
      },
    ],
    guides: [
      {
        id: 'delivery-framework',
        title: 'The 45-Minute Interview Roadmap',
        summary: 'Pace your system design interview.',
        bodyHtml: '<h4>1. Requirements</h4><p>Focus on top capabilities.</p>',
        relatedProblemIds: ['news-feed'],
      },
    ],
    dimensionSummary: [],
    problems: [
      {
        id: 'url-shortener',
        title: 'Link Shortening Service',
        difficulty: 'Easy',
        summary: 'Turn long links into short codes.',
        tracks: ['core-foundations'],
        reviewed: true,
        verdict: 'Hire',
        selected: true,
      },
      {
        id: 'news-feed',
        title: 'Social News Feed',
        difficulty: 'Hard',
        summary: 'Ranked home feed at scale.',
        tracks: ['realtime-and-social'],
        reviewed: false,
        verdict: '',
        selected: false,
      },
    ],
    selected: {
      id: 'url-shortener',
      title: 'Link Shortening Service',
      difficulty: 'Easy',
      promptHtml: '<p>Design a short-link service.</p>',
      statementHtml: '<p>Design a short-link service.</p><p>Scale: 50M links/month.</p>',
      hintsHtml: ['Size the key space first.'],
      hintCount: 3,
      attempts: [{ id: 'url-shortener-a1', label: 'Attempt 1 (Jan 15, 10:00)', customLabel: '' }],
      selectedAttempt: 'url-shortener-a1',
    },
    running: false,
    reviews: [latestReview],
    feedback: latestReview,
    stale: false,
    error: '',
    ...overrides,
  };
}
