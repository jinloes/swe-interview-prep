# System Design Practice Architecture

## Overview

The plugin has four parts:

- a bundled, read-only catalog of problems, domain and company tracks, and concept guides;
- a durable attempt workspace in the IDE configuration directory;
- two React pages served to JCEF from the plugin jar: the tool window and the
  Excalidraw diagram editor (with preloaded offline system-design stencils);
- a level-calibrated interviewer (`Mid-Level`, `Senior`, `Staff`, `Senior Staff`) that grades
  initial designs and interactive follow-up probe rounds through the user's
  Copilot CLI.

It depends only on `com.intellij.modules.platform` and
`com.intellij.modules.jcef`, and shares no code with `coding-plugin`. Small
helpers (`OwnedDirectory`, `MarkdownHtml`) were copied deliberately.

## Layers

| Package | Responsibility | IDE dependencies |
|---|---|---|
| `catalog` | Loads and validates `problems/`, `tracks/`, `guides/`, and the delivery-framework notes template | None |
| `platform` | Symlink-safe owned-directory creation, writes, and deletion | None |
| `workspace` | Attempt creation, symlink-safe deletion, lookup, ownership checks, fingerprints, feedback files | `PathManager` for the default root only |
| `state` | `DesignProgress` persistent state: selections, custom attempt labels, creation timestamps, hints, target level, best verdicts, dimension scores, change listeners, settings | Application service |
| `interview` | Spatial `DiagramLabels` attachment, `DiagramSummary`, level-calibrated and follow-up prompt, feedback schema, Copilot CLI process, model list | Process handler, `EnvironmentUtil`; Copilot Java SDK |
| `web` | Page contract: asset URL mapping, page events, state JSON, `ToolWindowView` assembly, and `DesignSession` off-EDT state/review coordinator | None |
| `ui` | Tool window, thin `DesignController` IDE/JCEF adapter, JCEF pages, diagram `FileEditor`, settings dialog | Full IDE |

Everything outside `ui` is unit tested with the Java coverage gate, and `web/`
is tested with Vitest (`webTest`). `ui` needs a live IDE and JCEF and is
verified manually with `runLocalIde` or `runIde`.

## Problems, tracks, guides, and attempts

`practiceFirst.ts` maps Hard problem IDs to ordered Easy/Medium prerequisites and
concepts. Links use the full catalog and the ordinary `selectProblem` event;
the return link is local to the current practice detour.

Problems are ordered by `problems/index.txt`. Each problem has an id, title,
difficulty, summary, statement, exactly three hints, and at least five
interviewer-only expectations, and belongs to one or more tracks in
`tracks/`. Concept guides in `guides/` teach interview delivery, estimation
shortcuts, and core distributed-systems patterns inside the tool window.
Expectations are sent to the interviewer only; `PageState` never serializes
them, and feedback paraphrases missed expectations as topic-level gaps rather
than quoting them verbatim.

The two Gradle sandbox launchers set `system.design.practice.sandbox=true`.
This replaces `<config>` with `~/.swe-interview-prep/sandbox` for attempts, and makes
`DesignProgress` mirror its state to `progress.json` there through `ProgressFile`. After the
IDE loads its own XML, an existing `progress.json` wins; otherwise it is created from that
XML. Malformed files are set aside and unreadable ones are never overwritten.
`PracticeStorage` trims snapshots by age and total size at most daily, keeping each
attempt's newest. `SandboxPracticeData` in
`../gradle/local-sandbox.gradle` protects `clean` and `cleanSandbox`.
Each attempt owns up to 60 timestamped `snapshots/*.excalidraw` files. Successful
saves checkpoint changed scenes at least 60 seconds apart. Recovery validates a
listed snapshot and creates a separate attempt, never replacing the open scene.

An attempt is `<config>/system-design-practice/attempts/<problem>/<attempt>/` with
`design.excalidraw`, `notes.md`, and `feedback/`. Attempt IDs are random; users
may rename attempts (stored in `DesignProgress`) or delete owned attempts
(closing open tabs and verifying no entry in the attempt tree is a symlink
before removal). Every read, write, and delete checks that the attempt directory
is owned (no symlinks, real path inside the attempts root). `ownerOfDiagram` is
the only way a file is recognized as an attempt diagram, so the Excalidraw
editor never opens other `.excalidraw` files.

The fingerprint is a SHA-256 over the workspace revision, the problem id, and the
notes and diagram bytes. Stored feedback records the fingerprint it graded;
prompt preparation captures each file once and derives immutable text and the
revision-1 fingerprint from those exact raw bytes. Later saves cannot change a
prepared review's provenance. Feedback is stale when the current fingerprint differs. The diagram editor writes
only when elements or files change, so panning or zooming does not make feedback
stale.

## Pages

