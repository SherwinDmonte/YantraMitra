# Development Workflow

## Branching

- `main` holds approved, working code only.
- Each phase is developed on its own branch: `feature/phase-<n>-<short-name>`
  (e.g. `feature/phase-2-backend-core`).
- A phase branch is merged into `main` only after the phase has been reviewed and approved.
- Small fixes outside a phase use `fix/<short-name>`.

## Commit Messages ([Conventional Commits](https://www.conventionalcommits.org/))

```
<type>(<scope>): <short summary>
```

| Type | Use for |
| ---- | ------- |
| `feat` | New functionality |
| `fix` | Bug fixes |
| `docs` | Documentation only |
| `chore` | Tooling, configuration, dependencies |
| `refactor` | Code changes that neither fix a bug nor add a feature |
| `test` | Adding or updating tests |
| `style` | Formatting only |

Scopes: `client`, `server`, `ai`, `repo`, `docs`.

Examples:

```
feat(server): add JWT login endpoint
chore(ai): pin chromadb and rank-bm25 versions
docs: update tasks.md after phase 1
```

## Code Quality

| Area | Tooling | Command |
| ---- | ------- | ------- |
| client | ESLint + Prettier | `npm --prefix client run lint` / `run format` |
| server | ESLint + Prettier | `npm --prefix server run lint` / `run format` |
| ai-service | Ruff + pytest | `.venv\Scripts\python -m ruff check .` / `-m ruff format .` / `-m pytest` |

## Secrets

Never commit `.env` files, API keys, database credentials or private documents. Only
`.env.example` files (with empty placeholders) are tracked.
