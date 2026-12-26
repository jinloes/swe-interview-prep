package com.jinloes.practice;

import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

public final class ExampleRunner {
    private static final String USAGE =
            "Input: window lateness; comma-separated ops 'A service timestamp latency' or 'D', for example: 10 5; A api 1 100, A api 12 50, A api 4 300, A api 15 20, D";

    private ExampleRunner() {
    }

    public static void main(String[] args) {
        if (args.length > 0) {
            runInput(String.join(" ", args).trim());
            return;
        }
        assertThat(run("10 5; A api 1 100, A api 12 50, A api 4 300, A api 15 20, D"))
                .as("Example 1")
                .isEqualTo("true, true, true, true, [0 api n=2 p50=100 p95=300 p99=300]");
        assertThat(run("10 0; A api 3 40, A api 10 70, A api 9 500, D, D"))
                .as("Example 2")
                .isEqualTo("true, true, false, [0 api n=1 p50=40 p95=40 p99=40], []");
        assertThat(run("10 10; A web 5 30, A api 12 90, A api 3 10, A web 30 60, D"))
                .as("Example 3")
                .isEqualTo("true, true, true, true, [0 api n=1 p50=10 p95=10 p99=10; "
                        + "0 web n=1 p50=30 p95=30 p99=30; 10 api n=1 p50=90 p95=90 p99=90]");
        System.out.println("Examples passed: 3");
    }

    private static void runInput(String input) {
        try {
            System.out.println(run(input));
        } catch (IllegalArgumentException exception) {
            System.out.println("Could not run the input. " + USAGE);
        }
    }

    private static String run(String input) {
        String[] sections = input.split(";", -1);
        String[] settings = sections[0].trim().split("\\s+");
        if (sections.length != 2 || settings.length != 2) {
            throw new IllegalArgumentException("Expected 'window lateness; ops'");
        }
        Solution percentiles = new Solution(Long.parseLong(settings[0]), Long.parseLong(settings[1]));
        List<String> outputs = new ArrayList<>();
        for (String raw : sections[1].split(",")) {
            String[] parts = raw.trim().split("\\s+");
            if (parts.length == 4 && "A".equalsIgnoreCase(parts[0])) {
                outputs.add(String.valueOf(percentiles.addSample(
                        parts[1], Long.parseLong(parts[2]), Integer.parseInt(parts[3]))));
            } else if (parts.length == 1 && "D".equalsIgnoreCase(parts[0])) {
                outputs.add(percentiles.drainClosed().stream()
                        .map(ExampleRunner::format)
                        .collect(Collectors.joining("; ", "[", "]")));
            } else {
                throw new IllegalArgumentException("Invalid op: " + raw.trim());
            }
        }
        return String.join(", ", outputs);
    }

    private static String format(Solution.WindowReport report) {
        return report.windowStart() + " " + report.service() + " n=" + report.count()
                + " p50=" + report.p50() + " p95=" + report.p95() + " p99=" + report.p99();
    }
}
