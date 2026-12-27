package com.jinloes.system_design_plugin.web;

import org.cef.handler.CefNativeRenderHandler;
import org.cef.handler.CefRenderHandler;
import org.junit.jupiter.api.Test;

import java.awt.Rectangle;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PaintedFrameTest {
    private final PaintedFrame frame = new PaintedFrame();
    private final List<String> calls = new ArrayList<>();

    @Test
    void reportsA2xFrameLeftOnA1xDisplay() {
        CefNativeRenderHandler tracked = (CefNativeRenderHandler) frame.track(fake(CefNativeRenderHandler.class));
        assertThat(frame.differsFrom(1274, 1202)).as("nothing painted yet").isFalse();

        tracked.onPaintWithSharedMem(null, false, 0, "frame", 0, 2548, 2404);

        assertThat(frame.differsFrom(1274, 1202)).isTrue();
        assertThat(frame.differsFrom(2548, 2404)).isFalse();

        tracked.onPaintWithSharedMem(null, false, 0, "frame", 0, 1274, 1202);

        assertThat(frame.differsFrom(1274, 1202)).isFalse();
    }

    @Test
    void allowsFourPixelsOfRoundingOnEachAxis() {
        frame.track(fake(CefRenderHandler.class)).onPaint(null, false, new Rectangle[0], null, 1000, 800);

        assertThat(frame.differsFrom(1004, 796)).isFalse();
        assertThat(frame.differsFrom(1005, 800)).isTrue();
        assertThat(frame.differsFrom(1000, 805)).isTrue();
    }

    @Test
    void ignoresDropdownFrames() {
        CefRenderHandler tracked = frame.track(fake(CefRenderHandler.class));
        tracked.onPaint(null, false, new Rectangle[0], null, 1000, 800);

        tracked.onPaint(null, true, new Rectangle[0], null, 200, 90);

        assertThat(frame.differsFrom(1000, 800)).isFalse();
    }

    @Test
    void forwardsEveryCallAndItsResult() {
        CefNativeRenderHandler tracked = (CefNativeRenderHandler) frame.track(fake(CefNativeRenderHandler.class));

        assertThat(tracked.getDeviceScaleFactor(null)).isEqualTo(2.0);
        tracked.onPaintWithSharedMem(null, false, 0, "frame", 0, 10, 10);
        tracked.disposeNativeResources();

        assertThat(calls).containsExactly("getDeviceScaleFactor", "onPaintWithSharedMem", "disposeNativeResources");
    }

    @Test
    void rethrowsTheHandlersOwnException() {
        CefRenderHandler tracked = frame.track(fake(CefRenderHandler.class));

        assertThatThrownBy(() -> tracked.updateDragCursor(null, 0))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("no cursor");
    }

    private <T extends CefRenderHandler> T fake(Class<T> type) {
        return type.cast(Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[]{type}, (proxy, method, args) -> {
            calls.add(method.getName());
            return switch (method.getName()) {
                case "getDeviceScaleFactor" -> 2.0;
                case "updateDragCursor" -> throw new IllegalStateException("no cursor");
                default -> null;
            };
        }));
    }
}
