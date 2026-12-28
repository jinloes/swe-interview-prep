# System Design Plugin Agent Guide

Rules for agents and contributors working inside `system-design-plugin/`. The
repository-root `AGENTS.md` also applies; this file takes precedence where the
rules overlap.

## Keep Documentation Synchronized

`ARCHITECTURE.md`, `CODE-MAP.md`, `README.md`, and `AGENTS.md` are part of the
implementation contract. Inspect their headings (`^#{1,3} `) and read the
relevant sections before changing behavior, storage, the page contract, the
interviewer, dependencies, or the build, and update every affected document in
the same change. Do not leave documentation updates for a later change.

Root `.ignore` excludes `problems/*.json` and build caches from ripgrep `grep`
by default (keeping `problems/index.txt` visible and allowing explicit-path
reads/greps on named problem files). File `glob` tools and IDE MCP `search_*`
calls do not read `.ignore`: scope `paths` to `src/main/java/**`,
`src/test/java/**`, or `web/src/**` (or exclude `!**/resources/**`,
`!**/build/**`, `!**/node_modules/**`, `!**/.gradle/**`,
`!**/.intellijPlatform/**`, prefixed with `system-design-plugin/**` from the
repo root). Pass whichever project root is open in IntelliJ (repo root or
`system-design-plugin/`) as the IDE MCP `projectPath`.

## Interviewer Invariants

- The Copilot CLI must run with every tool disabled. Never add `--allow-tool`,
  `--allow-all-tools`, `--allow-all-paths`, `--allow-url`, an MCP server, or any
  flag that grants file, shell, or network access to
  `CopilotInterviewer.arguments`. `CopilotInterviewerTest` asserts the exact
  argument list; update it only to make the review more restrictive.
- The CLI runs in a fresh, empty owned directory and receives the prompt on
  standard input. Never pass learner content as a command-line argument.
- For grading, send only the problem, target level, rubric (including a matching
  bundled track focus), expectations, notes, diagram summary, and (on an explicit
  follow-up submission) fenced same-attempt, same-level questions and answers.
  Never interpolate page-supplied track text. Do not add files, paths,
  project contents, or environment data to the prompt.
- Keep worked design decisions and interview answers in Coach mode only.
- Lead critiques with the interviewer's verdict reason, low scores and top fixes, in
  plain words with diagrams. Cover every other non-optional point, always by name:
  the learner cannot see `ReviewBrief` point numbers.
- Never let Coach name a gap without filling it, or give a setting without its reason. Coach
  must also test its own answer before giving it. Put rules shared by every scored area in `CoachGuides.FINISH`, not in one topic's guide.
- Every edit Coach suggests names where it goes, using the learner's own whiteboard labels.
- Answers to questions about a reply (`QuestionGuide`) start with the problem and one worked case,
  not definitions. They keep the quoted line's names and add no new advice unless asked.
- Only critiques get the second `CritiqueCheck` request. Never lose a finished draft when
  that check fails, and keep `isCritique` in `coachTopics.ts` matching the Java check.
- Never leave a comparison as homework. Coach explains alternatives the learner may not
  know, covers every one the review names, and commits to keeping or changing the learner's choice.
- Improve a choice an interviewer would accept; do not replace it because a better one exists.
  Put the better one in a separate, optional **Stronger option** that no fix or checklist line
  depends on. After changing `ChoiceGuides`, try real critiques with a valid choice, one that
  cannot meet the scale, and duplicate stores: Coach should keep, replace and cut them in turn.
- Never leave estimates as homework or state a sizing number without its math. Limit them
  to the few that change a decision. Every number in a sum needs a unit, and
  `CritiqueCheck` must keep it.
- Keep Coach biased toward the simplest design that meets the stated requirements. It
  recommends removals before additions, but never cuts a promise the problem or learner
  states, or an ordinary part with a clear job at the stated scale. Count custom logic
  (loops, locks, counters, indexes, tuned settings) as parts, not only boxes.
- Grade overbuilding as a gap at every level, but never pass a design for being short: each
  core promise needs a mechanism. Word gaps as the promise that breaks, not a part to add,
  because Coach builds what the review names. After changing grading rules, grade a simple,
  an overbuilt and a too-thin design before and after, and compare verdicts.
- Keep archived turns out of prompts. Match Coach reviews by attempt and level;
  never include Coach replies or review details in Clarify.
  Clarify scopes requirements without prescribing an architecture.
- Keep `Staff+` as the persisted and bridge ID for **Staff**. Never reuse it
  for **Senior Staff**, which has its own ID, scores and probe history.
  Keep both `StaffCalibration` rubrics aligned with `DesignCatalog.DIMENSIONS`
  and `practiceLevels.ts` self-checks. Company tracks do not change the bar.
- Feedback runs only on an explicit user click. Never trigger it automatically.
- Never store credentials. Authentication belongs to the user's CLI.
- Use the Copilot Java SDK only for `CopilotInterviewer.listModels`, always with
  an explicit `cliPath` (stdio, so the excluded JNA is never needed). Never create
  an SDK session or send learner content through it; feedback stays on the
  restricted `-s` command line above.

## Page Invariants

