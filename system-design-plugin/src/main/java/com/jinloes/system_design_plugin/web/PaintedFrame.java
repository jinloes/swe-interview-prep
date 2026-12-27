package com.jinloes.system_design_plugin.web;

import org.cef.handler.CefNativeRenderHandler;
import org.cef.handler.CefRenderHandler;

import java.awt.Dimension;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;

/**
 * The size, in physical pixels, of the last page frame an off-screen browser painted. After a display change the
 * browser can keep showing a frame drawn for the old display, which the page's own metrics do not reveal.
 */
public final class PaintedFrame {
    private static final int ROUNDING_PIXELS = 4;

    private volatile Dimension size;

    /**
     * Returns a handler that forwards every call to {@code handler} and records page frames. It is a proxy so that
     * methods added to the handler interface by newer IDEs are still forwarded.
     */
    public CefRenderHandler track(CefRenderHandler handler) {
        Class<?> type = handler instanceof CefNativeRenderHandler ? CefNativeRenderHandler.class : CefRenderHandler.class;
        return (CefRenderHandler) Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[]{type},
                (proxy, method, args) -> {
                    // onPaint and onPaintWithSharedMem both take (browser, popup, ..., width, height).
                    if (method.getName().startsWith("onPaint") && !(boolean) args[1]) {
                        size = new Dimension((int) args[args.length - 2], (int) args[args.length - 1]);
                    }
                    try {
                        return method.invoke(handler, args);
                    } catch (InvocationTargetException exception) {
                        throw exception.getCause();
                    }
                });
    }

    /** False until the first page frame, and always false for browsers that do not paint off-screen. */
    public boolean differsFrom(long width, long height) {
        Dimension painted = size;
        return painted != null && (Math.abs(painted.width - width) > ROUNDING_PIXELS
                || Math.abs(painted.height - height) > ROUNDING_PIXELS);
    }
}
