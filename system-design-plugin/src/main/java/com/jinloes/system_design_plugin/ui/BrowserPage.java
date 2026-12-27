package com.jinloes.system_design_plugin.ui;

import com.intellij.openapi.Disposable;
import com.intellij.openapi.diagnostic.Logger;
import com.intellij.openapi.util.Disposer;
import com.jinloes.system_design_plugin.web.RecoverySchedule;

import javax.swing.JComponent;
import javax.swing.JPanel;
import javax.swing.SwingUtilities;
import javax.swing.Timer;
import java.awt.BorderLayout;
import java.awt.Desktop;
import java.awt.desktop.SystemSleepEvent;
import java.awt.desktop.SystemSleepListener;
import java.util.function.Consumer;

/** Keeps the IDE's component stable while replacing a stale JCEF backing surface. */
final class BrowserPage implements Disposable, SystemSleepListener {
    private static final Logger LOG = Logger.getInstance(BrowserPage.class);
    private final JPanel host = new JPanel(new BorderLayout());
    private final String url;
    private final Consumer<String> messages;
    private final Runnable onReady;
    private final Timer monitor;
    private final Desktop desktop;
    private volatile BrowserSurface surface;
    private final RecoverySchedule schedule = new RecoverySchedule();

    BrowserPage(Disposable parent, String url, Consumer<String> messages, Runnable onReady) {
        Disposer.register(parent, this);
        this.url = url;
        this.messages = messages;
        this.onReady = onReady;
        surface = new BrowserSurface(this, url, messages, onReady, this::replace);
        host.add(surface.component());
        host.addPropertyChangeListener("graphicsConfiguration", event -> {
            if (event.getNewValue() != null) {
                schedule.displayChanged(System.currentTimeMillis());
            }
        });
        desktop = Desktop.isDesktopSupported() ? Desktop.getDesktop() : null;
        if (desktop != null && desktop.isSupported(Desktop.Action.APP_EVENT_SYSTEM_SLEEP)) {
            desktop.addAppEventListener(this);
        }
        monitor = new Timer(2000, event -> {
            if (host.isShowing() && schedule.due(System.currentTimeMillis())) {
                surface.checkDisplay(schedule.woke());
            }
        });
        monitor.start();
    }

    @Override
    public void systemAboutToSleep(SystemSleepEvent event) {
    }

    @Override
    public void systemAwoke(SystemSleepEvent event) {
        SwingUtilities.invokeLater(schedule::awoke);
    }

    private void replace(BrowserSurface old) {
        if (surface != old || Disposer.isDisposed(this)) {
            return;
        }
        schedule.rebuilt(System.currentTimeMillis());
        BrowserSurface next;
        try {
            next = new BrowserSurface(this, url, messages, onReady, this::replace);
        } catch (IllegalStateException failure) {
            old.execute("document.body.inert = false;");
            LOG.warn("Could not replace the System Design browser", failure);
            return;
        }
        surface = next;
        host.remove(old.component());
        Disposer.dispose(old);
        host.add(next.component());
        host.revalidate();
        host.repaint();
    }

    JComponent component() {
        return host;
    }

    boolean isLoaded() {
        return surface.isLoaded();
    }

    void execute(String script) {
        surface.execute(script);
    }

    @Override
    public void dispose() {
        monitor.stop();
        if (desktop != null && desktop.isSupported(Desktop.Action.APP_EVENT_SYSTEM_SLEEP)) {
            desktop.removeAppEventListener(this);
        }
    }
}
