# Reviewist

Mark a problem in any web app you're building, on phone or desktop, and hand it to an
agent or a developer to fix. Runs on dev and review builds only. Being built: see
[the v1 plan](docs/plans/v1/plan.md). So far it connects a project, runs its dev server behind
Reviewist and keeps notes written by command; the button arrives in build step 3.

## Layout
- `src/app/`: entry points (command line, server, inbox pages, overlay), kept thin
- `src/modules/`: one folder per feature, listed in [the Module Catalog](docs/module-catalog.md)
- `src/core/`: shared platform code, including the gateway in front of the dev server
- `src/ui/`: shared components and styles
- `db/migrations/`: settings and note index database
- `examples/`: small sample apps used for testing
- `docs/decisions/`: what was decided and why

## Running it
Needs Node 22.18 or later, and git if the project uses it. The package isn't published yet, so
install it from this repo:

    npm install
    npm run build
    npm link

Then, in the project you're building:

    reviewist connect          # once: wraps the "dev" script and makes the reviewist/ folder
    npm run dev                # the app's usual address now goes through Reviewist

Notes by command (agents use the same commands):

    reviewist note add --title "Total is cut off" --tag Bug --page /account --text "..."
    reviewist note list
    reviewist note show FB-42
    reviewist note reply FB-42 --by Claude --text "Fixed in OrderCard"
    reviewist note status FB-42 "Ready to check"
    reviewist settings

`reviewist help` lists everything. Reviewist keeps its database in `~/.reviewist`; set
`REVIEWIST_HOME` to use another folder.

## Developing
    npm run check              # type-check, lint and tests
    npm run test:e2e           # builds, then runs the full flows in e2e/

## Contributing
Fork the repo and open a pull request against `dev`. [MIT license](LICENSE).
