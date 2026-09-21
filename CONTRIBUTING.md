# Contributing

Thanks for looking. A few things keep this project coherent.

## Before you start

- **Open an issue first for anything bigger than a fix.** Recurly is deliberately small: it records why you pay and helps you decide. Features that turn it into a budgeting app, a bank aggregator or a notification service are unlikely to be accepted.
- **Privacy is a requirement.** No analytics, no third-party requests, no fetched fonts or scripts. A change that needs an outside call needs a very good reason and an off switch.

## Set up

Follow "Run it" and "Development" in the [README](README.md). Then `make test` and `make lint` should both pass on a clean checkout.

## Changes

- Keep the decision engine (`server/recurly/engine.py`) pure: no database, no clock. Pass `today` in.
- Add or update a test for any change to behavior. Engine changes need a test in `tests/test_engine.py`.
- Changes to the passport format follow [SCHEMA.md](SCHEMA.md): additive fields are fine within v1; anything that breaks an existing file needs a new `passport_version`. Regenerate the schema with `cd server && python -m scripts.export_schema`.
- Copy is calm and plain. Say what happened; do not cheer, warn dramatically or explain yourself. No exclamation marks.
- Every screen needs its empty, loading and error states. Check them at phone width too.
- Run `make lint`, `make typecheck` and `make test` before opening a pull request.

## Pull requests

Keep them focused, describe what changed and why, and include a screenshot for anything visual.

## License

By contributing you agree that your work is released under the [MIT license](LICENSE).

## Reporting a security problem

Do not open a public issue. See [SECURITY.md](SECURITY.md).
