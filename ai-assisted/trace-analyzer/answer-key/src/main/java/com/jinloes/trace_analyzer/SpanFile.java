package com.jinloes.trace_analyzer;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.io.BufferedReader;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** The usable spans of a JSONL file, plus counts of the lines that were left out. */
record SpanFile(List<Span> spans, int malformedLines, int duplicateSpans) {
    private record SpanKey(String runId, String spanId) {
    }

    static SpanFile read(Path path) throws IOException {
        ObjectMapper mapper = new ObjectMapper();
        List<Span> spans = new ArrayList<>();
        Set<SpanKey> seen = new HashSet<>();
        int malformed = 0;
        int duplicates = 0;
        try (BufferedReader reader = Files.newBufferedReader(path)) {
            for (String line = reader.readLine(); line != null; line = reader.readLine()) {
                if (line.isBlank()) {
                    continue;
                }
                try {
                    Span span = mapper.readValue(line, Span.class);
                    if (seen.add(new SpanKey(span.runId(), span.spanId()))) {
                        spans.add(span);
                    } else {
                        duplicates++;
                    }
                } catch (JsonProcessingException e) {
                    malformed++;
                }
            }
        }
        return new SpanFile(spans, malformed, duplicates);
    }
}
