# Telemetry exporter: answer key

Read this after your session. A fixed version is in [`src/main`](src/main/), and
its [acceptance tests](src/test/) cover every bug that can be tested reliably.

## The bugs behind the reports

| Report | Cause | Fix |
|---|---|---|
| 1. Last spans arrive late or never | The worker waits with no time limit. `flushInterval` is only checked when another span arrives. | Wait only until the oldest queued span is due. |
| 2. Spans lost on deploy | The worker loop stops as soon as `running` is false, so it sends one more batch at most. | Keep going until the exporter is closed *and* the queue is empty. |
| 3. Customer API gets slow | The worker holds the queue lock while it sends and while it sleeps between retries, so `export` has to wait. | Take the batch under the lock, then release it before sending. |
| 4. Duplicate spans | After a partial success, the whole batch is sent again. | Retry only the spans that weren't accepted. |
| 5. Telemetry stops for good | Only `IOException` is caught. Anything else ends the worker thread, while `export` keeps returning `true`. | Catch any exception from customer code and count those spans as failed. |

## The ones nobody reported

- **The sender gets a list that is cleared later.** `SpanSender` says it may keep
  the list, but the worker reuses it. Pass an immutable copy.
- **`stats()` reads its counters without the lock.** Another thread may see old
  values. No test catches this reliably, so you have to find it by reading.

## Things worth saying aloud

- Bug 3 can hide bug 2: while the worker holds the lock, the queue can't fill up.
  Fixing one bug can make another easier to see.
- Reproduce each report with a failing test before you change code. Use latches to
  control the order of events where you can, not long sleeps.
- `close` can still wait forever if a sender never returns. A time limit would
  help, but it changes behavior, so ask first.
- Swallowed exceptions should be logged, and a fixed retry delay should become
  exponential backoff with jitter.
- When the queue is full, this version drops the newest span. Dropping the oldest
  is also reasonable. Blocking is not.

## What tends to go wrong with AI help

- It rewrites the class with an `ExecutorService` or `BlockingQueue` in one go. That
  may work, but you now have to prove all of it again. Ask for one fix at a time.
- It fixes the five reports and stops. Ask it to check the code against what
  `SpanSender` promises.
- It writes concurrency tests that pass by luck. Run them against the original code
  and make sure that they fail.
