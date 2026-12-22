# 0046. SSO only signs in to a linked account and a proven domain

- Status: proposed
- Date: 2026-12-12
- Completes: 0016 and 0019 (the part about finding the account by email)

## Context

SSO login (OIDC and SAML) found the person by the email the provider sent. Whoever owns a
workspace configures their own provider, so they could claim any email, including that of someone who already had
an account on the server, and sign in to it (#688). The SSO domain list was also only declared: any
workspace could say `acme.com` was theirs. And the OIDC `state` was not tied to the browser that
started the login.

## Decision

- Each account stores, per workspace, the SSO identity that uses it (`sso_contas`: origin and subject). The
  origin is the fingerprint of the configuration (issuer and client in OIDC, entry point and certificate hash in SAML);
  the subject is the `sub` or the `NameID`. Changing the provider makes old links stop being valid.
- SSO signs in to an account only if it is linked to that identity, or if it was created by that workspace's own SSO or SCIM
  (`dona`). An account that already existed does not sign in by email: the person signs in with the password and links
  SSO in Account settings, and the provider's email has to be theirs.
- Only the workspace that proved the domain of the account's email links SSO to it: whoever controls the provider claims
  any email, so being a member is not enough. Linking starts only through `POST /api/sso/:ws/ligar` from the broto screen
  (Lax session cookie, `Sec-Fetch-Site` from another site refused), which returns the provider's address;
  never through `GET`.
- The link holds as long as the domain of the account's email stays proven by that workspace: a loose domain
  or one proven by another makes SSO stop signing in to it, until it is proven again.
- The SSO domain is proven by DNS: TXT record `_broto-chat.<domain>` with
  `broto-chat-verificacao=<token>`. A proven domain belongs to one workspace only. Without a proven domain there is no
  account creation, SSO requirement or discovery by email.
- The OIDC `state` goes in a `broto_sso` cookie (httpOnly, SameSite=Lax, 10 minutes, only on `/api/sso`) and the
  return checks both with constant-time comparison.

## Consequences

- A workspace owner does not take over anyone's account through SSO.
- Accounts created by SSO before this change have no link and the server does not yet have "forgot password".
  Whoever only signed in by SSO needs a password (own issue for the recovery path) before linking
  SSO. The error text states the path.
- Missing: the screen to prove a domain and the button to link SSO (own issue for the web).
- Left for later: tying the SAML `RelayState` to the browser and having SCIM not add an existing account on an
  unproven domain (own issues).

## Adjustments after review (#712)

- **Domain race:** when two workspaces prove the same domain at the same time, the unique index keeps only the first and the other gets 409, never 500.
- **Reverification:** every 6 hours the server checks again the TXT of each proven domain. If the record disappears in two checks in a row, the domain stops being valid and the fact goes into the trail. A network error releases nothing. Proving again is just checking the same record.
- **Parallel tabs:** the cookie that ties login to the browser has one name per login (`broto_sso_<start of state>` in OIDC, `broto_saml_<start of secret>` in SAML). Two logins in different tabs do not cancel each other.
- **Pending state in memory:** the OIDC `state` (`Pendentes`) and the SAML link request (`ligandoSaml`) live only in the process memory and expire in 10 minutes. With a single instance, which is today's design, that is enough. With more than one instance (#218), this state needs to go to the database or to session affinity before turning on the second.
