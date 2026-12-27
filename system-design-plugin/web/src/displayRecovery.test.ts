import { afterEach, expect, it, vi } from 'vitest';
import { monitorDisplay } from './displayRecovery';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('unlocks the page if the browser handoff stalls and rechecks unsaved changes', () => {
  vi.useFakeTimers();
  let clean = true;
  const stop = monitorDisplay(() => clean);
  const probe = () => window.designCheckDisplay!(725, 1202, true);
  expect(probe()).toBe('refresh');
  expect(probe()).toBe('replace');
  expect(probe()).toBe('busy');
  clean = false;
  vi.advanceTimersByTime(5000);
  expect(document.body.inert).toBe(false);
  expect(probe()).toBe('refresh');
  stop();
});

it('ignores Retina rounding and temporary resize lag, then recovers a stable mismatch', () => {
  vi.stubGlobal('innerWidth', 500);
  vi.stubGlobal('innerHeight', 400);
  vi.stubGlobal('devicePixelRatio', 2);
  const stop = monitorDisplay(() => true);
  const check = window.designCheckDisplay!;
  expect(check(1004, 800)).toBe('ok');
  expect(check(1005, 800)).toBe('refresh');
  expect(check(1020, 800)).toBe('refresh');
  expect(check(1000, 800)).toBe('ok');
  expect(check(1000, 950)).toBe('refresh');
  expect(check(1000, 950)).toBe('replace');
  expect(document.body.inert).toBe(true);
  stop();
  expect(document.body.inert).toBe(false);
  expect(window.designCheckDisplay).toBeUndefined();
});

it('handles native wake even with matching DOM metrics, but defers while busy', () => {
  let ready = false;
  const stop = monitorDisplay(() => ready);
  const probe = () => window.designCheckDisplay!(window.innerWidth, window.innerHeight, true);
  expect(probe()).toBe('refresh');
  expect(probe()).toBe('busy');
  ready = true;
  expect(probe()).toBe('replace');
  stop();
});

it('rebuilds a page whose painted frame is stale although its own metrics match', () => {
  vi.stubGlobal('innerWidth', 1274);
  vi.stubGlobal('innerHeight', 1202);
  vi.stubGlobal('devicePixelRatio', 1);
  const stop = monitorDisplay(() => true);
  const probe = (staleFrame: boolean) => window.designCheckDisplay!(1274, 1202, false, staleFrame);
  expect(probe(false)).toBe('ok');
  expect(probe(true)).toBe('refresh');
  expect(probe(false)).toBe('ok');
  expect(probe(true)).toBe('refresh');
  expect(probe(true)).toBe('replace');
  stop();
});

it('keeps refreshing a broken page while typed text blocks its rebuild', () => {
  vi.stubGlobal('innerWidth', 1274);
  vi.stubGlobal('innerHeight', 1202);
  vi.stubGlobal('devicePixelRatio', 2);
  let clean = false;
  const stop = monitorDisplay(() => clean);
  const probe = () => window.designCheckDisplay!(1274, 1202);
  expect([probe(), probe(), probe()]).toEqual(['refresh', 'refresh', 'refresh']);
  clean = true;
  expect(probe()).toBe('replace');
  stop();
});
