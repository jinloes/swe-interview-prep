# System Design Practice

A standalone JetBrains plugin for practicing system design interviews. Pick an
original problem, sketch your design in an embedded Excalidraw editor, write
requirements, estimates, and APIs in `notes.md`, and on request get
interviewer-style feedback from GitHub Copilot through your own Copilot CLI.

The plugin depends only on the IntelliJ Platform and the bundled JCEF plugin, so
it runs in any JetBrains IDE (2026.2+) that has the embedded browser.

## Install and run

Requires JDK 25 (the Gradle toolchain); point `JAVA_HOME` at it or put its `java`
on `PATH`. Open the repository root in IntelliJ IDEA (using the shared **System
Design Sandbox (runLocalIde)** run configuration in `.run/`) or run from
`system-design-plugin/` (or from root with `:system-design-plugin:<task>`):

```bash
./gradlew runLocalIde   # start a sandbox IDE using the newest installed IntelliJ build
./gradlew runIde        # start a sandbox IDE using the pinned target platform
./gradlew buildPlugin   # build/distributions/system-design-plugin-1.0-SNAPSHOT.zip
```

Install the zip with **Settings | Plugins | ⚙ | Install Plugin from Disk**. The
build needs network access once to download Node.js and the npm packages for
the web pages.

## Workflow

