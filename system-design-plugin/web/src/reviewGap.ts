import type { Feedback } from './types';

export type ReviewGap = {
  dimension: string;
  severity: 'Blocker' | 'Important' | 'Below target';
  text: string;
};

export const GAP_PREFIX = /^(Blocker|Important|Optional):\s*/i;

export function priorityGap(review: Feedback | undefined): ReviewGap | undefined {
  if (!review?.parsed) return;
  let important: ReviewGap | undefined;
  let legacy: ReviewGap | undefined;
  for (const { name, score, gaps } of review.dimensions) {
    for (const gap of gaps) {
      const prefix = GAP_PREFIX.exec(gap.trim());
      const text = gap.trim().slice(prefix?.[0].length ?? 0).trim();
      if (!text) continue;
      const tag = prefix?.[1].toLowerCase();
      if (tag === 'blocker') return { dimension: name, severity: 'Blocker', text };
      if (tag === 'important') important ??= { dimension: name, severity: 'Important', text };
      if (!tag && score < 3) legacy ??= { dimension: name, severity: 'Below target', text };
    }
  }
  return important ?? legacy;
}

export function discussionQuestion(gap: ReviewGap): string {
  const quote = `${gap.dimension}: ${gap.text}`;
  // Leave space under the 4,000-character Coach limit for the question and edits.
  const excerpt = quote.length > 3500 ? `${quote.slice(0, 3500).replace(/[\uD800-\uDBFF]$/, '')}…` : quote;
  return `My review says: “${excerpt}”\n\nWhat should I change on the diagram? Walk me through one request before and after the change, and how to verify the fix.`;
}
