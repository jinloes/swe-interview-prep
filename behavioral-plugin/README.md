# Behavioral Interview Practice Plugin

IntelliJ IDEA plugin for practicing behavioral and leadership interviews using STAR+R structure, calibrated to **Microsoft Core Values** (Grit, Adaptability, Growth Mindset, Collaboration, Customer Obsession, One Microsoft) and **Principal / Staff+** scope.

## Features

- **Curated Behavioral Tracks & Recency Sorting**: Practice tracks (`microsoft-core-values`, `principal-leadership`, `conflict-and-failures`) with theme-aware accessible recency badges, "Most recent" sorting, and one-step filter reset.
- **STAR+R Story Bank**: Create, iterate on, and safely delete (with inline two-step confirmation) Markdown story drafts (`story.md`) under `.behavioral-practice/<questionId>/<attemptId>/`, opened directly in the IntelliJ editor.
- **5-Minute STAR Delivery Timer & Coaching Hints**: Time your spoken delivery with expiry indication, live-region status announcements, and progressive hints + realistic follow-up probes.
- **Tool-Free Copilot Mock Interviewer**: Runs your local GitHub Copilot CLI with all tools disabled (`--available-tools=practice_no_tools`, `--no-custom-instructions`, `--disable-builtin-mcps`) in a fresh empty temp directory to evaluate stories across 6 calibrated rubric dimensions and run interactive follow-up Q&A.
- **Theme, Accessibility & JCEF Resilience**: Applies a 16px root font floor, mode-aware light/dark contrast tokens, visible keyboard focus outlines, accessible labels, and a clear fallback message when the IDE runtime lacks JCEF support.

## Build and Run

```bash
./gradlew :behavioral-plugin:check
./gradlew :behavioral-plugin:runLocalIde
```
