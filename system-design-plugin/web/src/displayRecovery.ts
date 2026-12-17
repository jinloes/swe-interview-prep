type Action = 'ok' | 'refresh' | 'busy' | 'replace';

declare global {
  interface Window {
    designCheckDisplay?: (width: number, height: number, woke?: boolean) => Action;
  }
}

/** Swing supplies physical pixels; Chromium reports CSS pixels even on Retina displays. */
export function monitorDisplay(canReplace: () => boolean) {
  let previous = '';
  let unlock: number | undefined;
  const check = (width: number, height: number, woke = false): Action => {
    const actualWidth = Math.round(window.innerWidth * window.devicePixelRatio);
    const actualHeight = Math.round(window.innerHeight * window.devicePixelRatio);
    // A stale native paint buffer after system wake can also have correct DOM metrics.
    if (!woke && Math.abs(width - actualWidth) <= 4 && Math.abs(height - actualHeight) <= 4) {
      previous = '';
      return 'ok';
    }
    const sample = `${width}:${height}:${actualWidth}:${actualHeight}`;
    if (sample !== previous) {
      previous = sample;
      return 'refresh';
    }
    if (document.body.inert || !canReplace()) return 'busy';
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
