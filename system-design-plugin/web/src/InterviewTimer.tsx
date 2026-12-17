import { useEffect, useRef, useState } from 'react';
import { Button, Group, Text, VisuallyHidden } from '@mantine/core';

const TOTAL_SECONDS = 45 * 60;

type Phase = { untilMinute: number; label: string; color: string };

const PHASES: readonly Phase[] = [
  { untilMinute: 5, label: '1. Requirements (~5m)', color: 'blue' },
  { untilMinute: 7, label: '2. Core entities (~2m)', color: 'cyan' },
  { untilMinute: 12, label: '3. API & interface (~5m)', color: 'indigo' },
  { untilMinute: 25, label: '4. High-level design (~13m)', color: 'teal' },
  { untilMinute: 45, label: '5. Deep dives & tradeoffs (~20m)', color: 'orange' },
];

export function phaseForElapsedSeconds(elapsedSeconds: number): { label: string; color: string } {
  const minute = elapsedSeconds / 60;
  for (const phase of PHASES) {
    if (minute < phase.untilMinute) {
      return phase;
    }
  }
  return { label: 'Time up — wrap up summary', color: 'red' };
}

export function formatClock(remainingSeconds: number): string {
  const clamped = Math.max(0, remainingSeconds);
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function InterviewTimer() {
  const [accumulatedMs, setAccumulatedMs] = useState(0);
  const [startedAtMs, setStartedAtMs] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [announcement, setAnnouncement] = useState('');
  const lastPhaseRef = useRef<string | null>(null);
  const active = startedAtMs !== null;

  useEffect(() => {
    if (!active) {
      return undefined;
    }
    const syncNow = () => setNowMs(Date.now());
    const handle = window.setInterval(syncNow, 500);
    document.addEventListener('visibilitychange', syncNow);
    window.addEventListener('focus', syncNow);
    return () => {
      window.clearInterval(handle);
      document.removeEventListener('visibilitychange', syncNow);
      window.removeEventListener('focus', syncNow);
    };
  }, [active]);

  const totalElapsedMs = accumulatedMs + (startedAtMs !== null ? Math.max(0, nowMs - startedAtMs) : 0);
  const elapsed = Math.floor(totalElapsedMs / 1000);
  const remaining = TOTAL_SECONDS - elapsed;
  const phase = phaseForElapsedSeconds(elapsed);
  const timeUp = remaining <= 0;

  useEffect(() => {
    if (!active && elapsed === 0) {
      lastPhaseRef.current = null;
      return;
    }
    const nextKey = timeUp ? 'time-up' : phase.label;
    if (lastPhaseRef.current === nextKey) {
      return;
    }
    if (lastPhaseRef.current !== null || timeUp) {
      setAnnouncement(timeUp ? "Time's up — wrap up summary" : phase.label);
    }
    lastPhaseRef.current = nextKey;
  }, [active, elapsed, phase.label, timeUp]);

  const toggleTimer = () => {
    const now = Date.now();
    if (startedAtMs !== null) {
      setAccumulatedMs((prev) => prev + Math.max(0, now - startedAtMs));
      setStartedAtMs(null);
      setNowMs(now);
    } else {
      setStartedAtMs(now);
      setNowMs(now);
    }
  };

  const resetTimer = () => {
    setAccumulatedMs(0);
    setStartedAtMs(null);
    setAnnouncement('');
    lastPhaseRef.current = null;
  };

  return (
    <div className="interview-clock" data-overtime={timeUp}>
      <VisuallyHidden component="div" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </VisuallyHidden>
      <Group gap="sm" wrap="nowrap" className="pace-label">
        <Text fw={700} ff="monospace" aria-label="Remaining interview time">
          {remaining >= 0 ? formatClock(remaining) : `+${formatClock(-remaining)}`}
        </Text>
        <Text size="sm">{active || elapsed > 0 ? phase.label : '45-min paced mock timer'}</Text>
      </Group>
      <div className="pace-ruler" aria-hidden="true">
        {PHASES.map(({ untilMinute }, index) => (
          <span
            key={untilMinute}
            style={{ flexGrow: untilMinute - (PHASES[index - 1]?.untilMinute ?? 0) }}
            data-current={phase === PHASES[index] && (active || elapsed > 0)}
          />
        ))}
        <i style={{ insetInlineStart: `${Math.min(1, elapsed / TOTAL_SECONDS) * 100}%` }} />
      </div>
      <Group gap={4}>
        <Button size="compact-xs" variant="light" onClick={toggleTimer}>
          {active ? 'Pause timer' : elapsed > 0 ? 'Resume timer' : 'Start 45m timer'}
        </Button>
        {(elapsed > 0 || accumulatedMs > 0) && (
          <Button size="compact-xs" variant="subtle" onClick={resetTimer}>
            Reset timer
          </Button>
        )}
      </Group>
    </div>
  );
}
