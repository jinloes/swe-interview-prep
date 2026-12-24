import { render } from './bridge';
import type { PageState } from './types';

const sampleReply = `<h3>Fix 1: Keep turns fair all the way to the worker</h3>
<p><strong>The problem:</strong> Tenant A has 5M jobs at 00:00, and Tenant B has 10. One pass can put 200,000 of A’s jobs into Kafka, so B waits.</p>
<pre data-diagram="mermaid"><code>sequenceDiagram
participant S as Server: Scheduler
participant K as Storage: Kafka
S->>K: 100 jobs from A
S->>K: 10 jobs from B ✅</code></pre>
<p>The Scheduler takes turns before Kafka, so B goes in the first pass.</p>
<p><strong>Draw this:</strong></p>
<ul><li>Due Table sort key: <code>tenantId + runAt + jobId</code>. The scheduler takes a slice, then jumps to the next tenant.</li>
<li>A <code>Tenant Quotas</code> box: start rate and maximum running jobs. Permits expire if a scheduler crashes.</li></ul>
<h3>Everything else the interviewer flagged</h3>
<table><thead><tr><th>Point</th><th>What it means</th><th>Add this</th></tr></thead><tbody>
<tr><td>#4 retries</td><td>A failed job runs again.</td><td>A retry limit</td></tr>
<tr><td>#6 hung worker</td><td>Nobody notices a stuck job.</td><td>An index on <code>leaseEnd</code></td></tr></tbody></table>`;

/** Sample state for `npm run dev`, where no plugin calls designRender. */
export function renderSample(): void {
  const dimensions = [
    'Requirements and scope',
    'Capacity estimates',
    'API and data model',
    'High-level architecture',
    'Deep dives and scalability',
    'Reliability and tradeoffs',
    'Communication',
  ];
  const latestReview = {
    parsed: true,
    verdict: 'Lean hire',
    summary: 'A reasonable design with gaps in capacity planning.',
    dimensions: dimensions.map((name, index) => ({
      name,
      score: (index % 4) + 1,
      strengths: ['Clear components'],
      gaps: index % 2 === 0 ? ['No numbers given'] : [],
    })),
    followUpQuestions: ['How would you handle hot links?'],
    missedExpectations: ['Cache popular redirects'],
    raw: '',
    model: 'sample-model',
    createdAt: '2024-01-01T00:00:00Z',
    level: 'Senior',
    round: 'initial',
    followUpAnswers: '',
    stale: true,
  };
  const state: PageState = {
    theme: {
      dark: true,
      background: '#2b2d30',
      foreground: '#dfe1e5',
      secondary: '#868a91',
      border: '#393b40',
      accent: '#548af7',
      fontFamily: '"Inter", system-ui, sans-serif',
      fontSize: 13,
    },
    levels: ['Mid-Level', 'Senior', 'Staff+', 'Senior Staff'],
    targetLevel: 'Senior',
    tracks: [
      {
        id: 'core-foundations',
        title: 'Core Infrastructure Foundations',
        summary: 'Storage engines, caching, ID generation, and rate limiting.',
        problemIds: ['url-shortener', 'rate-limiter'],
        recency: null,
      },
    ],
    guides: [
      {
        id: 'delivery-framework',
        title: 'The 45-Minute Interview Roadmap',
        summary: 'Pace a system design interview cleanly from scoping to deep dives.',
        bodyHtml: '<h4>1. Requirements</h4><p>Pin down core features and constraints.</p>',
        relatedProblemIds: ['url-shortener', 'rate-limiter'],
      },
    ],
    dimensionSummary: dimensions.map((name, index) => ({
      name,
      averageScore: (index % 4) + 1,
      reviewedCount: 1,
      guideId: 'delivery-framework',
      guideTitle: 'The 45-Minute Interview Roadmap',
    })),
    problems: [
      {
        id: 'url-shortener',
        title: 'URL shortener',
        difficulty: 'Easy',
        summary: 'Short links at scale.',
        tracks: ['core-foundations'],
        reviewed: true,
        verdict: 'Lean hire',
        selected: true,
      },
      {
        id: 'rate-limiter',
        title: 'Rate limiter',
        difficulty: 'Medium',
        summary: 'Throttle API clients.',
        tracks: ['core-foundations'],
        reviewed: false,
        verdict: '',
        selected: false,
      },
    ],
    selected: {
      id: 'url-shortener',
      title: 'URL shortener',
      difficulty: 'Easy',
      promptHtml: '<p>Design a service that turns long URLs into short links.</p>',
      statementHtml: '<p>Design a service that turns long URLs into short links.</p>',
      hintsHtml: ['Estimate reads versus writes first.'],
      hintCount: 3,
      attempts: [{ id: 'a1', label: 'Attempt 1 (Jan 1, 00:00)', customLabel: '' }],
      selectedAttempt: 'a1',
    },
    running: false,
    reviews: [latestReview],
    feedback: latestReview,
    stale: true,
    error: '',
    coach: {
      running: false,
      error: '',
      messages: [
        { role: 'user', text: 'Critique my design', html: '' },
        { role: 'assistant', text: 'Sample critique', html: sampleReply },
      ],
      questions: {
        running: false,
        pending: '> Permits expire if a scheduler crashes.\n\nWhat does this mean, and why is it needed?',
        error: 'Copilot timed out.',
        messages: [
          {
            role: 'user',
            text: '> The scheduler takes a slice, then jumps to the next tenant.\n\nWhat does this mean, and why is it needed?',
            html: '',
          },
          {
            role: 'assistant',
            text: 'Take turns.',
            html: '<p>Give each tenant a small turn instead of finishing one tenant’s whole pile first.</p><ul><li><strong>A slice</strong> is a small turn, say 100 jobs.</li><li>Without it, B’s 10 jobs wait behind A’s 5 million.</li></ul><pre><code>A | 00:00 | job 1 … 5M   take 100\nB | 00:00 | job 1 … 10   take all 10</code></pre>',
          },
        ],
      },
    },
  };
  render(state);
}