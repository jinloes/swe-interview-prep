# Behavioral Interview Practice Plugin

IntelliJ IDEA plugin for practicing behavioral and leadership interviews using STAR+R structure, calibrated to **Microsoft Core Values** (Grit, Adaptability, Growth Mindset, Collaboration, Customer Obsession, One Microsoft) and **Principal / Staff+** scope.

## Features

- **Curated Behavioral Tracks & Recency Sorting**: Practice tracks (`microsoft-core-values`, `principal-leadership`, `conflict-and-failures`) with theme-aware accessible recency badges, "Most recent" sorting, and one-step filter reset.
- **STAR+R Story Bank**: Create, iterate on, and safely delete (with inline two-step confirmation) Markdown story drafts (`story.md`) under `.behavioral-practice/<questionId>/<attemptId>/`, opened directly in the IntelliJ editor.
- **5-Minute STAR Delivery Timer & Coaching Hints**: Time your spoken delivery with expiry indication, live-region status announcements, and progressive hints + realistic follow-up probes.
- **Tool-Free Copilot Mock Interviewer**: Runs your local GitHub Copilot CLI with all tools disabled (`--available-tools=practice_no_tools`, `--no-custom-instructions`, `--disable-builtin-mcps`) in a fresh empty temp directory to evaluate stories across 6 calibrated rubric dimensions and run interactive follow-up Q&A.
- **Theme, Accessibility & JCEF Resilience**: Applies a 16px root font floor, mode-aware light/dark contrast tokens, visible keyboard focus outlines, accessible labels, and a clear fallback message when the IDE runtime lacks JCEF support.

## Coaching workflow

Choose a target level and a Microsoft, Amazon or General practice profile. These are practice lenses, not official hiring rubrics. Older reviews use Microsoft. Scores range from 1 (missing evidence or serious concern) to 4 (exceeds expectations); 3 meets the target. Reviews ask for supporting quotes and a next step. Check model feedback against your actual answer.

- **Readiness** recommends questions based on repeated weak dimensions, gaps and backups. Compare reviews shows changes against the preceding review for that question. Edited reviews remain visible but don't count toward readiness. Question badges use the best current verdict; coverage uses the latest current verdict per experience and competency.
- **Reuse or name a story** copies a draft into the selected question for independent editing. Related copies count as one experience, not backups. Names and relationships are project settings.
- **Blind mock interview** hides coaching and asks one adaptive question at a time. Choose a duration and optionally identify an existing experience to get reuse warnings across mocks until the loop resets or the page reloads. Each turn sends the transcript to Copilot; Finish saves it as a new draft and requests feedback. Discarding or reloading loses unfinished work. The clock includes Copilot wait time.
- **Practice with OS dictation**: start delivery, activate OS dictation in the text box, then stop for estimated words per minute and possible fillers. This exercise neither saves text nor sends it to Copilot. The plugin never captures audio. OS dictation privacy settings apply, and transcription may omit fillers.

## Build and Run

```bash
./gradlew :behavioral-plugin:check
./gradlew :behavioral-plugin:runLocalIde
```

## Storage

Stories and reviews live in `.behavioral-practice/` inside the open project, with progress in
its `.idea/` folder. `runLocalIde` opens a sandbox project kept at
`~/.swe-interview-prep/sandbox/behavioral-practice/`, outside Gradle's build directory, so
your work survives clean builds and sandbox resets.

To reclaim disk space, close the sandbox and run `./gradlew :behavioral-plugin:cleanSandbox`.
It deletes only the sandbox IDE and its caches. `cleanSandbox` and `clean` refuse to run while
the sandbox is open.
