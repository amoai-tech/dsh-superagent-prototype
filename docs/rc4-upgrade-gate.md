# RC4 upgrade and rollback gate

Use Node 24.22.3 and DSH 0.3.0-rc.4. Keep MDE and iPix credentials, state and sessions separate. Never commit live profile files, tokens, databases or logs.

1. Record the running versions and back up the operational SQLite database using SQLite's online backup API. Verify restore in an isolated directory.
2. Install the candidate runtime and run pnpm check with the pinned Node version.
3. Compose a sanitized profile and start it on a separate loopback port with isolated state.
4. Verify authenticated chat and native browser tools. Submit one authorized canary PR comment and verify notification, ticket, worker session and resulting PR/comment. Do not enable additional policy rules before this succeeds.
5. Switch one service at a time; verify health, existing sessions and business integration. Retain the previous runtime and backup.
6. On failure stop the candidate, restore the previous package pin and consistent database backup, and verify the old service before reopening work.

MDE uses PR mentions deliberately while GitHub Issues is disabled. A future Linear source requires separate authorization and acceptance tests.
