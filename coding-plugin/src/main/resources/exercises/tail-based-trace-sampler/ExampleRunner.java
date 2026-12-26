package com.jinloes.practice;

import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

public final class ExampleRunner {
    private static final String USAGE =
            "Input: maxSpans idleTimeout slowSpan; comma-separated ops 'S trace now duration ok|error' or 'T now', for example: 10 100 500; S a 0 20 ok, S b 10 900 ok, S a 50 30 ok, T 110, T 150";

    private ExampleRunner() {
    }

    public static void main(String[] args) {
        if (args.length > 0) {
            runInput(String.join(" ", args).trim());
            return;
        }
        assertThat(run("10 100 500; S a 0 20 ok, S b 10 900 ok, S a 50 30 ok, T 110, T 150"))
                .as("Example 1")
                .isEqualTo("[], [], [], [b keep 1], [a drop 2]");
        assertThat(run("3 1000 500; S a 0 10 ok, S b 1 10 error, S a 2 10 ok, S c 3 10 ok"))
                .as("Example 2")
                .isEqualTo("[], [], [], [b keep 1]");
        assertThat(run("5 10 500; S a 0 700 ok, S a 10 5 ok, T 20"))
                .as("Example 3")
                .isEqualTo("[], [a keep 1], [a drop 1]");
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
        if (sections.length != 2 || settings.length != 3) {
            throw new IllegalArgumentException("Expected 'maxSpans idleTimeout slowSpan; ops'");
        }
        Solution sampler = new Solution(
                Integer.parseInt(settings[0]), Long.parseLong(settings[1]), Long.parseLong(settings[2]));
        List<String> outputs = new ArrayList<>();
        for (String raw : sections[1].split(",")) {
            String[] parts = raw.trim().split("\\s+");
            if (parts.length == 5 && "S".equalsIgnoreCase(parts[0])
                    && ("ok".equalsIgnoreCase(parts[4]) || "error".equalsIgnoreCase(parts[4]))) {
                outputs.add(format(sampler.addSpan(parts[1], Long.parseLong(parts[2]),
                        Long.parseLong(parts[3]), "error".equalsIgnoreCase(parts[4]))));
            } else if (parts.length == 2 && "T".equalsIgnoreCase(parts[0])) {
                outputs.add(format(sampler.tick(Long.parseLong(parts[1]))));
            } else {
                throw new IllegalArgumentException("Invalid op: " + raw.trim());
            }
        }
        return String.join(", ", outputs);
    }

    private static String format(List<Solution.Decision> decisions) {
        return decisions.stream()
                .map(decision -> decision.traceId() + (decision.kept() ? " keep " : " drop ") + decision.spanCount())
                .collect(Collectors.joining("; ", "[", "]"));
    }
}
