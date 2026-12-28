# System Design Practice Code Map

Package root: `src/main/java/com/jinloes/system_design_plugin/`.

## Packages

| Package | Key classes |
|---|---|
| `catalog` | `DesignCatalog` (problem order from `problems/index.txt`, `LEVELS`, rubric `DIMENSIONS`, `VERDICTS`, `HINT_COUNT`, manifest validation, notes template), `TrackCatalog` (domain/company tracks and problem-to-track index), `TrackRecency` (optional per-track Green/Yellow/Red recency ratings from `~/.system-design-plugin/recency/<id>.json` or bundled `/recency/<id>.json`), `GuideCatalog` (concept and delivery guides) |
| `workspace` | `DesignWorkspace` (attempts, symlink-safe `delete` via `plugin-common`'s `OwnedDirectory`, `ownerOfDiagram`, `isAttemptsPath`, immutable `ReviewInput` capture with legacy-byte fingerprint and staleness, feedback history) |
| `state` | `DesignProgress` (persistent selections, custom attempt labels, creation timestamps, hints, target level, monotonic best verdicts, strongest-verdict per-problem dimension scores paired with `scoresVerdict`, change subscriptions, interviewer settings) |
| `interview` | `DiagramLabels` (spatial `T`-tool label attachment and arrow redirection), `DiagramSummary`, `InterviewPrompt` (level calibration and follow-up probe fencing), `CoachPrompt` (Hello Interview–style technique/tradeoff coaching prompt with fenced learner context), `CoachGuides` (its fixed finish-the-work, critique, simplicity, estimates and diagram rules), `ChoiceGuides` (when to keep the learner's technology, and how to compare alternatives), `QuestionGuide` (role and answer format for questions about a reply), `CritiqueCheck` (second request that corrects a critique, keeping the draft on failure), `ReviewBrief` (review agenda for Coach: low scores and top fixes, then numbered points by severity), `InterviewFeedback` (schema, parsing, raw review recovery on read, stored round/level/follow-up metadata), `CopilotInterviewer` (CLI process; uses `plugin-common`'s `CopilotModels`) |
| `web` | `WebAssets` (private origin and URL mapping), `PageEvent` (tool-window events and sequenced editor messages), `PageState` (tool-window JSON, tracks, guides, dimension readiness summary, and review history), `ToolWindowView` (builds `PageState.View` and `DimensionSummary`), `SideQuestions` (separate history and status for questions about a Coach reply), `DesignSession` (testable off-EDT attempt, timestamp, backfill, follow-up lookup, and captured-input review-recording coordinator), `DiagramSaveGuard` (raw-byte load/last-successful-save baseline), `MarkdownHtml` |
| `ui` | `DesignToolWindowFactory`, `DesignController` (thin EDT/VFS/JCEF adapter over `DesignSession`), `CoachRequests` (background Coach, clarify and side-question requests), `BrowserPage` and `WebAssetHandler` (JCEF page and request filter), `DiagramEditorProvider` and `DiagramEditor`, `InterviewerSettingsDialog`, `IdeTheme` |

`ui/BrowserPage` hosts replaceable `BrowserSurface` instances. Both pages use
`web/src/displayRecovery.ts` to detect stale dimensions and gate wake recovery.
`web/PaintedFrame` reports the last painted frame size and `web/RecoverySchedule`
times the checks; both are pure logic, tested without a browser.

`web/LevelReadiness` projects the best problem scores and latest attempt scores
at the selected level. `App.tsx` matches weak dimensions to guide-linked problems;
`FeedbackView.tsx` displays severity, next steps, comparisons and one probe at
a time. `CoachView.tsx` offers reference designs after a parsed review.
Coach shortcuts start a fresh chat via `askFreshCoach`; a typed question uses
`askCoach` before the first reply and `askQuestion` after it.

Resources: `src/main/resources/problems/index.txt`, `problems/<id>.json`,
`tracks/index.txt`, `tracks/<id>.json`, `recency/<trackId>.json`,
`guides/index.txt`, `guides/<id>.json`,
`notes-template.md`, and `META-INF/plugin.xml`.

`interview/StaffCalibration` supplies distinct Staff and Senior Staff scopes to
`InterviewPrompt` and `CoachPrompt`, and scoring anchors to `InterviewPrompt` only.
`DesignCatalog.levelLabel` and `practiceLevels.ts` map the legacy `Staff+` ID
to Staff. `practiceLevels.ts` also holds the pre-review checklists.

## Web pages

`web/` is a Vite + React + Mantine project with two entry points:

- `src/practiceFirst.ts` (Hard problem learning paths and concept labels).
- `index.html` / `src/main.tsx` / `src/App.tsx` (`ProblemView.tsx`,
  `ClarifyPanel.tsx`, `FeedbackView.tsx`, `CoachView.tsx`, `GuideView.tsx`,
  `InterviewTimer.tsx`, `ReadinessPanel.tsx`) — the tool window with a 16px root
  font floor, readiness footer with collapsible per-dimension scores,
  `Surprise me` random problem action, and an auto-collapsing problem picker
  (search/track/difficulty/status (`Needs retry`) filters with
  one-step `Reset filters`), 12 concept guides with contextual problem links,
  and a tabbed problem workspace (`Problem` / `Hints` / `Feedback` / `Coach`)
  under the problem title, segmented 45-minute clock with polite live-region
  announcements, and attempt/feedback action bar (with `App` sharing prompt
  mode across the picker and `ProblemView`, `ClarifyPanel` managing question
  drafts, optional shortcuts and earlier answers on the `Problem` tab,
  level-calibrated 5-point pre-review checklist, attempt rename/delete, visible
  disabled-control explanations, review-over-review score deltas, live review
  status announcements, interactive follow-up probe input, and an
  always-available System Design Coach with quick-start prompts, per-attempt
  history and a read-only archive). `DesignSession` selects the matching structured
  review and active messages. `reviewGap.ts` selects the highlighted review gap and
  builds the bounded editable question shared by Feedback and Coach.
  `coachTopics.quickPrompts` supplies the estimates, tradeoff and critique
  questions; `ReviewBrief` turns the latest review into top fixes and numbered points, and
  `CoachPrompt.build` with `CoachGuides` and `ChoiceGuides` sets the teaching style, critique layout, simplicity, choice, estimates, alternatives and diagram rules for
  shortcuts and freeform questions. `DiagramHtml.tsx` draws Mermaid blocks in Coach replies. `coachQuestions.ts` (passages and threads),
  `AnnotatedReply.tsx` (choosing lines) and `QuestionThread.tsx` (answers) handle questions about a reply. `DesignSession` renders assistant
  turns with `MarkdownHtml`; `src/page.css` styles tables and blockquotes
  in both Coach and Clarify. `src/practice.css` is loaded only by the tool
  window and controls responsive layout, typography, focus and the phase ruler.
  `src/practiceTheme.ts` supplies the IDE palette and feedback colors.
  `src/types.ts` mirrors `PageState` and `PageEvent`; change them together.
- `editor.html` / `src/editor/main.tsx` / `src/editor/saveTracker.ts` /
  `src/editor/stencils.ts` — the Excalidraw editor with preloaded offline
  system-design stencils, live autosave status indicator (`Saving…` / `All
  changes saved`), and its `designLoad`, `designFlush(seq)`,
  `designSaveResult(seq, error)`, and `designTheme` bridge.

The Gradle `webUi` task runs `npm run build` with Gradle-managed Node into
`build/web/`, which `processResources` copies to `/web` in the jar, and
`webTest` runs the Vitest frontend unit suite (`App.test.tsx`, `CoachView.test.tsx`, `DiagramHtml.test.tsx`, `CoachQuestions.test.tsx`,
`InterviewTimer.test.tsx`, `ReadinessPanel.test.tsx`, `saveTracker.test.ts`,
`editor/main.test.tsx`). Any new file type the build emits must have its
extension added to `WebAssets`, and file names must match its safe-path pattern.
For page-only work, run `npm run dev` in `web/`; `src/sample.ts` provides sample
state.

## Commands

Run from `system-design-plugin/` (or from the repository root as `./gradlew :system-design-plugin:<task>` via the composite build, with the shared root `.run/` sandbox configuration):

```bash
./gradlew test                     # Java unit tests (also builds the web pages)
./gradlew test -x webUi            # Java unit tests without the web build
./gradlew webTest                  # Vitest frontend unit tests
./gradlew check                    # Java tests, Vitest suite, and coverage gate
./gradlew buildPlugin verifyPlugin
./gradlew runLocalIde              # sandbox IDE on newest locally installed IntelliJ build
./gradlew runIde                   # sandbox IDE on pinned target platform
./gradlew generateIdeRunConfig     # write .idea/runConfigurations/Run_Sandbox_IDE.xml (also runs on IDE sync)
```

Set `idePath` in a local, uncommitted Gradle properties file to build against a
local IDE installation instead of downloading one. Shared plugin dependency and
toolchain versions live in `../gradle/libs.versions.toml`. `gradle.properties` enables
the Gradle configuration cache, build cache, parallel execution, and skips the
IntelliJ plugin self-update network check. `buildSearchableOptions` is disabled
because the plugin registers no IDE Settings configurables, `npmInstall` uses
`fastNpmInstall`, and `webUi` and `test` normalize path inputs so both cache
cleanly across `clean` builds. `runLocalIde` and `generateIdeRunConfig` live in the shared root `../gradle/local-sandbox.gradle`.
`DesignWorkspace` keeps attempts and rolling diagram snapshots outside `build/`
under `~/.swe-interview-prep/sandbox/system-design-practice/attempts/` for both launchers.
`ProgressFile` keeps chats and progress in `progress.json` beside them, and `PracticeStorage`
reports use and trims snapshots (`ui/StorageDialog` is the **Storage** button). Use
`./gradlew cleanSandbox` to reclaim sandbox IDE space.
Plugin sandboxes (`build/sandbox`) and the default sandbox workspace
(`build/sandbox-workspace`) live under `build/`, while `.intellijPlatform/`
retains cached IDE/platform artifacts across `clean` builds. Forked IDE and test
JVMs set `winp.folder.preferred` to `build/winp` so `winp` never extracts native
helpers into Gradle's immutable platform transform cache on Windows.

## Coverage

`../gradle/plugin-classes.gradle` points JaCoCo at `sourceSets.main.output.classesDirs`, the same unmodified classes packaged in the sandbox.

`check` enforces 100% line and 100% branch coverage on everything except
`com/jinloes/system_design_plugin/ui/**`. `ui` is excluded because every class
there needs a live IDE, the EDT, or JCEF (browser pages, file editors, dialogs,
tool windows). Keep logic out of `ui`: anything testable belongs in `web`,
`interview`, `workspace`, `state`, `catalog`, or `platform`. The minimums are a
ratchet; never lower them or add exclusions to land a change.

## Tests

Tests mirror the main packages under `src/test/java/`. `FakeCopilotCli` stands in
for the CLI; `CopilotInterviewerTest` checks the exact argument list and that no
allow flag is present. `PageStateTest` checks that expectations are never
serialized. Catalog tests derive expectations from the manifests rather than
restating problem content.

## Adding a problem

1. Choose a lowercase kebab-case id, add it to `src/main/resources/problems/index.txt`
   at the position the tool window should list it, and include it in the
   appropriate track manifest under `src/main/resources/tracks/<track>.json` and
   at least one concept guide's `relatedProblemIds` under
   `src/main/resources/guides/<guide>.json`. For Microsoft, also update
   `src/main/resources/recency/microsoft.json` so every track problem has
   a rating. Catalog tests check the bundle independently of local overrides.
2. Create `src/main/resources/problems/<id>.json`:

   ```json
   {
     "id": "<id>",
     "title": "…",
     "difficulty": "Easy | Medium | Hard",
     "summary": "One sentence.",
     "statement": "What the interviewer says, then ## Requirements and ## Scale (MarkdownHtml subset).",
     "hints": ["…", "…", "…"],
     "expectations": ["at least five interviewer-only points"]
   }
   ```

3. Exactly three hints, from a nudge to a near-answer. At least five
   expectations, each a concrete point a strong answer covers.
4. For Hard problems, add the **Practice first** links and supporting concepts
   in `web/src/practiceFirst.ts` as required by `AGENTS.md`.
5. Run `./gradlew test --tests "com.jinloes.system_design_plugin.catalog.*"`.
   Follow the content rules in `AGENTS.md`.
