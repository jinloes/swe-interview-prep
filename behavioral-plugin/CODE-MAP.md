# Behavioral Interview Practice Code Map

Package root: `src/main/java/com/jinloes/behavioral_plugin/`.

## Packages

| Package | Key classes |
|---|---|
| `catalog` | `QuestionCatalog` (questions from `questions/index.txt`, `LEVELS`, `DIMENSIONS`, `VERDICTS`, `story-template.md`), `TrackCatalog` (tracks from `tracks/index.txt`), `TrackRecency` (optional recency JSON from `~/.behavioral-plugin/recency/<id>.json` or bundled `/recency/<id>.json`) |
| `workspace` | `StoryWorkspace` (STAR+R `story.md` attempts, SHA-256 staleness fingerprints, feedback history, symlink-safe deletion via `plugin-common`'s `OwnedDirectory`) |
| `state` | `BehavioralProgress` (selections, level, practice profile, story families, hints, CLI settings). `workspace/StoryBank` derives scoped best verdicts and revision scores from saved reviews, not legacy best verdicts. |
| `interview` | `InterviewPrompt` (level calibration and fenced candidate content), `InterviewFeedback` (JSON parser & storage), `CopilotInterviewer` (locked-down tool-free CLI runner; uses `plugin-common`'s `CopilotModels`) |
| `web` | `WebAssets` (private origin `https://behavioral-practice.local`), `PageEvent`, `PageState` (never serializes interviewer-only `signals`) |
| `ui` | `BehavioralToolWindowFactory` (checks `JBCefApp.isSupported()` and shows a centered fallback label when JCEF is unavailable), `BehavioralController`, `BrowserPage`, `WebAssetHandler`, `InterviewerSettingsDialog`, `IdeTheme` |

Resources: `questions/index.txt`, `questions/<id>.json`, `tracks/index.txt`, `tracks/<id>.json`, `recency/<trackId>.json`, `story-template.md`, `web/{index.html,styles.css,app.js}` (persistent `#status` polite live region, theme-aware `[data-theme]` contrast tokens, 16px root font floor, `:focus-visible` outlines, focus-preserving re-renders), `web/coach.js` (readiness, comparisons, reuse, timed dictation and in-memory mock turns), and `META-INF/plugin.xml`.
