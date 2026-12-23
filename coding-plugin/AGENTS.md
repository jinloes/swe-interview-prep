# Practice Plugin Agent Guide

Rules for agents and contributors working inside `coding-plugin/`. The
repository-root `AGENTS.md` also applies; this file takes precedence where the
rules overlap.

## Keep Documentation Synchronized

`ARCHITECTURE.md`, `CODE-MAP.md`, and `README.md` (~47 KB combined) are part of
the implementation contract, not optional background reading.

- Before changing plugin behavior, package responsibilities, runtime flows,
  persistence, generated files, exercise structure, dependencies, build
  configuration, or test strategy, inspect headings (`^#{1,3} `) and read the
  relevant sections (`view_range`) of `CODE-MAP.md` and `ARCHITECTURE.md`—plus
  relevant sections of `README.md` when user-facing workflows or extension
  summaries are affected—rather than loading all three files end-to-end.
- Update `ARCHITECTURE.md` in the same change when boundaries, ownership, data
  flow, execution flow, storage, lifecycle, or security assumptions change.
- Update `CODE-MAP.md` in the same change when packages, important classes,
  extension procedures, build commands, code conventions, or validation
  requirements change.
- Update `README.md` in the same change when user workflows, UI controls,
  execution or storage behavior, plugin dependencies, build/install commands,
  or contributor extension summaries change. Avoid hardcoding total exercise
  counts in `README.md`; point to `src/main/resources/exercises/index.txt`.
- Update `AGENTS.md` (here and at the repo root) in the same change when build
  tasks, scripts, dependency management, or authoring rules change.
- Update every affected document when a change spans design, implementation
  guidance, and user-facing documentation. Do not leave known
  future-documentation work for a later change.
- Keep documentation durable: describe responsibilities and invariants rather
  than copying implementation details that can be discovered directly from one
  method.

## Scope

These rules apply to plugin source, tests, build configuration, the React pages
under `web/`, and exercise content under `src/main/resources/exercises/`.

The Problem and Study Guide tabs are React + Mantine pages in `web/`, rendered
in JCEF with a Swing HTML fallback. Keep `web/src/types.ts` and
`ui/PageJson.java` in sync, and see the "Web pages" section of `CODE-MAP.md`.

For plugin code work, scope to the relevant packages (`CODE-MAP.md`) rather than
loading all ~820 KB (~210k tokens) of plugin source and tests at once. Root
`.ignore` already excludes exercise/reference/known-wrong content and build
caches from ripgrep `grep` by default (while keeping `exercises/index.txt`
visible and allowing explicit-path reads/greps on named exercise IDs). File
`glob` tools and IDE MCP `search_*` calls do not read `.ignore`: scope `paths`
to `src/main/java/**`, `src/test/java/**`, `src/verificationRunner/**`, or
`web/src/**` (prefixed with `coding-plugin/` when working from the repo root)
so ~2,200 exercise files and Gradle/Node caches do not flood results. Pass
whichever project root is open in IntelliJ (repo root or `coding-plugin/`) as
the IDE MCP `projectPath`.

## Practice Data Safety

- Keep everything a learner creates outside `build/`. Attempts use
  `coding.practice.sandbox` to store under `~/.swe-interview-prep/sandbox`.
- Never bypass `SandboxPracticeData` in `../gradle/local-sandbox.gradle`, delete
  `build/` by hand, or run `clean` to fix a stale build while a sandbox may be
  open. Use `--rerun-tasks` instead.

## Build And Test

Run from `coding-plugin/` with the repository wrapper:

```bash
python3 scripts/catalog_tool.py validate   # <1s static check of all exercises and tracks
./gradlew test -Pfast                      # fast unit suite (excludes @Tag("catalog") and @Tag("gradle-integration"))
./gradlew test
./gradlew test --tests "com.jinloes.coding_plugin.catalog.ExerciseCatalogTest" -PcatalogOnly=id1,id2
./gradlew runLocalIde      # sandbox IDE on newest locally installed IntelliJ build
./gradlew runIde           # sandbox IDE on pinned target platform
```

`-PcatalogOnly` limits the slow per-exercise `@Tag("catalog")` subprocess checks
to the listed exercise IDs; the full catalog takes several minutes (with
parallelized reference/wrong/runner checks and sequential complexity probes).
Use `scripts/catalog_tool.py validate` and `./gradlew test -Pfast` for fast
iteration, then run `./gradlew check` before finishing a code change (delegate
full `./gradlew test` / `./gradlew check` runs to a `task` subagent or pass
`--quiet` to keep test logs out of main context). Shared plugin dependency
versions live in `../gradle/libs.versions.toml`.

