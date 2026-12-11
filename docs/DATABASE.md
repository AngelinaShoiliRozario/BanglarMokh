# Database: SQLite now, PostgreSQL later

## The idea in one minute

The app talks to the database in layers. Only the bottom layer knows which database it is.

```
routes  ->  services  ->  repos (Kysely queries)  ->  connection.ts  ->  SQLite or PostgreSQL
 HTTP        the rules      one file per feature       the ONLY file that picks the driver
```

Two files know about the database type. Nothing else does:

| File | What is database-specific there |
|---|---|
| `apps/api/src/db/sql/connection.ts` | which driver to open (`better-sqlite3` or `pg`), SQLite settings (WAL, foreign keys), and how PostgreSQL numbers and dates are turned into normal JavaScript values |
| `apps/api/src/db/sql/migrations.ts` | only two column types: **ids** are `text` in SQLite and `uuid` in PostgreSQL, **timestamps** are `text` (ISO) in SQLite and `timestamptz` in PostgreSQL. Everything else is plain SQL that both understand |

The queries in `repos/` use the Kysely query builder, so the same code builds correct SQL for both databases. There are no `if (sqlite)` branches in the features.

The database is chosen by **one line**:

```bash
DATABASE_URL=sqlite:./data/banglarmokh.db                              # now
DATABASE_URL=postgres://banglarmokh:password@localhost:5432/banglarmokh   # later
```

## What was tested

| Check | Result |
|---|---|
| All API tests on SQLite (in memory) | pass |
| The **same** API tests on PostgreSQL 16 (`TEST_DATABASE_URL`), no code change | pass |
| `npm run db:migrate` and `npm run seed` on an empty PostgreSQL database | pass (20 tables, demo data) |
| The real API started on PostgreSQL: login with a code, feed, friends, chats, story rail, 401 without a token | pass |
| `npm run db:copy` of the demo database (SQLite to PostgreSQL), then login as the same person | pass: not a new user, friends, chats and stories are all there |
| Posts with up to 10 photos and replies to replies (migration `004_media_and_branching`): every API test on PostgreSQL 16.15 (including the SQLite to PostgreSQL copy test), then `db:migrate` and `seed` on an empty database | pass: 212 tests; demo posts with 1, 2, 3, 4, 5 and 8 photos and replies down to level 2 |
| @mentions (migration `006_mentions`: the table `reply_mentions` and the column `users.mention_alerts`): every API test on PostgreSQL 16, and the same tests on SQLite | pass: 268 tests on PostgreSQL, 267 on SQLite (plus 1 PostgreSQL-only check); `migration-mentions.test.ts` starts from a database that has only the old tables, runs the migration, and runs it back |
| Tags and search (migration `007_tags_and_search`: the tables `tags` and `post_tags`, the columns `posts.search_text` and `jobs.pay_month`; the old `topic` of a post becomes a tag) | `migration-tags.test.ts` starts from a database that has only the old tables and a post with a topic, runs the migration, checks the new tag and the search text, and runs it back. The same API tests run on SQLite and on PostgreSQL 16 |
| The work card and CV (migration `008_profile_and_cv`: new columns on `users` for trade, skills, languages, "open to work" and who can see the work card; the tables `work_history`, `trainings`, `cv_links` and `trust_pages`) | `migration-profile.test.ts` starts from a database that has only the old tables and two people, runs the migration, checks that nobody is open to work and every work card is for friends only, checks that wrong values are refused (CHECK rules), that a link secret and a QR code can belong to only one row, that deleting a person removes their jobs, training, links and QR code, and runs it back and forth. The same API tests run on SQLite and on PostgreSQL 16: 444 tests pass on PostgreSQL, 443 on SQLite (plus 1 PostgreSQL-only check) |
| Papers, checks and references (migration `009_trust_and_papers`: the tables `private_files`, `staff_users`, `staff_sessions`, `staff_audit`, `verifications`, `documents`, `document_requests`, `document_shares`, `document_views`, `company_checks`, `job_requirements` and `work_references` (not called "references": that is a reserved word in SQL), and the columns `companies.kind` and `companies.suspended_at`). It only **adds**: nothing is dropped, and nothing is used until a `FEATURE_` switch is on | `migration-trust.test.ts` starts from a database that has only the old tables and some companies, runs the migration, checks that every old company stays and gets safe values (a company, not suspended), that wrong values are refused (CHECK rules), that only one request can wait for each person and level (a partial unique index, the same on both databases), that deleting a document removes its shares and looks and deleting a person removes everything of theirs, and runs it back and forth. The same API tests run on SQLite and on PostgreSQL 16: 604 tests pass on PostgreSQL, 603 on SQLite (plus 1 PostgreSQL-only check) |

To repeat the PostgreSQL test yourself:

```bash
TEST_DATABASE_URL=postgres://user:password@localhost:5432/postgres npm test -w @banglarmokh/api
```

Each test gets its own empty schema inside that database and removes it afterwards, so nothing of yours is touched.

## How to switch (step by step)

### Option A: you have no real data yet (simplest)

