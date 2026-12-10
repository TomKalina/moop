# Contributing

The most useful contribution is **a survey from a band that is not a WOWME Vital**: connect it, run *Band → Survey of functions*,
share the result in an issue together with the model name printed on the box. It tells which commands your firmware knows.

Code:
- `pnpm test` and `pnpm typecheck` must pass.
- The protocol layer (`src/crp`, `src/data`) is pure TypeScript with no React Native imports, so the tests run under plain node.
  Keep it that way.
- A command that changes the band (sets, starts, erases) never goes into the survey; `src/crp/probe.test.mjs` enforces it.
- Every decoder is tolerant: a band may leave any question unanswered.
- Texts are English in the code (`t('…')`) with Czech in `src/ui/cs.ts`.

Do not post decompiled vendor code, firmware files, keys, or anyone's health data or device addresses.
