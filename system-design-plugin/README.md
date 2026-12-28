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
   (`Mid-Level`, `Senior`, `Staff`, or `Senior Staff`). At every level, reviews count
   overbuilding against you, but a simple design must still show how it keeps each promise.
   **Staff** (roughly Google L6, Meta E6 or Microsoft Principal 65–66):
   show how you
   resolved ambiguity, defended a simple design at the stated scale and
   handled a failure across component boundaries. Migration plans and
   multi-region designs matter only when the problem calls for them.
   **Senior Staff** (roughly Google L7 or Meta E7) adds cross-team technical
   strategy. For example, if two clients need different guarantees, explain
   what the service promises both, who enforces it, and how each client can
   upgrade independently. Adding services alone earns no credit. These are
   practice targets, not official company rubrics. Existing `Staff+` reviews
   count toward **Staff**, not **Senior Staff**.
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
   plus [general design](https://www.coditioning.com/blog/405/microsoft-swe-system-design-interview)
   and [log storage and caching](https://www.techprep.app/blog/microsoft-interview-process) guides.
   The December 2026 update adds [reported prompts](https://www.aced.io/blog/microsoft-system-design-interview),
   [Microsoft 365 and Azure designs](https://prepfinity.co/interview-questions/microsoft-system-design-interview)
   and [AI agent and evaluation rounds](https://www.interviewquery.com/guides/microsoft-ai-engineer).
   For ratings changed in that update, **Recent** needed at least two public signals.
   **Moderate** needed one, which could be a match with a current CoreAI job posting.
   These are study priorities, not interview probabilities. A lower rating
   can mean little public evidence for a specialized role such as CoreAI.
   For Foundry, start with **OpenTelemetry Collection and Ingestion Pipeline**,
   then **Distributed Tracing Platform** and **AI Evaluation Platform**.
   Combine them in **AI Agent Observability Platform**, then try **Agent Improvement Loop**.
   Readiness, passing counts, and status filters use the best parsed review per
   problem at the selected level. Older reviews without a level count as Senior.
   **Next** suggests a filtered problem related to a dimension below 3/4.
2. Choose **Ambiguous prompt** in the picker before selecting a problem or
   using **Surprise me**. It hides picker summaries and shows only the opening
   paragraph, worded the way an interviewer would say it. This is the closest
   match to a real interview. The choice carries across problems until you switch back or
   reload the tool window. **Full prompt** is the initial default.
   Type your own question and click **Ask interviewer** (or Cmd/Ctrl+Enter).
   **Question ideas** expands four shortcuts; selecting a shortcut sends its
   question immediately without replacing your draft. View **Earlier answers**
   if needed, then **Reveal requirements & scale** to check your assumptions
   or open **Related guides**. On Hard problems, expand **Practice first** to
   learn individual concepts through easier problems. Use **Back to** to return.
   In ambiguous mode, reveal the requirements first. Click **New attempt**
   (and optionally start the wall-clock **45-minute paced timer**). The plugin
   creates an attempt and opens its `design.excalidraw` diagram (preloaded with
   offline system-design stencils in the Library drawer) and its
   delivery-framework `notes.md`. The five segments of the clock show the
   suggested time for each phase, not your score or completion. Pause or reset
   the clock without submitting your work. Attempts persist across restarts and
   projects. Find **Rename**, **Delete**, **Interviewer settings** and your
   readiness summary below the workspace.
3. Reveal up to three hints, one at a time, and run through the level-calibrated
   **Pre-review self-check** before grading.
4. Click **Get feedback**. Open diagrams are saved first; the interviewer grades
   against your selected target level and returns a verdict (`Strong hire` to
   `No hire`), a 1–4 score with strengths, gaps, review-over-review score
   deltas, and targeted **Study guide** links for each rubric dimension,
   a follow-up question, and missed expectations. The interviewer uses a
   45-minute budget and level-specific verdict examples. It distinguishes
   **Blocker**, **Important**, and **Optional** gaps and suggests next steps
   or stretch goals. A comparison with the preceding scored attempt at
   that level shows which dimensions moved above or below the 3/4 bar.
   Notes and diagram text are captured once per submission; the stored review
   fingerprint identifies exactly those captured bytes, even if you edit later.
5. Above the scores, Feedback highlights a priority gap and the first suggested
   change when available. **Discuss in Coach** opens an editable question about
   that gap without sending it. An existing draft takes precedence. This shortcut
   is only available on a current, parsed review at your selected level.
   Answer one question at a time in the **Interactive
   follow-up round** box (optionally updating your diagram or notes first) and
   click **Submit follow-up answers** for a probed debrief. Earlier reviews on
   the same attempt remain available from the review history selector. Each
   probe builds on recent answers at that level. Request fresh feedback to restart.
6. Use **Coach → Critique & level up** to work through your latest parsed interview
   review for this attempt and level. In plain language, Coach explains the main
   reason for your verdict and which scores are below target. **Can this be simpler?**
   says what to remove or merge before anything is added, or that the design is
   already simple enough. If an interviewer would accept a technology you picked, Coach
   keeps it and shows how to make it strong, such as the keys it needs, what it costs and how to
   defend it. A better option appears separately as an optional **Stronger option**. Coach
   replaces your choice only when it breaks a stated requirement even when used well. It then teaches the
   interviewer's top fixes one at a time, with diagrams, what to draw and what to
   say. **Your numbers** checks your estimates and works out the few that change the
   design, with the math and its units, what each one decides and what to write down. Next, **The choice to defend** explains the realistic alternatives to your
   central decision, compares them with yours and says whether to keep yours, even if you
   have never heard of them. It also names other choices an interviewer may
   challenge next. A table covers every other Blocker, Important and
   below-target point, with where on your whiteboard to make each change, including any
   you have already fixed. It then answers the follow-up question and
   ends with an ordered list of edits. Ask about a point by number to go deeper.
   Without a review, it critiques your design independently. A second request then
   checks the critique for wrong sums and contradictions before you see it, so it
   takes a few minutes. If that check fails, you still get the critique, with a note. Each Coach shortcut starts a fresh chat. Typed questions
   about a reply are answered separately (see step 7). **New chat** sets earlier messages aside without losing your
   design or feedback. Switch attempts to restore their chats. The most recent
   20 messages per attempt include archived messages. **Clear chat** deletes
   both current and archived messages, and the questions about them, after
   confirmation, not clarifications or feedback. **Work out the numbers** teaches just the
   estimates, with or without an attempt. **Deep-dive tradeoffs** does the same
   comparison on its own, tracing one request through each option. You can follow up with a specific objection, like
   "For point 2, what does the cache save if every read still hits Postgres?"
   After a parsed review, use **Coach → Compare two reference designs** to
   request two alternatives and their tradeoffs. These are generated on demand,
   not official solutions. Coach scrolls to the beginning of each new reply.
   Coach is prompted to show where code runs, so you can tell, for example,
   that a reducer runs inside a server's Presence Service rather than on a phone.
   Ask for an updated architecture diagram to trace the affected flow end to end.
   Coach is also asked to show that view when a recommendation changes where work
   happens or how data moves. The diagram stays in the reply, not on your whiteboard.
   Coach and Clarify replies support Markdown tables and blockquotes alongside
   lists, emphasis, and code blocks. Coach draws Mermaid diagrams offline in your
   IDE colors. Open **Diagram source** under one to see its text; if a diagram is
   invalid, Coach shows the text instead.
7. When part of a Coach reply is unclear, point at that line and choose **Explain**
   (**?** in a narrow panel). The question is sent at once and the line stays marked.
   Answers appear beside the reply under **Your questions**, or directly under the line when
   the panel is narrower than about 960 pixels, so the reply never moves away. Each one
   starts with the problem the line solves, then walks through one example. Select a few words
   first to ask about just those. From the keyboard, focus the reply, choose a line
   with Up or Down and press Enter. You can also type any question about the reply,
   ask a follow-up, or choose **Explain more simply**. If a request fails or is
   cancelled, the question stays with its line and **Try again**. The latest 10
   questions per attempt are kept, apart from the 20 Coach messages.
   After a reply, the shortcuts and **New chat** are under **New topic**.

If another project/editor saves the same diagram first, your stale scene is not
allowed to overwrite it. The save-conflict banner keeps your local scene dirty:
copy it before reopening the diagram. Feedback waits until save errors are
resolved; the plugin does not silently reload or merge conflicting scenes.

After system wake, a move between displays or persistent clipping, allow a few
seconds for the diagram and tool window to refresh. Recovery can reset the canvas
view, undo history, filters and timer. That reset waits while diagram edits are
unsaved, a save error is present, or the pane has an active text draft.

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

The interviewer passes `--no-auto-update` for requests and model discovery so
the installed CLI version takes precedence over newer cached releases.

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
A critique sends two requests: the critique, then a check of it with the same context.
Reviews send the problem, level, rubric (including track focus), interviewer
expectations, your notes, and a text summary of your diagram (labels and
connections, not the image) through your installed and signed-in Copilot CLI.
Follow-ups include recent questions and answers for this attempt and level.
Coach requests can include your question, problem, target level, notes, diagram
summary, latest parsed review at that level (including scores, strengths, gaps,
missed expectations, next steps and questions), clarifications and active conversation.
Questions about a reply send the same context, plus the quoted line and your earlier
questions about that chat.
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

Both `runLocalIde` and `runIde` store attempts in
`~/.swe-interview-prep/sandbox/system-design-practice/attempts/`, outside Gradle's
build directory. Coach chats, attempt names, scores and interviewer settings are saved
beside them in `progress.json`, imported once from the sandbox IDE when you first open
System Design. Attempts left in an older sandbox move here on the next launch or cleanup,
or when you run `./gradlew savePracticeData`; existing attempts are never overwritten.

After a successful autosave, changed diagrams get a recovery snapshot at most once
per minute. **Restore diagram** opens one of the last 60 snapshots with the latest
saved notes as a separate attempt. **Delete → Confirm delete** permanently removes
the selected attempt and its snapshots, not separately restored copies.

In a regular IDE, attempts live under `<IDE config>/system-design-practice/attempts/<problem>/<attempt>/`
with `design.excalidraw`, `notes.md`, and `feedback/<timestamp>.json`. Progress
(selected attempt, custom labels and creation timestamps, hints, best verdict,
and strongest-verdict per-problem dimension scores) and interviewer settings are
stored in `system-design-practice.xml` in the IDE options directory and are not
synced.

### Free up disk space

- **Automatic:** once a day while in use, the plugin removes recovery snapshots older
  than 30 days, then the oldest ones beyond 200 MB in total. It always keeps each
  attempt's newest snapshot and never removes diagrams, notes, reviews or chats.
- **Storage** (beside **Interviewer settings**) shows current use, deletes all but the
  newest snapshot per attempt, and opens the folder. Use **Delete** to remove a whole attempt.
- **Sandbox IDE:** its caches are usually far larger than your practice data. Close it,
  then run `./gradlew cleanSandbox` to delete every sandbox version. The next launch is
  slower while the IDE re-indexes, and other sandbox IDE settings reset.
  `cleanSandbox` and `clean` refuse to run while the sandbox is open, and first save
  any practice data still inside it.

## Limitations

- JCEF is required. If the IDE runtime has no JCEF, or the bundled JCEF plugin
  is disabled, the tool window shows a "requires JCEF" message.
- Images in diagrams are not graded, and a scene over 10 MiB is not saved.
- Only one AI request runs at a time, including questions about a Coach reply.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the design,
[CODE-MAP.md](CODE-MAP.md) for the code layout, and
[../system-design/README.md](../system-design/README.md) for the companion
pattern study guide, worked post-attempt case studies, runnable Java reference
implementations, and Change Data Capture lab.
