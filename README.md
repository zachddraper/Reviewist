# Reviewist

Mark a problem in any web app you're building, on phone or desktop, and hand it to an
agent or a developer to fix. Runs on dev and review builds only. Not built yet: see
[the v1 plan](docs/plans/v1/plan.md).

## Layout
- `src/app/`: entry points (command line, server, inbox pages, overlay), kept thin
- `src/modules/`: one folder per feature, listed in [the Module Catalog](docs/module-catalog.md)
- `src/core/`: shared platform code, including the gateway in front of the dev server
- `src/ui/`: shared components and styles
- `db/migrations/`: settings and note index database
- `examples/`: small sample apps used for testing
- `docs/decisions/`: what was decided and why

## Running it
Pending: there is nothing to run yet.

## Contributing
Fork the repo and open a pull request against `dev`. [MIT license](LICENSE).
