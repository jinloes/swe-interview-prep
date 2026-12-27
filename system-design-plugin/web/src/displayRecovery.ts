type Action = 'ok' | 'refresh' | 'busy' | 'replace';

declare global {
  interface Window {
    designCheckDisplay?: (width: number, height: number, woke?: boolean, staleFrame?: boolean) => Action;
  }
}

/**
 * Swing supplies physical pixels; Chromium reports CSS pixels even on Retina displays. `staleFrame` says the last
 * painted frame has the wrong size, which the page cannot see: its own metrics can already match the display.
 */
export function monitorDisplay(canReplace: () => boolean) {
  let previous = '';
  let unlock: number | undefined;
  const check = (width: number, height: number, woke = false, staleFrame = false): Action => {
    const actualWidth = Math.round(window.innerWidth * window.devicePixelRatio);
    const actualHeight = Math.round(window.innerHeight * window.devicePixelRatio);
    const broken = staleFrame || Math.abs(width - actualWidth) > 4 || Math.abs(height - actualHeight) > 4;
    // A stale native paint buffer after system wake can also have correct DOM metrics.
    if (!woke && !broken) {
      previous = '';
      return 'ok';
    }
    const sample = `${width}:${height}:${actualWidth}:${actualHeight}:${staleFrame}`;
    if (sample !== previous) {
      previous = sample;
      return 'refresh';
    }
    if (document.body.inert) return 'busy';
    // Clicks miss their targets on a broken page, so keep trying to repair it in place.
    if (!canReplace()) return broken ? 'refresh' : 'busy';
    // No more input between the clean-state acknowledgement and the EDT swap.
    document.body.inert = true;
    unlock = window.setTimeout(() => { document.body.inert = false; }, 5000);
    return 'replace';
  };
  window.designCheckDisplay = check;
  return () => {
    delete window.designCheckDisplay;
    window.clearTimeout(unlock);
    document.body.inert = false;
  };
}
