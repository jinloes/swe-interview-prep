import type { ProblemItem } from './types';

export const foundations: Record<string, readonly [string, string][]> = {
  'distributed-tracing': [
    ['opentelemetry-collection', 'Collect spans across service boundaries'],
    ['telemetry-sampling', 'Keep related spans together under a budget'],
  ],
  'log-aggregation-search': [
    ['opentelemetry-collection', 'Handle bursts and exporter retries'],
    ['audit-log-pipeline', 'Balance search, retention and tenant privacy'],
  ],
  'time-series-database': [
    ['metrics-monitoring', 'Identify dashboard access patterns'],
    ['distributed-cache', 'Spread hot series across partitions'],
  ],
  'stream-processing': [
    ['metrics-monitoring', 'Aggregate out-of-order measurements'],
    ['webhook-delivery', 'Handle duplicate external effects'],
  ],
  'anomaly-detection': [
    ['metrics-monitoring', 'Distinguish outages from missing samples'],
    ['slo-error-budgets', 'Decide when a change warrants a page'],
  ],
  'llm-regression-detection': [
    ['ai-evaluation-platform', 'Compare releases against a control'],
    ['feature-flag-service', 'Limit exposure to a bad release'],
  ],
  'agent-execution-replay': [
    ['audit-log-pipeline', 'Preserve execution evidence'],
    ['customer-support-agent', 'Identify actions that must not run twice'],
  ],
  'ai-safety-evaluation': [
    ['market-data-feed', 'Handle incomplete streams and slow consumers'],
    ['ai-evaluation-platform', 'Compare policy decisions with human labels'],
  ],
  'agent-observability': [
    ['opentelemetry-collection', 'Collect tool calls without slowing agents'],
    ['metrics-monitoring', 'Build operational dashboards'],
    ['telemetry-sampling', 'Control the cost of execution detail'],
    ['ai-evaluation-platform', 'Measure task quality by release'],
  ],
  'agent-improvement-loop': [
    ['ai-evaluation-platform', 'Compare candidate agents on repeatable tests'],
    ['telemetry-sampling', 'Study failures without a biased sample'],
    ['feature-flag-service', 'Release a change to a small share of traffic'],
  ],
  'news-feed': [
    ['notification-service', 'Fan out one update to many followers'],
    ['distributed-cache', 'Handle celebrity hot keys'],
  ],
  'chat-messaging': [
    ['team-presence', 'Track live connections and reconnects'],
    ['notification-service', 'Reach offline recipients'],
  ],
  'video-streaming': [
    ['cloud-file-storage', 'Upload large files in chunks'],
    ['distributed-cache', 'Keep popular segments close to viewers'],
  ],
  'key-value-store': [
    ['url-shortener', 'Design a read-heavy key lookup'],
    ['distributed-cache', 'Partition keys and rebalance nodes'],
  ],
  'ticket-booking': [
    ['meeting-room-scheduler', 'Prevent overlapping reservations'],
    ['rate-limiter', 'Control bursts when tickets go on sale'],
  ],
  'payment-processing': [
    ['webhook-delivery', 'Handle retries without duplicate effects'],
    ['audit-log-pipeline', 'Reconstruct transaction history'],
  ],
  'top-k-trending': [
    ['market-data-feed', 'Ingest a fast stream of updates'],
    ['metrics-monitoring', 'Aggregate events in time windows'],
  ],
  'ad-click-aggregation': [
    ['unique-id-generator', 'Identify distinct clicks across producers'],
    ['metrics-monitoring', 'Roll up high-volume counters'],
  ],
  'live-reactions-comments': [
    ['market-data-feed', 'Push updates to slow subscribers'],
    ['rate-limiter', 'Limit bursts from individual viewers'],
  ],
  'distributed-job-scheduler': [
    ['webhook-delivery', 'Schedule retries with backoff'],
    ['cicd-build-pipeline', 'Dispatch dependent jobs to workers'],
  ],
  'collaborative-document-editor': [
    ['team-presence', 'Track active collaborators'],
    ['cloud-file-storage', 'Version documents and recover older copies'],
  ],
  'multi-tenant-crm-search': [
    ['search-autocomplete', 'Serve low-latency indexed queries'],
    ['cross-product-tagging', 'Filter results by resource access'],
  ],
  'issue-tracker-board': [
    ['cross-product-tagging', 'Index and filter tasks by label'],
    ['notification-service', 'Notify watchers about changes'],
  ],
  'hierarchical-permissions': [
    ['social-graph-search', 'Traverse relationships without revisiting nodes'],
    ['distributed-cache', 'Invalidate cached access decisions'],
  ],
  'llm-inference-gateway': [
    ['market-data-feed', 'Stream tokens without blocking on slow clients'],
    ['rate-limiter', 'Enforce per-tenant request and token budgets'],
    ['distributed-cache', 'Scope response keys and choose eviction policies'],
    ['metrics-monitoring', 'Detect overloaded model deployments'],
  ],
  'ai-agent-orchestrator': [
    ['customer-support-agent', 'Choose tools and handle handoffs'],
    ['cicd-build-pipeline', 'Coordinate dependent steps and retries'],
  ],
  'enterprise-rag-search': [
    ['cross-product-tagging', 'Respect access boundaries across sources'],
    ['ai-evaluation-platform', 'Measure answer quality after retrieval changes'],
  ],
  'personal-assistant': [
    ['meeting-room-scheduler', 'Handle calendar conflicts'],
    ['customer-support-agent', 'Confirm consequential tool actions'],
  ],
  'incident-investigation-agent': [
    ['metrics-monitoring', 'Find anomalies in telemetry'],
    ['incident-alerting-escalation', 'Group alerts and escalate to humans'],
  ],
  'managed-disk-snapshots': [
    ['cloud-file-storage', 'Reuse unchanged chunks across versions'],
    ['fleet-configuration-rollout', 'Bound concurrent background operations'],
  ],
  'ordered-message-queue': [
    ['market-data-feed', 'Track sequence numbers and detect gaps'],
    ['webhook-delivery', 'Retry deliveries and tolerate duplicates'],
  ],
  'cloud-usage-metering': [
    ['audit-log-pipeline', 'Preserve a replayable usage history'],
    ['metrics-monitoring', 'Aggregate usage by tenant and time window'],
  ],
  'meeting-recap': [
    ['cloud-file-storage', 'Store and share recordings'],
    ['ai-evaluation-platform', 'Check summaries for missing or inaccurate details'],
  ],
};

export function practiceFirst(id: string, problems: ProblemItem[]) {
  return (foundations[id] ?? []).flatMap(([target, concept]) => {
    const problem = problems.find((item) => item.id === target);
    return problem && (problem.difficulty === 'Easy' || problem.difficulty === 'Medium')
      ? [{ problem, concept }] : [];
  });
}
