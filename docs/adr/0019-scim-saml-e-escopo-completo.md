# 0019. SCIM, SAML and view scope everywhere

- Status: accepted
- Date: 2026-12-10

## Context

ADR 0016 left three open ends for large companies: whoever left the company only lost access at
the next login; providers that only speak SAML were left out; and less used lists (audit, brain,
tasks, routines, deliveries) still showed everything to someone with a restricted scope.

## Decision

**SCIM 2.0** at `/scim/v2/<workspace>`, for Okta, Entra, Google and JumpCloud.
- One token per workspace, shown once. We store only the hash and compare in constant time.
  Generating another invalidates the previous one, and it can be revoked. SCIM also has to be
  turned on in the settings.
- Users are people: create, search by `userName eq`, PUT, PATCH and DELETE. PATCH accepts both
  formats providers send (`path: active` with text and `value: {active}`).
- `active: false` or DELETE removes the person from the team at once. History, conversations and
  agents stay. An owner does not leave through SCIM: ownership is transferred on the screen.
- Whoever was once a member can still be found by email, so the provider reactivates instead of
  duplicating.
- Groups are departments: list, create (or find by name), change members and rename. Deleting the
  group removes the people from the department, but the department stays (agents and rules live
  in it).
- Everything goes to the audit as "SCIM: …".

**SAML 2.0** with `@node-saml/node-saml`. XML signing is the kind of thing you do not write by
hand.
- SSO gained `protocolo` (oidc or saml). The login start is a single one and the protocol decides
  the path.
- Broto publishes its own metadata (entity ID and ACS) to register with the provider.
- Responses need an assertion signed by the configured certificate, the right issuer, audience,
  validity and `InResponseTo` of a request made by broto in the last 10 minutes.
- After validation, the same provisioning as OIDC: domain, automatic join, role of whoever
  arrives and groups (`groups`, `memberOf` and Microsoft's claims) becoming roles and departments.
  Provisioning became a single function for both protocols.

**Scope everywhere.** With a restricted scope, only what belongs to an agent the person sees, or
to no agent, shows up:
- agents, runs, tasks, routines, deliveries and skills;
- department notes in the brain and in the brain search, only for whoever sees the department;
- in the audit, what the person themselves did and what involves a visible agent (who acted, the
  agent cited, the owner of the run or routine).

The screen's global search already used the dashboard, which already filtered.

## Consequences

- A company turns someone off at the provider and access disappears at once, without waiting for
  the next login.
- SAML-only providers (ADFS, old Entra and Okta setups) get in.
- A new dependency on the server (`@node-saml/node-saml`, with `xml-crypto`), at a pinned version.
- The tests use a truly signed SAML response, with a certificate generated on the spot.
- Updates the open ends of ADR 0016.
