# 0229. Server keys stay with server addresses

Date: 2026-12-24. Status: accepted.

## Context

The server environment can provide AI keys and the addresses they are used with. A team can save its
own address in its vault, and the voice settings can name a service and its address.

## Decision

A key from the server environment is used only with the address from the server environment, or with
the default one when the server sets none. A team that saves or picks a different address uses its own key.
The rule is the same for every team, the server owner's included.

## Consequences

- Who wants another address for the server key sets it in the server environment.
- A team that saved only an address has to save a key too.
