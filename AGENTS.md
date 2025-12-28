# Repository Guidelines

## Project Structure & Module Organization
- Node.js (CommonJS) app; entry is `index.js` (see `package.json.main`).
- Source lives in `src/` (e.g., `src/bot/`, `src/services/`, `src/utils/`).
- Config in `config/` (environment, runtime). Keep a `.env.example` at root.
- Tests in `tests/`, mirroring `src/` (e.g., `src/utils/time.js` → `tests/utils/time.test.js`).
- Local tooling in `scripts/`.
- Organize by feature and export small, composable functions. Isolate I/O at module edges.

## Build, Test, and Development Commands
- Install deps: `npm install`
- Run locally: `node index.js`
- Dev (auto-reload): `npm run dev` (expects `nodemon index.js`)
- Test: `npm test` (configure to `vitest` or `jest`)
- Coverage: `npm run test:coverage`
- Lint: `npm run lint`

## Coding Style & Naming Conventions
- Use 2-space indentation, semicolons, and single quotes.
- Filenames: kebab-case (`message-handler.js`); variables: camelCase; classes: PascalCase.
- Prefer pure functions; keep side effects (logging, network, FS) in thin wrappers.
- Tooling: ESLint (`eslint:recommended` or Airbnb) + Prettier. Run `npm run lint` and format before pushing.

## Testing Guidelines
- Framework: Vitest (recommended) or Jest.
- Location: `tests/` with `*.test.js` files mirroring `src/`.
- Coverage: target ≥80% for core modules. Add `"test:coverage": "vitest --coverage"`.
- Keep tests deterministic; mock network and external APIs.
- Example: `src/services/clock.js` → `tests/services/clock.test.js`.

## Commit & Pull Request Guidelines
- Commits: follow Conventional Commits, e.g., `feat: add message routing`, `fix: handle empty payload`, `chore: update deps`.
- PRs must include: concise description, linked issues, validation steps/commands, and screenshots/logs for behavior changes.
- Keep PRs small, focused, and include migration notes when changing config or data.

## Security & Configuration Tips
- Store secrets in `.env`; never commit real tokens. Provide `.env.example` with required keys.
- Load env early: `require('dotenv').config()` at the top of `index.js`.
- Validate and sanitize all inputs; log minimally and never print secrets.

## More Docs
- Architecture: see `ARCHITECTURE.md` for routes, services, and config flow.
- Deployment: see `DEPLOYMENT.md` for local, Docker, and Azure steps.
