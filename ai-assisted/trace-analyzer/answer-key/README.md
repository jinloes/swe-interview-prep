# Trace analyzer: answer key

Read this after your session. The code in [`src/`](src/) is one good answer, not
the only one.

## Part 1

| agent | runs | failed | failure % | p50 ms | p95 ms | cost USD | unpriced calls |
|---|---|---|---|---|---|---|---|
| billing | 10 | 1 | 10.0 | 1330 | 9800 | 0.030613 | 0 |
| research | 5 | 1 | 20.0 | 15900 | 22100 | 0.397200 | 0 |
| support | 8 | 2 | 25.0 | 2250 | 7400 | 0.032538 | 1 |

One line is cut off and one is blank.

**What the brief left open.** These numbers assume the choice in bold.

- *Which percentile definition?* **Nearest rank.** Interpolating gives different
  numbers. On so few runs, p95 is simply the slowest one, which is worth saying.
- *What is a failed run?* **The run span has status `error`.** Some runs had a tool
  call fail and still ended `ok`. Counting those as failures gives higher numbers.
- *What about a model with no price?* One `support` call used `preview-x`.
  **Leave it out of the cost and say so.** Pricing it at zero without a warning
  hides a real cost.
- *What about bad lines?* **Skip them and report how many.** That includes lines that
  parse but make no sense, such as an unknown `status` or a negative token count.
- *How precise is the cost?* These totals are a few cents, so rounding to whole
  cents loses most of the information.

## Part 2

There are 26 duplicate spans.

| agent | runs | failed | failure % | unfinished | p50 ms | p95 ms | cost USD |
|---|---|---|---|---|---|---|---|
| billing | 24 | 4 | 16.7 | 1 | 1310 | 1480 | 0.063938 |
| research | 12 | 2 | 16.7 | 1 | 15000 | 21000 | 1.298400 |
| support | 16 | 2 | 12.5 | 2 | 2300 | 3900 | 0.057863 |
| triage | 3 | 0 | 0.0 | 0 | 600 | 640 | 0.001125 |

- Remove duplicates by `runId` and `spanId` together, before you count anything.
  Duplicates of model spans inflate cost, and duplicates of run spans inflate
  everything else.
- An unfinished run is a `runId` with no `run` span.
- Check that part 1 still gives the same numbers. A test on the part 1 file does
  this for you.

## Part 3

- **billing regressed:** failure rate 8.3% to 25.0%
- **support regressed:** p95 2600 ms to 3900 ms
- **research is fine.** It got faster and cheaper.
- **triage** exists only in `v2`, so there is nothing to compare it with. Decide
  what to do about that and say so. Don't let it crash the tool.

Points to raise in the discussion:

- **50 GB or a stream:** you can't keep every span. Keep a running total per run,
  close runs after a timeout, and use a mergeable sketch for percentiles.
  Remembering every span ID to remove duplicates also needs a limit.
- **Few runs:** billing went from 1 failure in 12 to 3 in 12. That can easily be
  chance. Ask for a minimum number of runs or a confidence interval before you
  block a release.
- **As a service:** partition by customer and run ID, keep raw spans separate from
  the totals, and store prices with dates, because they change.

## What tends to go wrong with AI help

- It adds up `inputTokens` and `outputTokens` at one price.
- It picks a percentile definition without telling you.
- It catches every exception and hides how many lines it skipped.
- Its tests repeat what the code does. Work out one agent by hand and test that.
