# 0117. VPS step by step in the welcome screen and on the phone

Date: 2026-12-16 · Status: accepted

## Context

The desktop app's welcome screen showed the installer command with no options. Without `--dominio` or `--tailscale`, the server listens only on the VPS itself and opens through an SSH tunnel: the address at the end does not work for another computer's app or for the phone, which only connects over HTTPS outside the home network. The phone's sign-in screen talked only about the computer and answered any bad link with the same sentence.

## Decision

- Installing on a server first asks how the team will reach the broto: with a domain, through Tailscale, or just me over SSH. The command comes out built with the right option (`packages/tipos/src/instalarServidor.ts`), with what to do beforehand (point the domain and open 80 and 443, or install Tailscale) and where the address to sign in appears. A domain that is not a domain does not become a command.
- The instructions for another person come out the same way and say how to sign in on the app and on the phone.
- On the phone, the steps talk about the broto on the computer or on the VPS. The bad link now gets the reason: an address without HTTPS outside home, the broto's address in place of the QR link, or an expired QR. A server that is down says which address did not respond.

## Consequences

- The domain path is the default: it is the only one that serves the team and the phone without installing anything extra.
- The built command comes from the app's main process: the welcome page does not build terminal text.