Both pages are built by Vite from `web/` into `build/web/` and packaged under
`/web` in the jar. JCEF loads them from the private origin
`https://system-design.invalid/`. `WebAssetHandler` serves only safe paths with known
extensions that exist in the jar and cancels every other request, including CDN
and off-origin URLs. Main-frame navigation away from the origin and all popups are
cancelled; an explicit click on an http(s) link opens the system browser instead.
Excalidraw's fonts and 10 system-design architecture stencils are bundled
locally, and `EXCALIDRAW_ASSET_PATH` points at the origin. Excalidraw's help,
social, and remote library-browsing links are hidden while the local stencil
drawer remains available.

`BrowserPage` retains a Swing host and checks visible `BrowserSurface` instances
every two seconds. `displayRecovery.ts` compares physical viewport dimensions
with Swing bounds, allowing four pixels of rounding. `PaintedFrame` wraps the
render handler to compare the last painted frame too, because Chromium can report
the new display's metrics while the IDE still shows a frame drawn at the old scale.
A mismatch first triggers a screen refresh, then a browser replacement if it persists.
On a native wake notification both pages also renew their backing surfaces
after two stable samples, since Chromium can report correct dimensions while
painting a stale buffer. Replacement requires a responsive page and a clean
editor save tracker or draft-free tool window; it reuses the normal ready/load
path. While unsaved work blocks replacing a mismatched page, every check refreshes it.
`RecoverySchedule` pauses checks for a minute after replacement. Another wake ends
the pause, and so does a display change after two seconds, since a wake replacement
can run before the window returns to its external screen. The IDE applies a new screen
scale one second after a display change, so `BrowserSurface` resyncs again after 1.5 s.

The tool window page renders from `PageState.View` and applies a `16px` root
font-size floor (`max(16, round(fontSize + 2))`) so Mantine's `rem` scale stays
readable against compact IDE label fonts. The tool window uses Mantine and
`practice.css` with `practiceTheme.ts` deriving contrast-checked colors and
opaque badge and feedback fills from the IDE theme. The clock ruler uses
the current timer's phase boundaries and elapsed wall time; it neither
controls progression nor requests feedback.
Attempt management and readiness follow the tabbed workspace in reading order.
`App` owns prompt mode for the lifetime of the tool-window page. Ambiguous
mode hides picker summaries and renders `promptHtml` rather than `statementHtml`
until reveal. This is a presentation choice, not a change to serialized data.
Clarify uses the existing problem-scoped history, separating earlier exchanges
from new replies in the opening and retaining typed drafts on cancellation or error.
`DesignSession` in `web`
coordinates problem/attempt selection, chronological attempt ordering (preferring
`DesignProgress` creation timestamps over filesystem `creationTime`), lazy
backfill of missing dimension scores across all attempts of the opened problem,
same-level probe history and off-EDT review recording. `LevelReadiness`
indexes saved scores by attempt and level, refreshing when `lastReviewedAt`
changes. Untagged reviews use the original Senior default. The latest score
per attempt supports comparison; the best verdict per problem (then highest
score total and newest timestamp) drives status and readiness independently of
the mixed-level legacy counters and the visible review history limit.
`ToolWindowView` aggregates per-dimension readiness averages (`DimensionSummary`,
rounded to 1 decimal place) mapped to concept guides, and `DesignController` in
`ui` adapts EDT/VFS/JCEF callbacks and cross-project `DesignProgress`
subscriptions.
Java serializes `PageState.View` with `PageState.toJson` and calls
`window.designRender(state)`. The page sends events through `window.designSend`,
which `PageEvent.parse` validates. A VFS listener on the attempts root and a
`DesignProgress` listener re-render so open projects stay synchronized.

Questions about a Coach reply stay on the Coach tab. `coachQuestions.ts` finds the
explainable lines of a rendered reply, quotes the chosen one above the question and
groups later questions by that quote; stored questions need no other anchor.
`AnnotatedReply` marks asked lines and, below 60rem, portals each answer into a slot
after its line. A question whose line is no longer shown is listed separately.
`SideQuestions` holds the running, failed or stopped question, so it survives a page
replacement until it is answered, replaced or dismissed.

The plugin injects `window.designSend` after each page load and then fires a
`designbridge` window event. The diagram editor page posts `ready` once that bridge
exists, receives `designLoad(scene, dark)`, and
posts sequenced whole-scene `save` (`{type, seq, scene}`) messages debounced by
300 ms. `PageEvent.parseEditor` rejects scenes over 10 MiB or that are not
Excalidraw JSON while preserving any extractable `seq`; `DiagramEditor`
re-checks ownership, ignores superseded sequences, and compares persisted bytes
against a defensively owned load/last-successful-save baseline before replacement
in the same VFS WriteAction. Only successful writes advance the baseline. A
conflicting editor must copy its unsaved scene before reopening; there is no
automatic merge or reload. The editor
reports the result with `designSaveResult(seq, error)`. A failed save keeps the
scene dirty and shows a banner. `designFlush(seq)` saves immediately and posts a
sequenced `flushed` (`{type, seq}`) message; once `ready` has arrived, the IDE
flushes, bounded to 2 seconds, before a diagram tab closes, before app exit, and
before feedback.

