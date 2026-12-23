# Behavioral Plugin Agent Guide

Rules for agents and contributors working inside `behavioral-plugin/`. The repository-root `AGENTS.md` also applies.

## Invariants

- **Tool-free Copilot CLI**: Never add `--allow-tool`, `--allow-all-tools`, `--allow-all-paths`, `--allow-url`, or MCP flags to `CopilotInterviewer.arguments`. Prompt content goes only on `stdin` in an empty `OwnedDirectory`.
- **Offline JCEF UI**: `WebAssetHandler` blocks all off-origin requests. Render all text in `web/app.js` via `textContent` (never `innerHTML`).
- **Interviewer-only signals**: Never serialize `Question.signals()` into `PageState`.
- **Practice data**: Everything a learner creates stays outside `build/`. Never bypass `sandboxPracticeData` in `../gradle/local-sandbox.gradle`, delete `build/` by hand, or run `clean` to fix a stale build while a sandbox may be open.
- **Tests & Coverage**: Run `./gradlew :behavioral-plugin:check` before finishing. Use JUnit 5 + AssertJ and keep test classes package-private.