- Pages load nothing from the network. Bundle every asset, and keep
  `WebAssetHandler` cancelling every off-origin request.
- Never serialize a problem's expectations into `PageState`.
- In ambiguous mode, keep picker summaries, earlier clarifications and
  question ideas out of the opening. Use `promptHtml` until explicit reveal.
  Expanding suggestions must not send a request or replace a typed question.
- Keep **Discuss in Coach** draft-only. Never send automatically, replace
  a learner draft, or use a stale, historical or different-level review.
- Keep questions about a reply on the same tab as that reply, never in another window.
  Only **Explain**, **Ask**, **Explain more simply** and **Try again** send. Keep these
  questions in their own history so they never move, evict or join the Coach conversation.
- Only `MarkdownHtml` output, and SVG that `DiagramHtml` gets from Mermaid, may be
  inserted as HTML. Keep Mermaid in `strict` mode, strip its link targets, and show
  the source when a diagram fails. Keep Coach and Clarify
  quote text and table cells on the escaped inline rendering path. Render
  other model output as plain text.
- Keep `web/src/types.ts` in sync with `PageState` and `PageEvent`.
- Keep tool-window-only styling in `web/src/practice.css`, not in the
  shared editor stylesheet. Derive the clock ruler from `InterviewTimer`'s
  phase boundaries; keep phase text and announcements available without color.

## Build, Test, and Coverage

`../gradle/plugin-classes.gradle` disables IntelliJ bytecode instrumentation.
Keep `@NotNull` for inspections; enforce runtime preconditions explicitly.

Run from `system-design-plugin/` with its own wrapper: `./gradlew test`, then
`./gradlew check` before finishing (delegate full suite runs to a `task`
subagent or pass `--quiet` to keep build logs out of main context). Coverage is
gated at 100% line and 100% branch outside `ui`; never lower it or add
exclusions to pass. Use JUnit 5 with AssertJ, keep test classes package-private,
and do not add JUnit 4 or Hamcrest. Java tests run sequentially unless a class
that shares no global state opts in with `@Execution(CONCURRENT)`; web test files
reuse jsdom workers, so reset any module or window state a test changes, and use
`user.paste` for long text unless keystrokes are what you are testing. Shared plugin dependency versions live in
`../gradle/libs.versions.toml`; update `AGENTS.md` alongside any build or
workflow changes.

## Problem Content Rules

Each problem is `src/main/resources/problems/<id>.json`, with its id listed in
`src/main/resources/problems/index.txt`, included in at least one track under
`src/main/resources/tracks/<id>.json`, and referenced in `relatedProblemIds` of
at least one guide under `src/main/resources/guides/<id>.json`. See "Adding a
problem" in `CODE-MAP.md`.

- Write original problems. Never copy or paraphrase statements, diagrams, or
  solutions from books, courses, interview sites, or company question lists.
- Start each statement with what an interviewer would say aloud: one short paragraph
  about the user and the goal, with no scale, detailed requirements or solution hints.
  It is all a learner sees in ambiguous mode, so also put any fact they need below it.
- Then add `## Requirements` and `## Scale` (or `## Scale and constraints`). State needs,
  not mechanisms: "an older change must never replace a newer one", not "use a lock".
  Titles must not name the solution either. Every expectation must follow from the
  statement or from a question a strong candidate would ask.
- Statements give functional requirements and concrete scale, and use only the
  `MarkdownHtml` subset (`## ` subheadings, paragraphs, `- ` bullets, inline
  code).
- Exactly three hints, ordered from a nudge to a near-answer. Hints must not
  reveal the expectations verbatim.
- At least five expectations, each a specific, checkable point. Expectations are
  interviewer-only and never shown in the UI.
- Every Hard problem must have a **Practice first** entry in `foundations` in
  `web/src/practiceFirst.ts`. Link at least two distinct Easy or Medium problems
  in learning order. For each link, name the specific skill to practice and how
  it applies to the Hard problem (e.g., `rate-limiter` helps learners enforce
  per-tenant token budgets in `llm-inference-gateway`). Do not reveal solutions
  or interviewer-only expectations.
- When adding, renaming, removing, or changing the difficulty of a problem,
  update affected links in the same change. Verify that every Hard problem has
  an entry, every target resolves to an Easy or Medium catalog problem, and
  each concept label is nonblank and still relevant.
- Treat problem files as per-problem data: read only the IDs a task names.
- Tests must not restate problem content; derive checks from the manifests.

## Practice Data Safety

- Keep everything a learner creates outside `build/`. Anything new that sandbox runs
  persist belongs under `DesignWorkspace.sandboxRoot()`.
- Automatic cleanup may remove only recovery snapshots, never an attempt's newest one.
  Deleting diagrams, notes, reviews or chats requires an explicit, confirmed action.
- Never bypass `SandboxPracticeData` in `../gradle/local-sandbox.gradle`, delete `build/` by hand, or run `clean` to fix a
  stale build while a sandbox may be open. Use `--rerun-tasks` instead.

## Repository Hygiene

- Do not commit `.idea/`, `build/`, `web/node_modules/`, or local IDE paths.
- Keep source and test files under about 20 KB.
