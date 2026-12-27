package com.jinloes.system_design_plugin.web;

/**
 * Decides when an embedded page may be checked for a stale display and rebuilt. Rebuilding pauses the checks so a
 * page that a rebuild cannot fix is not rebuilt in a loop. Not thread-safe; use it from one thread.
 */
public final class RecoverySchedule {
    static final long REBUILD_PAUSE_MILLIS = 60_000;
    static final long DISPLAY_SETTLE_MILLIS = 2_000;

    private boolean woke;
    private long resumeAt;

    public void awoke() {
        woke = true;
        resumeAt = 0;
    }

    /**
     * Ends any pause once the display settles. A rebuild made before the change, such as one right after wake while
     * the window is still on another screen, says nothing about the new display.
     */
    public void displayChanged(long now) {
        resumeAt = now + DISPLAY_SETTLE_MILLIS;
    }

    public void rebuilt(long now) {
        woke = false;
        resumeAt = now + REBUILD_PAUSE_MILLIS;
    }

    public boolean due(long now) {
        return now >= resumeAt;
    }

    /** True from a system wake until the page is rebuilt. */
    public boolean woke() {
        return woke;
    }
}
