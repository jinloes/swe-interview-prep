package com.jinloes.practice;

import java.util.Random;

final class Workload {
    static final String UNIT = "run";
    static final int[] SIZES = {4_096, 8_192, 16_384, 32_768};

    private Workload() {
    }

    private record Samples(String[] services, long[] timestamps, int[] latencies) {
    }

    static Object prepare(int size) {
        Random random = new Random(size);
        String[] services = {"api", "auth", "cart", "search"};
        String[] names = new String[size];
        long[] timestamps = new long[size];
        int[] latencies = new int[size];
        for (int i = 0; i < size; i++) {
            names[i] = services[random.nextInt(services.length)];
            timestamps[i] = Math.max(0, i - random.nextInt(32));
            latencies[i] = random.nextInt(1_000_000);
        }
        return new Samples(names, timestamps, latencies);
    }

    static void run(Object state) {
        Samples samples = (Samples) state;
        int size = samples.timestamps().length;
        Solution percentiles = new Solution(size / 4, 32);
        long reported = 0;
        for (int i = 0; i < size; i++) {
            percentiles.addSample(samples.services()[i], samples.timestamps()[i], samples.latencies()[i]);
            for (Solution.WindowReport report : percentiles.drainClosed()) {
                reported += report.count();
            }
        }
        if (reported <= 0) {
            throw new IllegalStateException("Some windows must close");
        }
    }

    static int units(int size) {
        return 1;
    }
}