## Interviewer flow

1. Save all documents and flush open diagram editors for the attempt; if a flush
   times out or an open diagram has an unresolved save error, abort before
   invoking the CLI so stale disk content is never graded.
2. In a cancellable background task: capture notes and diagram once, fingerprint
   those exact bytes, and
   build a text `DiagramSummary`. Before applying the 500-element limit,
   `DiagramLabels` attaches standalone `T`-tool text positioned inside unlabeled
   shapes in the same frame and redirects arrows bound to those text elements to
   the host shape; `DiagramSummary` then formats labeled shapes (with duplicate
   disambiguation), remaining standalone text, directional and undirected
   connections, and frames as sections.
3. `InterviewPrompt` embeds the statement, target candidate level, rubric,
   expectations, notes, diagram summary, and—on
   an interactive follow-up round—the first question from each relevant review
   and answers back to the latest initial round within visible history. A
   matching track ID selects a bundled rubric focus, never arbitrary page text.
   At every level, overbuilding is a gap and so is a core promise with no mechanism;
   gaps name the promise that breaks, not a part to add.
   Each level gets only its own verdict examples. The UI and prompts display
   the persisted `Staff+` ID as `Staff`; `Senior Staff` has a separate ID and
   evaluates cross-team contracts, independent adoption and evolution.
   Coach uses the latest parsed structured review for that attempt and level,
   flagging changed input by fingerprint. `ReviewBrief` leads with the verdict, scores
   below target and the interviewer's top fixes, then numbers every gap by severity and
   lowest score. Critiques are organized around those fixes and must cover every other
   non-optional point in a table. Between the two, Coach works out the estimates that
   change the design and compares the central choice with
   realistic alternatives. Coach history is attempt-scoped;
   legacy and pre-attempt messages remain problem-scoped. New chat and accepted
   Coach shortcuts (`askFreshCoach`, unlike typed `askCoach` follow-ups) mark
   previous Coach turns archived within the bounded history, excluding them
   from prompts. Clarify receives neither Coach turns nor review details. Only the grader gets
   the seven dimension-specific score anchors and verdict rules. It distinguishes
   missing evidence from a demonstrated violation and credits justified corrections.
   Learner content is fenced with markers that
   are stripped from the content and bounded to 40,000 characters per section.
4. `CopilotInterviewer` runs the CLI and parses the JSON reply. Invalid output is
   kept as a raw fallback (at most 64 KiB) rather than discarded. `InterviewFeedback`
   normalizes Unicode dashes in dimension names before validation and retries
   saved raw replies on read without modifying the stored record.
5. `DesignSession.recordCompletedReview` saves the feedback, fingerprint, model,
   target level, round (`initial` or `follow-up`), optional follow-up answers,
   and time under `feedback/` (up to 20 reviews per attempt are surfaced
   newest-first in the tool window), and records the problem's monotonic best
   verdict and strongest-verdict dimension scores (paired with `scoresVerdict`)
   in `DesignProgress` on the background worker thread so completion survives
   tool-window disposal.

The tool window selects the first Blocker, then Important, then an untagged
gap below 3/4 for older reviews. Next steps retain the interviewer's ordering.
Discussion drafts quote the current gap locally and only use the existing
`askCoach` event on submission. A failed request leaves the draft available.

`CoachPrompt` uses the current question to focus a follow-up on a prior point.
For design decisions it asks for a worked example before and after the change,
failure behavior, the cost of the recommendation, and when to prefer an
alternative. `CoachGuides.FINISH` applies to every reply: fill each gap it names, say where on
the whiteboard each edit goes, give the reason for each setting, supply finished content for whichever scored area is weak,
and test the answer against repeats, crashes and new traffic before replying.
`ChoiceGuides.KEEP` separates "a better option exists" from "yours fails". After duplicates are cut, a
choice that keeps every stated promise when used well stays in every fix, and Coach adds the keys, cost and
defense it lacks. A better one appears once, as an optional **Stronger option**. Coach replaces a choice only
if it still breaks a promise or needs a hand-written distributed system around it.
`ChoiceGuides.ALTERNATIVES` assumes the learner does not know the other
options: Coach explains each one, compares them in a table and commits to keeping or changing theirs.
`CoachGuides.SIMPLICITY` makes Coach look for parts to remove or merge before it adds
any, keep stated promises and ordinary parts with a clear job, and say when a design is
already simple. It counts custom logic as a part and takes the first fix that works: remove, use
a built-in feature, add one ordinary part, then custom logic. `CoachGuides.ESTIMATES` makes Coach check the learner's sums, show the math with a unit on every number
for the few numbers that drive a decision, and say what each one decides. It explains in everyday words first and defines technical terms on first
use. Its diagram guide asks for small Mermaid diagrams with runtime groups or
owner labels, a caption explaining ownership, and explicit assumptions when
placement is unclear. On request or when a recommendation changes placement or
data flow, Coach is prompted to trace the affected path in a top-down flowchart,
including unchanged steps and any return path or fan-out. In a critique this
serves as the fixed diagram, preserving the critique guide's section order.
Clarify remains limited to requirements and constraints and gets none of these guides.

