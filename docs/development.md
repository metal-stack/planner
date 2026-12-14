# Development

TypeScript, React 19, Vite, Tailwind CSS 4, Zustand, Zod, Vitest.

## Commands

```sh
npm install
npm run dev          # dev server at http://localhost:5173
npm run build        # type-check and build to dist/
npm run preview      # serve the production build
npm run test         # run the unit tests once
npm run test:watch   # vitest in watch mode
npm run lint         # ESLint
npm run format       # Prettier
npm run notices      # regenerate THIRD-PARTY-NOTICES.md
```

CI runs lint, the format check, the notices check, the build and the tests on every push and pull
request.

Every derivation rule has a unit test next to it (`*.test.ts`).

## Dependencies

Runtime dependencies are deliberately few: React, Zustand (with Zundo for undo), Zod, Lucide for
icons and ExcelJS for the XLSX export. Everything else is build tooling.

The production build bundles third-party code whose license notices the minifier removes;
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md) reproduces them. Run `npm run notices` after
adding, removing or upgrading a runtime dependency; CI checks that the file stays current.

### Known advisories

`npm audit` reports advisories that all reach the project through ExcelJS. The only fix npm
offers downgrades ExcelJS to a far older major version, a breaking change, so they are knowingly
accepted:

- `uuid <11.1.1` ([GHSA-w5hq-g745-h8pq](https://github.com/advisories/GHSA-w5hq-g745-h8pq)): a
  missing bounds check that only applies when a `buf` argument is passed, which neither this app
  nor ExcelJS does.
- `unzipper` ([GHSA-2756-j7rr-9464](https://github.com/advisories/GHSA-2756-j7rr-9464)): a path
  traversal when extracting archives to disk. The app only writes XLSX files, in the browser,
  where there is no file system to extract to.
- `glob` ([GHSA-c6wh-w8c3-cv3g](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g)), through
  `archiver` and `rimraf`: file-system pattern matching that never runs in the browser.
