package com.jinloes.system_design_plugin.ui;

import com.intellij.ide.ui.LafManagerListener;
import com.intellij.ide.ui.UISettingsListener;
import com.intellij.openapi.Disposable;
import com.intellij.openapi.application.ApplicationManager;
import com.intellij.openapi.diagnostic.Logger;
import com.intellij.openapi.util.Disposer;
import com.intellij.ui.jcef.JBCefBrowser;
import com.intellij.ui.jcef.JBCefBrowserBase;
import com.intellij.ui.jcef.JBCefJSQuery;
import com.intellij.ui.jcef.JBCefOSRHandlerFactory;
import com.intellij.util.Alarm;
import com.jinloes.system_design_plugin.web.PaintedFrame;
import org.cef.browser.CefBrowser;
import org.cef.browser.CefFrame;
import org.cef.handler.CefLoadHandlerAdapter;
import org.cef.handler.CefRenderHandler;

import javax.swing.JComponent;
import java.awt.Component;
import java.awt.GraphicsConfiguration;
import java.awt.event.ComponentAdapter;
import java.awt.event.ComponentEvent;
import java.awt.event.HierarchyEvent;
import java.awt.event.MouseWheelListener;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;

/**
 * One bundled page in an embedded browser on the plugin's private origin. Messages the page sends through
 * {@code window.designSend} reach {@code messages} on the calling CEF thread; {@code onReady} runs on the EDT
 * after each load and whenever the IDE theme changes.
 */
final class BrowserSurface implements Disposable {
    private static final Logger LOG = Logger.getInstance(BrowserSurface.class);
    private static final int DISPLAY_RESYNC_DELAY_MILLIS = 200;
    /** The IDE applies a new screen scale one second after a display change; earlier resyncs send the old scale. */
    private static final int DISPLAY_SETTLED_DELAY_MILLIS = 1500;

    private final PaintedFrame painted = new PaintedFrame();
    private final JBCefBrowser browser;
    private final JBCefJSQuery display;
    private final Alarm displayResync;
    private volatile boolean loaded;
    private volatile boolean disposed;
    private double lastScale = Double.NaN;

    BrowserSurface(Disposable parent, String url, Consumer<String> messages, Runnable onReady,
                   Consumer<BrowserSurface> replace) {
        browser = JBCefBrowser.createBuilder().setOSRHandlerFactory(new JBCefOSRHandlerFactory() {
            @Override
            public CefRenderHandler createCefRenderHandler(JComponent component) {
                return painted.track(JBCefOSRHandlerFactory.super.createCefRenderHandler(component));
            }
        }).build();
        Disposer.register(parent, this);
        Disposer.register(this, browser);
        this.displayResync = new Alarm(Alarm.ThreadToUse.SWING_THREAD, this);
        display = JBCefJSQuery.create((JBCefBrowserBase) browser);
        Disposer.register(browser, display);
        display.addHandler(action -> {
            long received = System.nanoTime();
            ApplicationManager.getApplication().invokeLater(() -> {
                if (!disposed && loaded) {
                    if ("refresh".equals(action)) {
                        syncScreenScale(true);
                    } else if ("replace".equals(action) && System.nanoTime() - received < TimeUnit.SECONDS.toNanos(2)) {
                        replace.accept(this);
                    }
                }
            });
            return null;
        });
        JBCefJSQuery query = JBCefJSQuery.create((JBCefBrowserBase) browser);
        Disposer.register(browser, query);
        query.addHandler(message -> {
            if (!disposed) {
                try {
                    messages.accept(message);
                } catch (RuntimeException exception) {
                    LOG.warn("Page message failed", exception);
                }
            }
            return null;
        });
        CefBrowser cef = browser.getCefBrowser();
        browser.getJBCefClient().addRequestHandler(new WebAssetHandler(() ->
                ApplicationManager.getApplication().invokeLater(() -> {
                    if (!disposed) {
                        loaded = false;
                        browser.setZoomLevel(1.0);
                        cef.notifyScreenInfoChanged();
                        browser.loadURL(url);
                    }
                })), cef);
        browser.getJBCefClient().addLifeSpanHandler(new WebAssetHandler.Popups(), cef);
        browser.getJBCefClient().addLoadHandler(new CefLoadHandlerAdapter() {
            @Override
            public void onLoadEnd(CefBrowser loadedBrowser, CefFrame frame, int httpStatusCode) {
                if (!disposed && frame.isMain()) {
                    loaded = true;
                    loadedBrowser.executeJavaScript("window.designSend = function(message) {"
                            + query.inject("message") + "};window.dispatchEvent(new Event('designbridge'));",
                            loadedBrowser.getURL(), 0);
                    ApplicationManager.getApplication().invokeLater(() -> {
                        if (!disposed) {
                            syncScreenScale(true);
                            onReady.run();
                        }
                    });
                }
            }
        }, cef);
        MouseWheelListener blockZoomWheel = event -> {
            if (event.isControlDown() || event.isMetaDown()) {
                event.consume();
                if (!disposed) {
                    browser.setZoomLevel(1.0);
                }
            }
        };
        Component uiComponent = cef.getUIComponent();
        if (uiComponent != null) {
            uiComponent.addMouseWheelListener(blockZoomWheel);
        }
        if (browser.getComponent() != uiComponent) {
            browser.getComponent().addMouseWheelListener(blockZoomWheel);
        }
        JComponent root = browser.getComponent();
        root.addPropertyChangeListener("graphicsConfiguration", event -> syncScreenScale(false));
        if (uiComponent != null && uiComponent != root) {
            uiComponent.addPropertyChangeListener("graphicsConfiguration", event -> syncScreenScale(false));
        }
        root.addComponentListener(new ComponentAdapter() {
            @Override
            public void componentResized(ComponentEvent event) {
                syncScreenScale(false);
            }
        });
        root.addHierarchyListener(event -> {
            if ((event.getChangeFlags() & (HierarchyEvent.SHOWING_CHANGED | HierarchyEvent.DISPLAYABILITY_CHANGED)) != 0
                    && root.isShowing()) {
                syncScreenScale(false);
            }
        });
        var connection = ApplicationManager.getApplication().getMessageBus().connect(this);
        connection.subscribe(LafManagerListener.TOPIC, source -> {
            if (loaded && !disposed) {
                browser.setZoomLevel(1.0);
                onReady.run();
            }
        });
        connection.subscribe(UISettingsListener.TOPIC, (UISettingsListener) settings -> {
            if (loaded && !disposed) {
                syncScreenScale(true);
                onReady.run();
            }
        });
        browser.loadURL(url);
    }