`CoachPrompt.Mode.QUESTION` answers questions about a reply using `QuestionGuide`. An unclear
line, quoted or pasted, is retold as one short story: the problem, that problem happening once, what
the line adds, and what goes wrong without it. The answer keeps the line's own names and
stops there, with no new advice or interview lines unless asked. Asked whether a choice would be
accepted, it says yes or no, then how to defend it. It also gets
the diagram guide but not the finish, critique, simplicity, choice, estimates or alternatives guides. Its prompt includes the active Coach
conversation, clarifications, review and earlier questions. These are stored under a
separate `questions:` history key with the same 20-message limit, so they never evict
Coach messages, and are never sent with Coach or Clarify requests. New and cleared
chats archive or delete them together. `CoachRequests` runs all three modes one at a
time and keeps question errors apart from Coach errors.

`CritiqueCheck` sends a critique through a second, equally restricted CLI request that
corrects sums, contradictions, unexplained settings, needless custom logic, needless swaps of the learner's choices and edits with no location. Long replies pick up such errors
even when the prompt warns against them. The draft is kept, with a note, if the check
fails or changes the number of sections or code blocks. Cancelling either request saves
nothing. Each request has its own timeout. Other Coach replies are sent once.

## Privacy and security boundary

Coach and clarification requests include bounded conversation and attempt context
on explicit submission, including the post-review reference design shortcut.
Feedback happens only on an
explicit **Get feedback** or **Submit follow-up answers** click and sends only the problem,
target level, rubric, expectations, notes, diagram summary, and optional follow-up Q&A, through
the user's own installed and authenticated Copilot CLI. The plugin stores no credentials. Listing
models (see below) also contacts GitHub through the CLI but carries no learner content.

The CLI must never act on the machine. It runs with every tool disabled: the
argument list is fixed (`-s`, `--no-custom-instructions`, `--disable-builtin-mcps`,
`--available-tools` set to a non-existent tool, `--no-ask-user`, `--no-auto-update`, and an optional
`--model`; never an allow flag), the prompt goes
through standard input, and the working directory is a fresh empty owned
directory that is deleted afterwards (abandoned ones are cleaned up on the next
run). Output is capped at 512 KiB; the process is killed on cancel, timeout, or
overflow. Only one request runs at a time.

## Model list

The settings dialog fills its Model dropdown with
`CopilotInterviewer.listModels`, which uses the Copilot Java SDK
(`com.microsoft:copilot-sdk`, bundled with its Jackson jars). JNA is excluded:
it serves only the SDK's in-process mode, and an explicit `cliPath` always selects
stdio. The SDK launches `<cli> --no-custom-instructions --disable-builtin-mcps
--server --no-auto-update --log-level info --stdio` in a fresh owned run
directory, with the IDE's shell environment (`EnvironmentUtil`). The plugin calls
only `start()` and `listModels()`, so the traffic is `connect`, `models.list`, and
`runtime.shutdown`; the CLI also writes its process log. No session is created
and no learner content is sent. Calls are bounded to 20 seconds and poll a cancel
check; cancel or timeout force-stops the client (waiting up to 35 seconds for an
in-flight handshake). `CopilotModels` keeps enabled models with plain IDs, drops
duplicates, and caps the list at 200. The dialog runs each load on a pooled
thread, cancels it when a newer load starts or the dialog closes, and applies
only the latest result, keeping whatever model text is already typed.

The pages load no network resources and never see expectations. `MarkdownHtml`
escapes statements, hints, guides, and Coach and Clarify replies before the page
inserts them as HTML. It recognizes blockquotes and pipe tables before joining
paragraph lines. Other model output is rendered as plain text.

`MarkdownHtml` marks escaped `mermaid` fences with `data-diagram`. In Coach replies,
`DiagramHtml` passes that text to the bundled Mermaid library, loaded on first use in
strict mode, and inserts the SVG it returns with link targets removed. It redraws when
the IDE palette changes. A diagram that fails to parse stays visible as text.
