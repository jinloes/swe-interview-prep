# Agent trace analyzer, part 3

Teams want to block a release when a new version of an agent is worse than the
one in production. Add a way to compare two versions:

```bash
./gradlew run --args='data/spans-live.jsonl data/prices.json --compare v1 v2'
```

An agent has regressed if any of these is true:

- its failure rate went up by more than 5 percentage points
- its p95 run duration went up by more than 20%
- its cost per run went up by more than 20%

Say which agents regressed and why. Exit with a non-zero status if any did, so
that a build pipeline can use it.

## Then talk it through

You don't need to write code for these:

- The file is now 50 GB, or a live stream. What do you change first?
- Some agents have only a handful of runs. How much do you trust the comparison?
- How would you run this as a service for thousands of customers?
