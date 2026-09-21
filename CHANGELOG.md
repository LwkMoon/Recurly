# Changelog

All notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- Subscription tracking with custom billing intervals, multiple currencies, trials, and price-change history.
- The Black Box record per subscription: reason, intended outcome, dependents, cancellation difficulty, usage log, notes, and a timeline.
- Decision checkpoints before each renewal and trial conversion, with keep, pause, cancel and decide-later.
- Simulate cancelling, with a checklist that gates cancellation.
- "Why do you still have this?" review.
- Dependency map.
- Subscription Passport export and import (JSON schema v1, single files and a zip).
- Optional statement CSV analysis to find repeating charges.
- Email and password accounts, with scrypt hashing, HttpOnly session cookies and rate limiting.
- MIT license.
- Self-hosting without Docker: systemd unit, Caddy and nginx examples, backup script, `.env` support.

### Known gaps
- No passkey sign-in.
- Postgres is accepted through `RECURLY_DATABASE_URL` but is not covered by the tests.
- No migrations. The database is created on first start.