## Code Coverage

Every set of changes must keep or raise coverage. Before finishing a code
change, run the full suite with the coverage gate:

```bash
./gradlew check
# Where a known flaky test stops `check` (for example, a complexity probe):
./gradlew test jacocoTestCoverageVerification --continue
```

- On Windows, enable Developer Mode so the symlink-safety tests can create
  symlinks; without it they fail and coverage drops below the gate.
- Add tests for every new or changed line and branch in the gated packages
  (everything except `ui`). Filter `build/reports/jacoco/test/jacocoTestReport.xml`
  (or inspect only the changed class's HTML page) to confirm changed classes
  have no new uncovered lines or branches; never read the full XML report into
  context.
- The minimums in `build.gradle` are a ratchet. Raise them when coverage goes
  up. Never lower them, and never add a coverage exclusion to get a change
  through. An exclusion is only for code that cannot run in unit tests (it
  needs a live IDE, JCEF, or OS privileges); record why in `CODE-MAP.md`.
- `ui` is excluded from the gate but still needs tests for its pure logic,
  such as `PageJson`, `PageEvent`, `StudyGuideView`, and `MarkdownHtml`.
- Never report coverage from a partial run as the result; `-PcatalogOnly` and
  `--tests` runs under-report.

## Java And Test Conventions

- Plugin development uses JDK 25. Generated learner code and verification use
  Java 21 (`--release 21`).
- Use JUnit Jupiter. Do not add JUnit 4 assertions or Hamcrest.
- The runtime-only JUnit 4 dependency in `build.gradle` is permitted only for
  IntelliJ fixture bootstrap compatibility.
- Use AssertJ for every authored assertion, including generated
  `ExampleRunner.java` files. Do not use hand-written `AssertionError` checks.
- Prefer value-specific AssertJ assertions and attach `.as(...)` context when
  the failing input or iteration would otherwise be unclear.
- Keep test classes and test methods package-private.

## Content Rules

Apply these rules when adding or modifying exercises
(`src/main/resources/exercises/<id>/`, `src/test/resources/{reference,known-wrong}/<id>/`),
study guides (`src/main/resources/guides/<id>.json`), or practice tracks
(`src/main/resources/tracks/<id>.json`). Also consult the "Adding An Exercise",
"Adding A Study Guide", and "Adding A Practice Track" sections of `CODE-MAP.md`.

### Exercise Content Rules

Every exercise ID listed in `src/main/resources/exercises/index.txt` must
provide:

```text
src/main/resources/exercises/<id>/
  exercise.json
  Solution.java
  ExamplesTest.java
  CorrectnessTest.java
  ExampleRunner.java
  Workload.java
  diagram.svg          (optional offline SVG illustration with a <title> for alt text)
src/test/resources/reference/<id>/Solution.java
src/test/resources/known-wrong/<id>/Solution.java
```

The known-wrong candidate compiles against the shipped tests but must fail at
least one of them; `KnownWrongSolutions` loads it from the test resources.

Under `src/main/resources/editorials`, keep odd one-based exercise index entries
in `a.jsonl` and even entries in `b.jsonl` in index order, skipping comments
and blanks. Each UTF-8 object needs `id`, `pattern`, `baseline`, `derivation`
(including invariant), `walkthrough` tracing a real example, `complexity` tied
to the reference, `pitfalls`, `alternative` and two tailored `followUps`.
Require independent review against the statement, examples, tests and canonical
solution per ID. Run `verifyEditorialJar` and full `check` before delivery.
Never copy answers into starters, execution harnesses or Coach requests.

- Every `exercise.json` must declare `"topics"` as a non-empty array of unique,
  non-blank topic strings (never a single `"topic"` field). List the primary
  domain or data structure first and include every applicable secondary pattern
  or sub-topic (for example `["Arrays", "Two Pointers"]` or
  `["Arrays", "Hash Maps"]`). Prefer existing canonical topic names (`Arrays`,
  `Backtracking`, `Binary Search`, `Binary Trees`, `Bit Manipulation`,
  `Data Structures`, `Dynamic Programming`, `Graphs`, `Greedy`, `Hash Maps`,
  `Heaps`, `Intervals`, `Linked Lists`, `Math`, `Matrices`, `Prefix Sums`,
  `Queues`, `Sliding Window`, `Stacks`, `Strings`, `Tries`, `Two Pointers`)
  before introducing a new one.
- Starters contain only the learner API, no `main`, assertions, or harness, and
  throw `UnsupportedOperationException("Implement <method>")`.
- `ExamplesTest.java` and `CorrectnessTest.java` use one plain `@Test` per
  case. Do not use `@ParameterizedTest`, `@TestFactory`, or `@Timeout` there:
  expected test counts come from counting `@Test` annotations, and a
  parameterized or dynamic test runs more tests than it declares, so the check
  reports an incomplete run. The verification runner already applies the
  learner's per-test timeout. Plugin tests under `src/test/` are not affected.
- `statement` must include a `Contract` section and must **not** repeat an
  `Examples` section—examples live exclusively in the structured `"examples"`
  array so the UI never duplicates them. Each entry in `"examples"` must
  provide non-blank `"input"`, `"output"`, and `"explanation"` (1–2 sentences
  explaining why that input produces that output without spoiling the optimal
  algorithm). Do not wrap `"input"` or `"output"` in Markdown backticks.
- Test counts must match the manifest-derived `exampleCount()` and
  `fullCount()`.
- **Contract-clause test coverage (required):** Audit every bullet in the
  statement's `Contract` section and ensure `CorrectnessTest.java` has a test
  that fails if that clause is violated:
  - **Multi-key ordering & tie-breakers:** Test every tie-breaking key
    independently with **anti-correlated** inputs where the earlier tie-breaker
    disagrees with later keys (such as alphabetical order) and with input
    insertion order. Never rely on an example where tie-break keys accidentally
    agree (for example `ada` count 2, `bob` count 2, `cam` count 1).
  - **Validation & exceptions:** Test every invalid input case that must throw
    (null, blank, negative, zero, out-of-range).
  - **Arithmetic & overflow:** When exact ratios, 64-bit totals, or large
    timestamps are required, use values that actually exceed 32-bit `int`
    intermediate products/sums or separate close fractions without truncation.
  - **Immutability & fresh returns:** When the contract forbids mutating inputs
    or requires returning a new collection, assert the input is unchanged and
    earlier returned snapshots are unaffected by later calls.
- Assert any legal answer when the contract permits multiple results.
- `ExampleRunner` must support no-argument visible examples and custom-input
  mode, use AssertJ for examples, and print `Examples passed: N` on success.
- The runner's `USAGE` value must be byte-identical to the manifest
  `inputSyntax`; invalid custom input must print it.
- **Complexity workload fidelity:** Every `Workload.java` must declare `UNIT`,
  `SIZES`, `prepare`, `run`, and `units`. Preparation stays outside the timed
  region, mutable inputs are rebuilt for every repetition, `SIZES` contains at
  least two consecutive exact doubling pairs, active cardinality (distinct
  keys/values/`k`) scales with `size` rather than being capped at a constant
  modulo, query methods run `O(size)` times inside the timed loop on stateful
  data structures, `units(size)` only divides by `size` for per-operation
  `O(1)`/`O(log n)` targets (or per-query loops over `O(size)` work), working
  sets stay in cache (avoid BFS-allocated trees traversed by DFS or power-of-2
  depth-parity oscillations), reference frequency buckets that shrink over time
  use `LinkedHashSet` (not `HashSet`, whose `iterator().next()` is
  `O(capacity)`), and complexity probes measure rather than assert.
- Intended complexity strings must be compatible with the classifier labels in
  `ComplexityAnalysis` (`O(1)`, `O(log n)`, `O(n)`, `O(n log n)`, `O(n^2)`, or
  `worse than O(n^2)`).
- **Diagrams (`diagram.svg`):** When authoring or updating an exercise, always
  evaluate whether a visual diagram makes the problem or its key invariant
  significantly clearer (especially trees, graphs, 2D grids/matrices, intervals,
  timelines, linked-list pointers, histograms, or water/elevation bars). When
  helpful, add an original offline `diagram.svg` inside
  `src/main/resources/exercises/<id>/`:
  - Include a descriptive `<title>` tag (used as accessible `alt` text by
    `ExerciseDiagrams`).
  - Match the exact numbers/labels of one of the exercise's own visible
    examples so the diagram and statement never disagree.
  - Use a light `#f8f9fa` background and high-contrast strokes/labels so the
    diagram is crisp in both dark and light IDE themes, with zero external
    fonts, images, or scripts.
- **Similar problems (`"similar"`):** `SimilarExercises` automatically computes
  similar problems for every exercise using shared topics, guides, tracks, and
  keywords. When adding a new exercise that is a direct follow-up or sibling of
  existing exercises (for example, a variant rate limiter or DP sibling), add an
  optional `"similar": ["<other-id>", ...]` array in its `exercise.json`
  (links are treated symmetrically so existing siblings automatically pick up
  the new problem, and `catalog_tool.py validate` checks every ID).
- **Multiple approaches (`"approaches"`):** Whenever a problem has a standard
  **interview-accepted** approach that is simpler than a bonus **optimal**
  approach (for example, `O(n^2)` DP vs. `O(n log n)` patience sorting for LIS,
  or heap vs. Quickselect, or `O(n)` space vs. Boyer-Moore / Floyd's `O(1)`
  space), declare an `"approaches"` array in `exercise.json` with entries
  `{ "name", "tier": "interview-accepted" | "optimal", "time", "space", "summary" }`.
  `ProblemView` displays both targets, `ComplexityReport` recognizes
  interview-accepted scaling, and `CoachPrompt` prioritizes helping learners
  land the interview-accepted approach first. For multi-approach exercises,
  structure the 3 hints to guide through the **interview-accepted** approach
  (Hint 1: gentle nudge; Hint 2: state/data structure/transition; Hint 3:
  interview-accepted complexity + a short **Bonus optimal** note).
  `catalog_tool.py validate` validates every `"approaches"` entry.

### Study Guide Content Rules

Every guide ID listed in `src/main/resources/guides/index.txt` (`GuideCatalog`)
must provide `src/main/resources/guides/<id>.json` with a matching `id`,
non-blank `title`, `summary`, and `lesson`, and a non-empty `exercises` array
of existing, non-duplicated exercise IDs.

- Lessons are original text in the `MarkdownHtml` subset (paragraphs, `- `
  bullets, inline code) and contain the label lines `How it works`,
  `When to reach for it`, `Common patterns`, and `Pitfalls`, each followed by
  bullets.
- Lessons teach the technique; they must not walk through a listed exercise's
  solution, which belongs to that exercise's hints.
- Guides never declare difficulty. Levels come from each exercise's manifest
  and must be `Easy`, `Medium`, or `Hard`.
- An exercise may appear in several guides. `GuideCatalogTest` validates
  invariants directly from `guides/index.txt` and manifests, and
  `python3 scripts/catalog_tool.py validate` checks all exercises, guides, and
  tracks statically in under a second.

### Practice Track Content Rules

Every track ID listed in `src/main/resources/tracks/index.txt` (`TrackCatalog`)
must provide `src/main/resources/tracks/<id>.json` in the guide manifest schema
with a non-empty `exercises` array of existing, non-duplicated exercise IDs.
Tracks are hand-curated problem lists such as Blind 75 or a company list.

- Every summary must say the list is not an official or verified question
  list. Company tracks must also say they are approximate, and their notes must
  not claim specific questions.
- Notes are original text in the `MarkdownHtml` subset with the label lines
  `About this list`, `What to expect`, and `How to prepare`.
- Exercises on a track are original problems. Never copy or paraphrase
  third-party problem statements, and never scrape or copy third-party
  company-tag data (for example paid question-frequency lists) into a track.
- Track IDs must not collide with guide IDs. `TrackCatalogTest` validates
  invariants directly from `tracks/index.txt` and manifests, and
  `python3 scripts/catalog_tool.py validate` checks all exercises, tracks, and
  recency files statically in under a second.
- Optional per-track recency files live at
  `src/main/resources/recency/<trackId>.json` (`trackId`, `updatedAt`, `note`,
  and `levels` mapping track exercise IDs to `high` / `medium` / `low` for the
  Green / Yellow / Red meter). Keep recency ratings approximate from public
  community discussion (via `../.agents/skills/refresh-track-recency/SKILL.md`);
  never copy paid frequency tables.

## Repository Hygiene

- Keep shared run configurations in `.run/`; do not commit `.idea/` state or
  machine-specific IDE paths.
- Configure a local IDE with `idePath` in a local Gradle properties file; never
  commit a real installation path.
- Do not check dependency jars into source control or hard-code generated jar
  names. Change the `exampleLibraries` or `verificationLibraries` dependency in
  `build.gradle`.
- Preserve storage schemas, marker formats, and generated path contracts unless
  the change includes an explicit migration and corresponding documentation.
