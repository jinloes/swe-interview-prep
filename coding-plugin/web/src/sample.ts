// Development-only data for `npm run dev`; the plugin build never includes it.
import { render } from './bridge';
import type { PageState } from './types';

const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;

const problem: PageState = {
  theme: {
    dark,
    background: dark ? '#2b2d30' : '#f7f8fa',
    foreground: dark ? '#dfe1e5' : '#000000',
    secondary: dark ? '#8c8f94' : '#6c707e',
    border: dark ? '#393b40' : '#ebecf0',
    accent: dark ? '#548af7' : '#2e55a3',
    fontFamily: 'Inter, Segoe UI, sans-serif',
    codeFontFamily: 'JetBrains Mono, Consolas, monospace',
    fontSize: 13,
  },
  page: {
    kind: 'problem',
    problem: {
      id: 'pair-sum',
      title: 'Pair Sum',
      topics: ['Arrays', 'Hash Maps'],
      difficulty: 'Easy',
      passed: true,
      statement: 'Return the indexes of two values in `nums` that add up to `target`.',
      examples: [
        {
          input: 'nums = [2, 7, 11, 15], target = 9',
          output: '[0, 1]',
          explanation: 'Values at indices `0` and `1` are `2` and `7`, and `2 + 7 = 9`.',
        },
      ],
      inputSyntax: '<nums> | <target>',
      sampleInput: '[2, 7, 11, 15] 9',
      intendedTime: 'O(n)',
      intendedSpace: 'O(n)',
      hasAttempt: true,
      canRunExamples: true,
      guides: [{ id: 'hash-maps', title: 'Hash Maps and Sets' }],
      tracks: [{ id: 'blind-75', title: 'Blind 75' }],
    },
  },
};

const guide: PageState = {
  theme: problem.theme,
  page: {
    kind: 'guide',
    guide: {
      id: 'hash-maps',
      title: 'Hash Maps and Sets',
      kind: 'guide',
      summary: 'Trade memory for constant-time lookups.',
      lesson: 'How it works\n\n- Store what you have seen.',
      levels: [
        { level: 'Easy', exercises: [{ id: 'pair-sum', title: 'Pair Sum', topics: ['Arrays', 'Hash Maps'], passed: true, selected: true }] },
        { level: 'Medium', exercises: [] },
        { level: 'Hard', exercises: [] },
      ],
    },
  },
};

const chooser: PageState = {
  theme: problem.theme,
  page: {
    kind: 'chooser',
    selected: {
      title: 'Pair Sum',
      guides: [{ id: 'hash-maps', title: 'Hash Maps and Sets' }],
      tracks: [{ id: 'blind-75', title: 'Blind 75' }],
    },
  },
};

const coach: PageState = {
  theme: problem.theme,
  page: {
    kind: 'coach',
    coach: {
      exerciseId: 'pair-sum',
      exerciseTitle: 'Pair Sum',
      attemptId: 'sample-attempt',
      unlocked: true,
      hasChecked: false,
      lockReason: '',
      running: false,
      checkSummary: 'Not checked yet',
      stale: false,
      error: '',
      modelLabel: 'CLI default',
      turns: [
        { role: 'user', markdown: 'Guide me', createdAt: '2026-01-01T00:00:00Z' },
        {
          role: 'assistant',
          markdown: [
            '**Where you are stuck:** for each value you need to know whether its complement was already seen.',
            '',
            '1. Before storing `values[index]`, look up `seenIndexByValue.get(target - values[index])`.',
            '   - If it is there, you have both indices.',
            '',
            '| Approach | Time | Space |',
            '| --- | --- | --- |',
            '| Every pair | O(n^2) | O(1) |',
            '| Hash map | O(n) | O(n) |',
          ].join('\n'),
          createdAt: '2026-01-01T00:00:05Z',
        },
      ],
    },
  },
};

const fence = (diagram: object) => ['```diagram', JSON.stringify(diagram), '```', ''].join('\n');

const diagrams: PageState = {
  theme: problem.theme,
  page: {
    kind: 'coach',
    coach: {
      exerciseId: 'sample-diagrams',
      exerciseTitle: 'Sample Diagrams',
      attemptId: 'sample-diagrams',
      unlocked: true,
      hasChecked: false,
      lockReason: '',
      running: false,
      checkSummary: 'Not checked yet',
      stale: false,
      error: '',
      modelLabel: 'CLI default',
      turns: [
        {
          role: 'assistant',
          markdown: [
            'The root splits `inorder` into two subtrees:',
            '',
            fence({
              type: 'array',
              title: 'inorder split around rootIdx',
              values: [9, 3, 15, 20, 7],
              current: [1],
              pointers: [
                { index: 0, label: 'inStart' },
                { index: 1, label: 'rootIdx' },
                { index: 4, label: 'inEnd' },
              ],
              ranges: [
                { from: 0, to: 0, label: 'left subtree' },
                { from: 2, to: 4, label: 'right subtree' },
              ],
            }),
            fence({
              type: 'tree',
              title: 'The tree so far',
              root: {
                value: 3,
                note: 'rootIdx = 1',
                mark: 'current',
                left: { value: 9, mark: 'done', right: { value: 4 } },
                right: { value: 20, left: { value: 15 }, right: { value: 7 } },
              },
            }),
            fence({
              type: 'tree',
              title: 'Recursive calls',
              root: {
                value: 'fib(4)',
                children: [
                  { value: 'fib(3)', children: [{ value: 'fib(2)' }, { value: 'fib(1)' }] },
                  { value: 'fib(2)', note: 'cached', mark: 'done' },
                ],
              },
            }),
            fence({
              type: 'list',
              title: 'Reversing a list',
              values: [1, 2, 3],
              current: [1],
              pointers: [
                { index: 0, label: 'prev' },
                { index: 1, label: 'curr' },
                { index: 3, label: 'end' },
              ],
            }),
            fence({
              type: 'graph',
              title: 'Shortest path',
              directed: true,
              nodes: ['A', 'B', 'C', 'D', 'E'],
              current: ['B'],
              done: ['A'],
              edges: [
                { from: 'A', to: 'B', label: 1 },
                { from: 'A', to: 'C', label: 4 },
                { from: 'B', to: 'D', label: 2 },
                { from: 'D', to: 'B', label: 3 },
                { from: 'C', to: 'E', label: 12 },
                { from: 'E', to: 'E', label: 5 },
              ],
            }),
            fence({
              type: 'graph',
              title: 'Prerequisites',
              directed: true,
              nodes: ['intro', 'data', 'math', 'ml'],
              current: ['intro'],
              edges: [
                { from: 'intro', to: 'data' },
                { from: 'intro', to: 'math' },
                { from: 'data', to: 'ml' },
                { from: 'math', to: 'ml' },
              ],
            }),
          ].join('\n'),
          createdAt: '2026-01-01T00:00:05Z',
        },
      ],
    },
  },
};

let listening = false;

export function renderSample(): void {
  if (!listening) {
    window.addEventListener('hashchange', renderSample);
    listening = true;
  }
  switch (window.location.hash) {
    case '#guide':
      render(guide);
      break;
    case '#coach':
      render(coach);
      break;
    case '#diagrams':
      render(diagrams);
      break;
    case '#chooser':
      render(chooser);
      break;
    default:
      render(problem);
      break;
  }
}
