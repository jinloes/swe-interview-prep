package com.jinloes.practice;

import java.util.Random;

final class Workload {
    static final String UNIT = "run";
    static final int[] SIZES = {4_096, 8_192, 16_384, 32_768};

    private Workload() {
    }

    static Object prepare(int size) {
        Random random = new Random(size);
        String[] ids = new String[size / 4];
        for (int i = 0; i < ids.length; i++) {
            ids[i] = "trace-" + i;
        }
        String[] traceIds = new String[size];
        for (int i = 0; i < size; i++) {
            traceIds[i] = ids[random.nextInt(ids.length)];
        }
        return traceIds;
    }

    static void run(Object state) {
        String[] traceIds = (String[]) state;
        int size = traceIds.length;
        Solution sampler = new Solution(size / 8, size / 4, 500);
        long decided = 0;
        for (int i = 0; i < size; i++) {
            decided += sampler.addSpan(traceIds[i], i, i & 511, (i & 63) == 0).size();
        }
        decided += sampler.tick(4L * size).size();
        if (decided <= 0) {
            throw new IllegalStateException("Some traces must be decided");
        }
    }

    static int units(int size) {
        return 1;
    }
}
