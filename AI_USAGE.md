# AI usage

This file records how AI tools were used in each task, and what was rejected or changed.

## Task 1: Project scaffold and CI

**Tool:** Claude Code (Claude Opus 5.6)

**What the AI did**

- Proposed the configuration files. I created most of them by hand from its instructions; it created the Vite and Vitest configs.
- Wrote the health endpoint, the React app shell, their tests, and the CI workflow.
- Ran lint, type checks, tests and the build, and opened the app in a browser.
- Explained each file so that I can maintain it myself.

**What I changed or rejected**

- The AI wrote several backend files in one go. I asked it to work in small steps so that I could review each file.
- The AI set up the frontend by hand. I asked it to run `npm create vite@latest` and compare. We kept the favicon and the `preview` script, and dropped the demo files, the separate lint setup and the extra TypeScript configs.

**Problems found by checks**

- The first ESLint setup, tried in a temporary folder, reported the unused `_deps` parameter as an error. The rule now allows unused parameters that start with `_`.
- The Vite template uses TypeScript 7, which `typescript-eslint` does not support yet. The project stays on TypeScript 6.0.
