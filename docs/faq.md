# Questions before you try broto.chat

## What is broto.chat?

A team of agents that works on routines and starts out asking for your ok before anything risky.
You can put each agent in an isolated container.

## Where does it run?

On your computer, with the app for Mac, Windows and Linux, or on a server of yours. It does not
depend on a cloud of ours. The broto.chat cloud has not opened yet.

## What is the license?

AGPL-3.0. Outside contributions come in through the [contributor agreement](../CLA.md). The name
and the mascot are trademarks of broto.chat: the code license does not let you use either one in
another product ([NOTICE](../NOTICE)).

## Where does my data live?

In a folder of yours, with a SQLite database. Logins and keys saved in the vault are encrypted
there. What an agent reads to do its work goes to the model you choose, including the backup model
if you set one. If every model you set is local (Ollama), nothing goes to a model in the cloud.

## What about memory?

Each agent keeps what you ask it to remember, and you can edit or delete it. Similarity search
exists, is off by default and needs Ollama.

## Do agents ask before acting?

Yes. It starts out asking for your ok, and you loosen it when you want. On a new install, terminal
commands and risky actions wait for your ok, and so do messages, money and changes to the team.
With no answer, the request stays waiting.

## Are agents isolated?

Not by default. An agent works on the same machine broto.chat runs on. You can put each agent in an
isolated Docker container. You can also use another machine.

## What are the limits?

It runs as a single process, with the database in a single file. It serves a team well, but it does
not spread across several servers yet and has no Postgres. The app is not signed by Apple or
Microsoft yet, and the phone app is not in the stores yet.

## What happens on update?

On a server set up by our installer, the database is copied before the switch. If the new version
does not start, the previous one comes back by itself.
