// Existing reviews and bridge events use Staff+ for the Staff target.
export function levelLabel(id: string): string {
  return id === 'Staff+' ? 'Staff' : id;
}

const SCOPE_CHECK = 'Scoped top 3–4 functional & non-functional targets';
const SHARED_SELF_CHECK_ITEMS = [
  SCOPE_CHECK,
  'Defined core entities and primary/partition keys',
  'Wrote concrete API endpoints, auth & pagination',
] as const;

const MID_LEVEL_SELF_CHECK_ITEMS = [
  ...SHARED_SELF_CHECK_ITEMS,
  'Diagram shows end-to-end request & data flow',
  'Addressed primary bottleneck & basic failure handling',
] as const;

const SENIOR_SELF_CHECK_ITEMS = [
  ...SHARED_SELF_CHECK_ITEMS,
  'Diagram shows end-to-end flow, partitioning & async boundaries',
  'Tied capacity estimates to scaling, consistency & failure tradeoffs',
] as const;

const STAFF_SELF_CHECK_ITEMS = [
  SCOPE_CHECK,
  'Resolved a key ambiguity and stated the guarantee users need',
  'Traced a request through the API, data model and ownership boundaries',
  'Used scale or latency to defend the simplest viable design against an alternative',
  'Explained how a failure affects other components and how to limit impact and recover',
] as const;

const SENIOR_STAFF_SELF_CHECK_ITEMS = [
  'Resolved competing needs and defined what all consumers can rely on',
  'Traced a request across owners and showed who enforces the shared contract',
  'Used load or cost to decide what to share and what to keep local',
  'Showed how to contain a failure and who verifies recovery',
  'Explained how teams can adopt the change independently and when to reconsider it',
] as const;

export function selfCheckItemsForLevel(id: string): readonly string[] {
  switch (id) {
    case 'Mid-Level': return MID_LEVEL_SELF_CHECK_ITEMS;
    case 'Staff+': return STAFF_SELF_CHECK_ITEMS;
    case 'Senior Staff': return SENIOR_STAFF_SELF_CHECK_ITEMS;
    default: return SENIOR_SELF_CHECK_ITEMS;
  }
}
