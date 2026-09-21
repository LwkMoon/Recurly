# Security

If you find a vulnerability, please report it privately through GitHub's "Report a vulnerability" option on this repository's Security tab, or by email to the maintainer listed on the profile. Include what you found, how to reproduce it, and the version.

You can expect an acknowledgement within a few days. Please give a reasonable time to fix the problem before writing about it publicly.

## What is in scope

Recurly stores personal financial context, so these matter most: authentication and session handling, access to another account's data, injection, and anything that makes an outside request.

## Notes for people running it

- Serve it over HTTPS and set `RECURLY_COOKIE_SECURE=true`.
- Set `RECURLY_ALLOW_SIGNUPS=false` once the accounts you need exist.
- Back up `recurly.db` (see `deploy/backup.py`) and keep the backups somewhere only you can read.
- The demo account (`demo@recurly.local`) is for looking around. Do not create it on an instance other people can reach.