    void checkDisplay(boolean woke) {
        Component ui = browser.getCefBrowser().getUIComponent();
        if (!isLoaded() || ui == null || !ui.isShowing() || ui.getWidth() <= 0 || ui.getHeight() <= 0) {
            return;
        }
        GraphicsConfiguration gc = ui.getGraphicsConfiguration();
        if (gc == null) {
            return;
        }
        var transform = gc.getDefaultTransform();
        long width = Math.round(ui.getWidth() * transform.getScaleX());
        long height = Math.round(ui.getHeight() * transform.getScaleY());
        execute("if (window.designCheckDisplay) { const action = window.designCheckDisplay("
                + width + "," + height + "," + woke + "," + painted.differsFrom(width, height) + ");"
                + "if (action === 'refresh' || action === 'replace') {" + display.inject("action") + "}}");
    }

    private void syncScreenScale(boolean force) {
        if (disposed) {
            return;
        }
        GraphicsConfiguration gc = browser.getComponent().getGraphicsConfiguration();
        double scale = gc == null ? Double.NaN : gc.getDefaultTransform().getScaleX();
        boolean changed = !Double.isNaN(scale)
                && (Double.isNaN(lastScale) || Math.abs(scale - lastScale) > 0.01);
        if (!force && !changed) {
            return;
        }
        if (!Double.isNaN(scale)) {
            lastScale = scale;
        }
        resyncDisplay();
        ApplicationManager.getApplication().invokeLater(this::resyncDisplay);
        displayResync.cancelAllRequests();
        displayResync.addRequest(this::resyncDisplay, DISPLAY_RESYNC_DELAY_MILLIS);
        displayResync.addRequest(this::resyncDisplay, DISPLAY_SETTLED_DELAY_MILLIS);
    }

    private void resyncDisplay() {
        if (disposed) {
            return;
        }
        browser.setZoomLevel(1.0);
        JComponent comp = browser.getComponent();
        CefBrowser cef = browser.getCefBrowser();
        Component ui = cef.getUIComponent();
        int width = ui != null && ui.getWidth() > 0 ? ui.getWidth() : comp.getWidth();
        int height = ui != null && ui.getHeight() > 0 ? ui.getHeight() : comp.getHeight();
        cef.notifyScreenInfoChanged();
        if (width > 0 && height > 0) {
            cef.wasResized(width, height);
        }
        cef.invalidate();
        comp.revalidate();
        comp.repaint();
        if (loaded) {
            cef.executeJavaScript(
                    "document.documentElement.style.zoom='';window.dispatchEvent(new Event('resize'));",
                    cef.getURL(), 0);
        }
    }

    JComponent component() {
        return browser.getComponent();
    }

    boolean isLoaded() {
        return loaded && !disposed;
    }

    /** Runs a script in the page when it is loaded; otherwise does nothing. Callable from any thread. */
    void execute(String script) {
        if (isLoaded()) {
            CefBrowser cef = browser.getCefBrowser();
            cef.executeJavaScript(script, cef.getURL(), 0);
        }
    }

    @Override
    public void dispose() {
        disposed = true;
    }
}
