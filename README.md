# ej2-angular-workflow-designer

The Workflow Designer showcase for Angular 21, ported from the React showcase with the same templates, behavior and look. See `PARITY.md` for the checklist.

## Scripts

- `npm install`
- `npm start`: development server
- `npm run build`: production build into `dist/`
- `npm test`: Karma/Jasmine specs

## Configuration

Set `BACKEND_BASE_URL` and `AI_ASSIST_URL` (http or https only) before `npm start` or `npm run build`. `scripts/set-env.js` writes them to the git-ignored `src/app/services/build-config.ts`; anything that is not an http(s) address fails the build.

## Routes

Hash-based: `#/` gallery, `#/build/:templateId`, `#/monitor`, `#/monitor/:runId`.
