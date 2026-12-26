package com.jinloes.trace_analyzer;

import java.io.IOException;

public final class Main {
    private Main() {
    }

    public static void main(String[] args) throws IOException {
        System.exit(TraceAnalyzer.run(args, System.out, System.err));
    }
}