1. Open the **System Design** tool window, browse the **Guides** tab for
   [study guides](src/main/resources/guides/index.txt), check
   your **Rubric readiness** averages across dimensions, or filter **Problems**
   by keyword, domain or company track, difficulty, and status (including `Needs retry`),
   use **Surprise me** for a random cold prompt, and set your **Target level**
   (`Mid-Level`, `Senior`, or `Staff+`).
   Select **Agentic System Design** to practice original scenarios covering the
   [Hello Interview agentic design topics](https://www.hellointerview.com/learn/agentic-system-design/in-a-hurry/introduction).
   The matching guide covers tool use, approval, recovery, and evaluation.
   [Company tracks](src/main/resources/tracks/index.txt) group existing problems
   by product themes, not reported interview questions. The active track guides
   examples and probes for matching problems without changing the grading bar.
   For **Microsoft**, sort by **Most recent** to see higher-priority patterns
   first. The [ratings](src/main/resources/recency/microsoft.json) reflect
   public reports on [Azure storage and configuration](https://leetcode.com/discuss/post/8300781/)
   and [monitoring](https://leetcode.com/discuss/post/7523946/interview-experience-microsoft-sde-2-by-0562r/),
   plus a [general design guide](https://www.coditioning.com/blog/405/microsoft-swe-system-design-interview).
   These are study priorities, not interview probabilities. A lower rating
   can mean little public evidence for a specialized role such as CoreAI.
   Readiness, passing counts, and status filters use the best parsed review per
   problem at the selected level. Older reviews without a level count as Senior.
   **Next** suggests a filtered problem related to a dimension below 3/4.
2. Switch to **Ambiguous prompt** mode if you want to practice gathering
   requirements and scale assumptions before revealing the full specification, or
   jump to **Related guides** for the selected problem. Click **New attempt**
   (and optionally start the wall-clock **45-minute paced timer**). The plugin
   creates an attempt and opens its `design.excalidraw` diagram (preloaded with
   offline system-design stencils in the Library drawer) and its
   delivery-framework `notes.md`. Attempts persist across restarts and projects
   and can be renamed or deleted.
3. Reveal up to three hints, one at a time, and run through the level-calibrated
   **Pre-review self-check** before grading.
4. Click **Get feedback**. Open diagrams are saved first; the interviewer grades
   against your selected target level and returns a verdict (`Strong hire` to
   `No hire`), a 1–4 score with strengths, gaps, review-over-review score
   deltas, and targeted **Study guide** links for each rubric dimension,
   a follow-up question, and missed expectations. The interviewer uses a
   45-minute budget and level-specific verdict examples. It distinguishes
   **Blocker**, **Important**, and **Optional** gaps and suggests a **Path to
   Hire** or stretch goals. A comparison with the preceding scored attempt at
   that level shows which dimensions moved above or below the 3/4 bar.
   Notes and diagram text are captured once per submission; the stored review
   fingerprint identifies exactly those captured bytes, even if you edit later.
5. Answer one question at a time in the **Interactive
   follow-up round** box (optionally updating your diagram or notes first) and
   click **Submit follow-up answers** for a probed debrief. Earlier reviews on
   the same attempt remain available from the review history selector. Each
   probe builds on recent answers at that level. Request fresh feedback to restart.
6. After a parsed review, use **Coach → Compare two reference designs** to
   request two alternatives and their tradeoffs. These are generated on demand,
   not official solutions.

If another project/editor saves the same diagram first, your stale scene is not
allowed to overwrite it. The save-conflict banner keeps your local scene dirty:
copy it before reopening the diagram. Feedback waits until save errors are
resolved; the plugin does not silently reload or merge conflicting scenes.

After system wake or persistent display clipping, allow a few seconds for the
diagram and tool window to refresh. Recovery can reset the canvas view, undo
history, filters and timer. It waits while diagram edits are unsaved, a save
error is present, or the pane has an active text draft.

The rubric dimensions are: Requirements and scope, Capacity estimates, API and
data model, High-level architecture, Deep dives and scalability, Reliability and
tradeoffs, and Communication.

## Copilot CLI setup

Feedback uses the [GitHub Copilot CLI](https://docs.github.com/copilot) with
your own subscription:

```bash
npm install -g @github/copilot
copilot          # sign in once
```

Use **Interviewer settings** in the tool window to set the CLI path (empty means
`copilot` on `PATH`), an optional model, and the timeout (30–1800 seconds).

The **Model** field is a dropdown of the models your account can use. The plugin
asks the CLI for them, through the bundled
[Copilot Java SDK](https://github.com/microsoft/copilot-sdk), when the dialog
opens, when the CLI path changes, and when you click **Refresh**. The status
line shows the model count or why listing failed. You can still type any model
ID; leave it empty for the CLI default.

## Privacy

Reviews, follow-ups, Coach, and clarification requests require explicit action.
Reviews send the problem, level, rubric (including track focus), interviewer
expectations, your notes, and a text summary of your diagram (labels and
connections, not the image) through your installed and signed-in Copilot CLI.
Follow-ups include recent questions and answers for this attempt and level.
Coach requests can include your question, problem, target level, notes, diagram
summary, latest feedback summary, and prior conversation.
The CLI runs with every tool disabled, in an empty temporary directory, so it
cannot read files, run commands, or browse. The plugin stores no tokens, and its
pages load nothing from the network.

Opening **Interviewer settings** also starts the CLI in server mode, in an empty
temporary directory, to list models. That exchange is only the SDK handshake
(`connect`), `models.list`, and `runtime.shutdown`; it carries none of your
work. The CLI asks GitHub for your account's models and may write its usual
process log. Closing the dialog stops the CLI; one that hangs before the
handshake can take up to 35 seconds to stop.

## Storage

When you reopen saved raw feedback, the plugin retries parsing locally, including
reviews with typographic dashes in rubric names. This never rewrites the original
file or requests another review. Invalid replies remain visible as plain text.

Attempts live under `<IDE config>/system-design-practice/attempts/<problem>/<attempt>/`
with `design.excalidraw`, `notes.md`, and `feedback/<timestamp>.json`. Progress
(selected attempt, custom labels and creation timestamps, hints, best verdict,
and strongest-verdict per-problem dimension scores) and interviewer settings are
stored in `system-design-practice.xml` in the IDE options directory and are not
synced.

## Limitations

- JCEF is required. If the IDE runtime has no JCEF, or the bundled JCEF plugin
  is disabled, the tool window shows a "requires JCEF" message.
- Images in diagrams are not graded, and a scene over 10 MiB is not saved.
- Only one feedback request runs at a time.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the design,
[CODE-MAP.md](CODE-MAP.md) for the code layout, and
[../system-design/README.md](../system-design/README.md) for the companion
pattern study guide, worked post-attempt case studies, runnable Java reference
implementations, and Change Data Capture lab.
