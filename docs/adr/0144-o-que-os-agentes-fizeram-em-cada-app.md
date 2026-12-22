# 0144. What the agents did in each app: the last use in the list and the log of each call

Date: 17/12/2026 · Status: accepted

## Context

In the app list you could see who had access to each connection, but not whether it was used. In the detail there was also no way to know what the agents had done through it. The effects log keeps only writes, per run, to resume without repeating. It does not answer "what did Teo do on GitHub this week?" nor "is this app failing?".

## Decision

1. **Each call to an app tool is recorded** in the `conexao_usos` table. It stores:
   - the tool and the title;
   - the agent, the run and the conversation;
   - whether it reads or changes something;
   - whether it worked, with the error when it failed;
   - how long it took.

   The recording happens around the call, in the engine. If it fails, the action goes on anyway. The log keeps 90 days and goes away together with the connection.
2. **In the app list**, each connection shows when it was last used, how many calls it had in the week and how many failed. When half or more of the week's calls fail (and at least two failed), the row is flagged for attention.
3. **In the connection detail**, the "What the agents did" section lists the last 50 calls: who made it, when, how long it took and whether it worked. Each one leads to the conversation. The filter shows all, only those that change something or only those that failed.
4. The log does not keep the arguments or the result. Those stay in the conversation, with its permissions.

## Consequences

- Whoever can see the workspace apps sees the log: the tool title, the agent and the error.
- One extra write per app call: a small row in SQLite, and the 90-day cleanup runs in the recording itself.
