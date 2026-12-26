# AI-assisted coding practice

Some interview loops include a round where you share your screen and solve a
problem with an AI coding agent. The Coding plugin can't practice that, because its
AI Coach never edits your code. These two projects can.

| Project | What you do | What it practices |
|---|---|---|
| `trace-analyzer` | Build a command-line tool from a short brief. The requirements change twice. | Planning, unclear requirements, checking generated code |
| `telemetry-exporter` | Find out why a concurrent exporter loses and duplicates data. | Debugging, concurrency, proving a fix |

Both are in Java and work in IntelliJ IDEA. The scenarios are original and aren't
reported interview questions.

## Start

You need JDK 21 or later and the GitHub Copilot plugin for IntelliJ IDEA. From the
repository root:

```bash
ai-assisted/practice.sh start trace-analyzer
```

1. In IntelliJ, choose **File > Open** and pick the folder that the script printed.
   It's a new project outside this repository, so the agent can't see the answers.
2. Open Copilot Chat and switch it to **Agent** mode.
3. Set a timer. If your recruiter didn't say how long the round is, use 60 minutes.
4. Read `BRIEF.md`, then talk aloud as if someone were watching.

When part 1 of `trace-analyzer` works, get the next requirements. Do it again for
part 3.

```bash
ai-assisted/practice.sh next <attempt folder>
```

When you finish `telemetry-exporter`, run the acceptance tests against your fix:

```bash
ai-assisted/practice.sh check <attempt folder>
```

Then read the answer key for [trace-analyzer](trace-analyzer/answer-key/README.md)
or [telemetry-exporter](telemetry-exporter/answer-key/README.md). Don't open it
first, and don't open this repository in the same window as your attempt.

Run one attempt well before your interview. The first build downloads libraries, and
you want to find any problem with your setup then.

## A way to spend the hour

| Minutes | Do this |
|---|---|
| 0–10 | Restate the problem, ask questions and sketch a plan before you prompt. |
| 10–40 | Work in small steps. Read each diff before you accept it, and run it. |
| 40–50 | Test the edge cases that you listed at the start. |
| 50–60 | Explain the design, its limits and what you would do next. |

The starter is committed to Git, so the **Commit** tool window shows exactly what
the agent changed.

## Score yourself

This is a study aid, not an official rubric. Give yourself a point for each:

- [ ] I named at least two unclear requirements before I wrote code.
- [ ] I told the agent my design. It didn't choose one for me.
- [ ] I read every change, and I can explain any line of it.
- [ ] I caught at least one mistake in what the agent wrote.
- [ ] I checked a result without using the agent, for example by hand.
- [ ] My tests fail when the code is wrong.
- [ ] I said what I would change for production.

## Changing these projects

`./gradlew :ai-assisted:check` compiles both starters and runs their tests. It also
tests both answer keys and confirms that each planted bug still fails its acceptance
test. If you change data in `trace-analyzer`, update the numbers in its answer key
and in `TraceAnalyzerTest`.
