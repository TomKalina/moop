# Task tests with simulated users

MOOP's usability is checked with **task-based tests**: an AI agent plays a persona (age, skills, language, patience), sees only
the screen of the web demo and does real tasks; we count whether it succeeds and how many actions it needs against the ideal.
It does not replace testing with people, but it finds whole flows that do not work, which screenshot reviews miss.

- Personas and tasks: `scripts/ux/tasks.json`.
- The agent's hands and eyes: `scripts/ux/act.mjs` (WebDriver over a locally served `dist/`: look, click, type, scroll, back).
  Each action is one line in `<run>/steps.log`; there is no "go to URL", as a person cannot type addresses.
- Agents run one at a time and never see the source code.
- Results: `results-YYYY-MM-DD.md`.
