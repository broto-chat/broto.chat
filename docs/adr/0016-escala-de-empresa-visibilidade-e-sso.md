# 0016. Company scale: visibility by scope and SSO through OIDC

- Status: accepted (open ends resolved in [0019](0019-scim-saml-e-escopo-completo.md))
- Date: 2026-12-10

## Context

broto.chat serves the solo user, the small team and the company with several departments,
hundreds of agents and hundreds of people. In a large company, each person does not need to and
should not see all the agents. And login has to be the company's, with whoever leaves the provider
losing access.

## Decision

**Visibility in three scopes.**
- The whole team.
- Their departments: the ones the person belongs to, leads or covers.
- Only their agents: the ones they look after or created.

In any scope the person sees the main agent and the agents of the conversations they are in. The
workspace chooses the default, and each person can have their own. Owner, admin and whoever has
the new "See the whole team" permission see everything. Seeing is not being able: what each one
does stays in the roles.

**The server filters.** The dashboard, the agent page, approval requests and requests between
agents respect the scope. The rule is a pure function in `@broto/tipos` (`agentesVisiveis`), and
the agents of the person's conversations come from a single query.

**SSO through OIDC**, with no dependencies. It works for Google Workspace, Microsoft Entra, Okta,
Keycloak and Auth0.
- The flow is the code flow with PKCE and a single-use state, valid for 10 minutes.
- The id_token is verified with WebCrypto (RS256 and ES256): signature by the JWKS, with a new
  fetch if the key rotated, and also issuer, audience, validity, nonce and verified email.
- The client secret stays encrypted in the database and never returns to the browser. Whoever does
  not manage the settings only sees whether SSO is on.
- By domain: whoever has a company email sees "Sign in with the company login". With "SSO only",
  the password stops working for those domains.
- Automatic join: whoever arrives becomes a member with the chosen role.
- Provider groups (`groups` or `roles` claims) become team roles and departments at every login.

## Consequences

- A company turns on SSO, defines the departments and groups and chooses the default scope. Whoever
  joins already lands in the right department, seeing only what is theirs.
- SAML is left out: the market providers offer OIDC. SCIM (removing whoever left the company
  without waiting for the next login) is the next step.
- Less used read routes (global search, audit) do not filter by scope yet; the audit already asks
  for its own permission.
- Login only counts with `email_verified` equal to `true` (or the text `'true'`, which some
  providers send). If the field does not come, the login is refused. Providers that do not send
  the field (Azure AD, for example) must be configured to send it; an exception per workspace
  would be a new decision.
