package com.jinloes.practice;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

public final class ExampleRunner {
    private static final String USAGE =
            "Input: comma-separated spans 'id parent start end' with '-' for no parent, for example: request - 0 100, db request 10 40, cache request 30 60";

    private ExampleRunner() {
    }

    public static void main(String[] args) {
        if (args.length > 0) {
            runInput(String.join(" ", args).trim());
            return;
        }
        assertThat(Solution.selfTimes(parse(
                "request - 0 100, db request 10 40, query db 15 35, cache request 30 60, render request 70 90")))
                .as("Example 1")
                .isEqualTo(Map.of("request", 30L, "db", 10L, "query", 20L, "cache", 30L, "render", 20L));
        assertThat(Solution.selfTimes(parse("upload job 40 80, job - 0 50")))
                .as("Example 2")
                .isEqualTo(Map.of("upload", 40L, "job", 40L));
        assertThat(Solution.selfTimes(parse("write lost 5 9, read write 6 7")))
                .as("Example 3")
                .isEqualTo(Map.of("write", 3L, "read", 1L));
        System.out.println("Examples passed: 3");
    }

    private static void runInput(String input) {
        try {
            List<Solution.Span> spans = parse(input);
            Map<String, Long> selfTimes = Solution.selfTimes(spans);
            System.out.println(spans.stream()
                    .map(span -> span.id() + "=" + selfTimes.get(span.id()))
                    .collect(Collectors.joining(", ")));
        } catch (IllegalArgumentException exception) {
            System.out.println("Could not run the input. " + USAGE);
        }
    }

    private static List<Solution.Span> parse(String input) {
        List<Solution.Span> spans = new ArrayList<>();
        for (String token : input.split(",")) {
            String[] parts = token.trim().split("\\s+");
            if (parts.length != 4) {
                throw new IllegalArgumentException("Expected four fields: " + token);
            }
            spans.add(new Solution.Span(parts[0], "-".equals(parts[1]) ? null : parts[1],
                    Long.parseLong(parts[2]), Long.parseLong(parts[3])));
        }
        return spans;
    }
}