1. Create the database and a user. Example (as the PostgreSQL admin):

   ```sql
   CREATE USER banglarmokh WITH PASSWORD 'use-a-long-random-password';
   CREATE DATABASE banglarmokh OWNER banglarmokh;
   ```

2. In `apps/api/.env` change only this line:

   ```bash
   DATABASE_URL=postgres://banglarmokh:use-a-long-random-password@localhost:5432/banglarmokh
   ```

3. Create the tables: `npm run db:migrate`
4. Start the API as usual. Done.

### Option B: you already have people in SQLite

Do steps 1 to 3 above, then copy the data **once**:

```bash
npm run db:copy -- --from sqlite:./apps/api/data/banglarmokh.db --to postgres://banglarmokh:password@localhost:5432/banglarmokh
```

Example of what you see:

```
groups                        8 rows
users                        11 rows
...
posts                         7 rows
Done. 366 rows in 17 tables were copied and counted on both sides.
```

What the copy tool does, and why it is safe:

- It opens the SQLite file **read-only**. Your old data is never changed. Keep the file as a backup.
- It **refuses** to write into a PostgreSQL database that already has people in it. Run it once, into an empty database.
- It writes everything in **one transaction**. If anything goes wrong, nothing is kept.
- Before it saves, it counts the rows of every table on both sides. If one number differs, it stops.
- It does not copy the short-lived login codes. Nobody needs them after the switch.
- The first thing it does in the empty database is remove the 8 starter groups that the migration adds, because your SQLite file has its own copy of them.
- The password in the address is never printed.

**Stop the API while you copy**, so no one writes new data during the copy. Then start the API on PostgreSQL.

### Three things that people forget

1. **Keep the same `APP_SECRET`.** Phone numbers are stored only as a keyed hash made from this secret. If the secret changes, the hash of every phone number changes, and **nobody can log in to their old account any more** (the app would make a new empty account for them). Set `APP_SECRET` once and never change it. Keep a safe copy of it, away from the code.
2. **Copy the uploaded files too.** Photos, videos and voice messages are not in the database. They are in the `UPLOAD_DIR` folder. Copy that folder to the new server, or the pictures will be missing.
3. **Everyone stays logged in** after the copy (login sessions are copied), but only if the secret is the same. If the access tokens stop working, people simply log in again.

## Differences you should know

| Topic | SQLite | PostgreSQL |
|---|---|---|
| ids | text (UUIDv7, sorts by time) | `uuid` (same values) |
| dates | ISO text, `2026-12-01T10:00:00.000Z` | `timestamptz`, returned to the app in the same ISO format |
| counts | numbers | `bigint` is converted to a normal number |
| case-insensitive search | uses the `name_lower` column | same column, same behaviour |
| many writers at once | one writer at a time (WAL makes readers fast) | many writers: this is the reason to switch when the app grows |
| backups | see below | `pg_dump` |

## Backups

**SQLite (now).** Do not just copy the `.db` file while the API is running: recent changes may still be in the `-wal` file. Use the database's own backup command (needs the `sqlite3` tool):

```bash
sqlite3 apps/api/data/banglarmokh.db ".backup 'backup-2026-12-01.db'"
```

Also copy the `UPLOAD_DIR` folder. Test a restore once.

**PostgreSQL (later).**

```bash
pg_dump --format=custom --file=banglarmokh-2026-12-01.dump "postgres://banglarmokh:password@localhost:5432/banglarmokh"
# restore into an empty database:
pg_restore --dbname="postgres://banglarmokh:password@localhost:5432/banglarmokh_restore" banglarmokh-2026-12-01.dump
```

Run the backup every night, keep at least 7 days, and keep copies on a different machine.

## Security checkpoints for the database

- [ ] The database user for the app is **not a superuser**. It only needs to own its own database. Never use the `postgres` admin user in `DATABASE_URL`.
- [ ] The password is long and random, and lives only in the environment of the server. It is never in the code or in Git (`.env` is in `.gitignore`).
- [ ] PostgreSQL accepts connections **only from the API server** (firewall or private network), never from the whole internet.
- [ ] If the database is on another machine, use an encrypted connection: add `?sslmode=require` to the address.
- [ ] Phone numbers are never stored in clear text: only a keyed hash, plus the country. A leaked database does not leak phone numbers.
- [ ] Login codes are stored only as a keyed hash and live 5 minutes. Refresh tokens are stored only as a SHA-256 hash.
- [ ] Run `npm run db:migrate` **before** you start a new version of the API. The API never changes tables by itself while it runs.
- [ ] Back up before every update. Test the restore.
- [ ] The files in `UPLOAD_DIR` are not served with their original names and are not listed. They have random names.
- [ ] Delete account only **marks** the account as deleted for now. Add a job that removes the data after your waiting time (GDPR "right to be forgotten").

## Adding a table later

Add a new migration in `apps/api/src/db/sql/migrations.ts`. Use the `ID` and `TS` helpers for id and date columns so it works on both databases. Never edit an old migration after it ran somewhere. Then add the table to `schema.ts`, write the repo, and run the tests on both databases.
