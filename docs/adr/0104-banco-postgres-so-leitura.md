# 0104. Read-only Postgres database

- Status: accepted
- Date: 2026-12-15
- Related: 0096 (vault on screen), 0098 (vault tied to the site)

## Context

A good part of the questions a team asks an agent ("how many customers joined this week?", "why did
order 123 get stuck?") is answered in the product's database. Without access, the agent asks a
person to run the query and paste the result, or gets a terminal with the database URL in a variable
and can do anything with it.

## Decision

1. **The address lives in the vault**, as a key (`postgres://usuario:senha@host:5432/banco`), with
   the same rule for who can use it. The agent never sees the address; the password does not come
   back, not even in an error.
2. **`banco_consultar` tool**, in the Vault group with write access (the same one that allows using
   keys in commands): the item name and a query.
3. **Three locks before the database sees the query**: a single statement (a semicolon outside text
   and comments is refused), starting with SELECT, WITH, TABLE, VALUES, EXPLAIN or SHOW; no
   `SELECT INTO`; and functions with effects outside the transaction (ending a connection, reading a
   server file, `set_config`, `dblink`, large objects, advisory locks) do not run.
4. **In the database**: a `READ ONLY` transaction, with a `statement_timeout` of 15 s and a
   `lock_timeout` set before any part of the query (after that the transaction cannot write again);
   the SELECT is wrapped in a `LIMIT 201`, and the response carries up to 200 rows and 20 thousand
   characters, marked as outside data.
5. **The database role still rules.** The list of forbidden functions is a list of names and does
   not cover everything Postgres has (other functions, extensions, functions created in the database
   itself). The real barrier is the database role: read-only and without `pg_read_server_files`,
   `pg_write_server_files` or `pg_execute_server_program`. The locks here are a second line, and the
   list also refuses `pg_sleep*` and the `*_to_xml` family, which runs a query received as text; the
   vault screen asks for a read-only database user when the value is a Postgres address.

## Consequences

- The agent answers about the data without asking anyone, and without a terminal.
- Postgres only for now; another database would come in with the same tool format.
- The test runs against a real Postgres when the binaries exist on the machine (outside root).
