package com.jinloes.practice;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Random;

final class Workload {
    static final String UNIT = "run";
    static final int[] SIZES = {1_024, 2_048, 4_096, 8_192, 16_384};

    private Workload() {
    }

    static Object prepare(int size) {
        List<Solution.Span> spans = new ArrayList<>(size);
        spans.add(new Solution.Span("root", null, 0, 10L * size));
        for (int i = 1; i < size; i++) {
            boolean direct = (i & 1) == 1;
            String parent = direct ? "root" : "s" + (i - 1);
            long start = 10L * i;
            spans.add(new Solution.Span("s" + i, parent, start, start + 25));
        }
        Collections.shuffle(spans, new Random(size));
        return spans;
    }

    @SuppressWarnings("unchecked")
    static void run(Object state) {
        List<Solution.Span> spans = (List<Solution.Span>) state;
        Map<String, Long> selfTimes = Solution.selfTimes(spans);
        if (selfTimes.size() != spans.size()) {
            throw new IllegalStateException("Every span needs a self time");
        }
    }

    static int units(int size) {
        return 1;
    }
}
