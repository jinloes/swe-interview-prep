# Agent trace analyzer, part 2

The tool now has to read what the exporter really delivers. Use
`data/spans-live.jsonl`, which has just been added to your project.

What's different:

- Spans are delivered at least once, so the same span can appear more than once.
- Spans arrive in any order. A model call can come before its run span.
- Some runs never finished, so their run span is missing.

Finance wants the cost of unfinished runs included, because we paid for those
tokens. The agent owners don't want unfinished runs to affect durations or the
failure rate, but they do want to see how many there are.

Update the report. The part 1 command should still give the same numbers.
