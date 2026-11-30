# Plan: add oxlint

Status: proposal, 30 Nov 2026. Nothing is installed yet.

## Why

- `pnpm lint` runs only the TypeScript 7 type check. No rule linter runs.
- Next.js 16 removed `next lint`, and `next build` no longer lints. Nothing finds hook mistakes, floating promises or dead code.
- ESLint with `typescript-eslint` does not work well with TypeScript 7. Oxlint with `oxlint-tsgolint@7` tracks TypeScript 7.0.2, the version in `package.json`.
- Speed is product rule 4. Oxlint keeps the pre-push hook fast.

## Facts about this repo

| Item | Value |
|---|---|
| Next.js | 16.4.5 |
| React | 19.3.0 |
| TypeScript | `typescript7` = 7.0.2 (`pnpm lint`), `typescript` 5 (`pnpm build`) |
| Package manager | pnpm 12.8.1 |
| Pre-push hook | `.githooks/pre-push` runs `pnpm lint` and `pnpm test` |
| CI | `.github/workflows/ci.yml`, job `typecheck`, limit 2 min |
| Code areas | `app/`, `components/`, `lib/`, `bin/*.mjs`, `phone/runner/*.mjs`, `scripts/` |

## Steps

### 1. Install

```sh
pnpm add -D oxlint oxlint-tsgolint@7
```

Pin exact versions, as `package.json` does for other tools. Check npm for the newest release on the day of install.

### 2. Add `.oxlintrc.json`

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["typescript", "react", "nextjs", "import", "jsx-a11y", "node"],
  "categories": { "correctness": "error", "suspicious": "warn" },
  "options": { "typeAware": true },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/exhaustive-deps": "warn",
    "typescript/no-floating-promises": "error",
    "typescript/no-misused-promises": "error",
    "typescript/await-thenable": "error",
    "import/no-cycle": "warn"
  },
  "ignorePatterns": [".next/**", "node_modules/**", "public/**", "test-shots/**", "deploy/**"]
}
```

- Do not set `typeCheck`. `tsc` already reports type errors, so a second report only doubles the output.
- Floating promises matter most here. The runner, the GitHub client and the database client are all async.
- Leave out the `style`, `pedantic` and `restriction` categories. They add noise and find few bugs.

### 3. Scripts

```json
"lint": "node node_modules/typescript7/bin/tsc --noEmit && oxlint --type-aware",
"lint:fix": "oxlint --type-aware --fix"
```

Keep `--type-aware` in the script. Without it, oxlint skips each type-aware rule and gives no warning.

### 4. First run and clean-up

1. Run `pnpm lint` and record the time and the count of findings.
2. Fix the `error` findings in one commit.
3. If there are too many `warn` findings, turn those rules off for now. Add a `TODO` line here for each rule.
4. Use `// oxlint-disable-next-line <rule> -- <reason>` only with a reason.

### 5. CI

No new step is needed, because the `typecheck` job runs `pnpm lint`. Measure the job time. If the job goes near its 2 min limit, move oxlint to its own `lint` job. Do not raise the limit (`docs/fast-checks-plan.md`).

### 6. Docs

- In `AGENTS.md`, change the `pnpm lint` line to "type check and oxlint".
- Add the editor extension tip: the Oxc extension for VS Code.

## Measure

Record these numbers before and after, as product rule 4 asks:

- `pnpm lint` time on the laptop.
- CI `typecheck` job time.

## Risks

- `oxlint-tsgolint` must match the TypeScript 7 version. When `typescript7` goes up, raise `oxlint-tsgolint` too.
- Oxlint ports most React and Next.js rules, but not all of them. The missing rules are small style rules.
- Files under `phone/runner/` run in Node in the codespace. Lint does not change the runner, so `RUNNER_VERSION` does not change.

## Sources

- [Oxc blog: type-aware linting stable](https://oxc.rs/blog/2026-07-22-type-aware-linting-stable.html)
- [TypeScript 7 broke ESLint, so I switched my Next.js site to oxlint](https://www.thomasmoserdev.com/blog/typescript-7-eslint-to-oxlint)
- [Next.js 16 upgrade guide](https://nextjs.org/docs/app/guides/upgrading/version-16)

## Result (30 Nov 2026)

Done: oxlint 1.96.0 and oxlint-tsgolint 7.0.2009 are installed. `.oxlintrc.json` holds the rules. `pnpm lint` runs `tsc`, then `oxlint --type-aware`. The whole run takes about 3 s.

The first run found about 3,500 findings. Most were noise:

- Turned off: `react-in-jsx-scope` (1,693, not needed with React 19), `no-unsafe-type-assertion`, `no-unnecessary-type-assertion`, `no-underscore-dangle`, `no-shadow`, `consistent-return`, `no-unassigned-import`, `no-autofocus`, `prefer-tag-over-role`.
- Test files and `scripts/` skip `no-floating-promises` (718 findings were `node:test` calls), `no-base-to-string`, `restrict-template-expressions` and `unbound-method`.

### TODO: rules set to `warn` that should go back to `error`

Fix the findings, then set each rule back to `error`:

| Rule | Count | Note |
|---|---|---|
| `typescript/no-floating-promises` | 14 | Mostly `lib/phone/phone-link.ts` |
| `typescript/no-misused-promises` | 17 | `bin/`, `phone/runner/`, click handlers |
| `typescript/await-thenable` | 10 | `lib/auth/auth.ts`, `lib/diagnostics/diagnostics.ts` |
| `typescript/unbound-method` | 12 | `lib/phone/phone-link.ts`, runner |
| `eslint/no-unused-vars` | 21 | Dead code |
| `react/set-state-in-effect`, `react/refs`, `react/purity` | 29 | React Compiler rules |
| `react/rules-of-hooks` | 1 | `lib/agent-help.ts` `useCli`, likely a false match on the name |
| `eslint/no-useless-escape`, `no-control-regex`, `no-unused-expressions` | 18 | Small |
| `nextjs/no-img-element`, `nextjs/no-html-link-for-pages` | 8 | |
| `typescript/require-array-sort-compare`, `no-misused-spread`, `no-redundant-type-constituents` | 5 | `no-misused-spread` in `lib/github/github.ts` may be a real bug |
| `jsx-a11y/*` (6 rules) | 12 | Accessibility |

A fix in `phone/runner/` needs a `RUNNER_VERSION` raise.
