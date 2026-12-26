# Agent trace analyzer, part 1

Our customers run AI agents in production. Each agent run leaves a trace: one
span for the run itself, plus a span for every model call and tool call it made.
The people who own these agents want to know which ones are slow, expensive or
unreliable.

Build a command-line tool that reads a file of spans and prints a report.

## Input

`data/spans.jsonl` has one JSON object per line:

| Field | Meaning |
|---|---|
| `runId`, `spanId`, `parentId` | Identify the span and its place in the run. `parentId` is `null` for the run span. |
| `agent`, `version` | Which agent, and which version of it, produced the span. |
| `kind` | `run`, `model` or `tool`. |
| `startMs`, `endMs` | When the span started and ended, in milliseconds. |
| `status` | `ok` or `error`. |
| `model`, `inputTokens`, `outputTokens` | Only on `model` spans. |
| `tool` | Only on `tool` spans. |

`data/prices.json` gives each model's price in US dollars per million input and
output tokens.

The file comes from production, so don't assume that every line is perfect.

## Report

Print one row per agent with:

- number of runs
- number of failed runs, and the failure rate
- p50 and p95 run duration
- total model cost in US dollars

```bash
./gradlew run --args='data/spans.jsonl data/prices.json'
```

## Working on it

Use your AI assistant however you like. The brief leaves some things open on
purpose. When you notice one, ask, or say what you're assuming and why. Be ready
to show that the numbers are right.

The requirements will change once part 1 works.
