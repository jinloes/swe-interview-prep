# Telemetry exporter: find out why spans go missing

`BatchSpanExporter` runs inside customer services. Request threads hand it
finished spans, and a background thread sends them to our backend in batches.
The code compiles and its tests pass, but customers are unhappy.

## What customers report

1. "Our service is quiet at night. The last few spans before a lull show up
   much later, or not at all."
2. "Every time we deploy a busy service, we lose the spans from its last few
   seconds."
3. "When your backend was slow, our own API got slow too."
4. "When your backend was throttling us, we saw the same span more than once."
5. "One bad span made our sender throw an exception. We got no telemetry after
   that until we restarted."

There may be problems nobody has reported yet.

## What to do

- Find the cause of each report and fix it. Show how you know that it's fixed.
- Keep the public API as it is. Customers compile against it.
- Work with your AI assistant, and explain what you're doing as you go.

## How it should behave

- `export` never waits for the network. It returns `false` and counts the span
  as dropped if the queue is full or the exporter is closed.
- A batch is sent when `batchSize` spans are waiting, or when the oldest one has
  waited for `flushInterval`.
- A batch gets up to three attempts, with `retryDelay` between them. Spans that
  still haven't been accepted are counted as failed.
- `close` stops new spans, sends everything already queued, and then returns. If the
  calling thread is interrupted, `close` returns early and keeps the interrupt.
- `SpanSender` documents what a sender may do. Customers write their own.

Run the tests with `./gradlew test`.
