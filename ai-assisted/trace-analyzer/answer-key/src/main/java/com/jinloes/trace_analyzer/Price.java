package com.jinloes.trace_analyzer;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Path;
import java.util.Map;

/** US dollars per million tokens. */
record Price(BigDecimal inputPerMillion, BigDecimal outputPerMillion) {
    static Map<String, Price> readAll(Path path) throws IOException {
        return new ObjectMapper().readValue(path.toFile(), new TypeReference<>() {
        });
    }

    BigDecimal costOf(Span span) {
        return inputPerMillion.multiply(BigDecimal.valueOf(span.inputTokens()))
                .add(outputPerMillion.multiply(BigDecimal.valueOf(span.outputTokens())))
                .movePointLeft(6);
    }
}
