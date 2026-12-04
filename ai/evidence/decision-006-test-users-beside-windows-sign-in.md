# Decision 006: Test Users Beside Windows Sign-In (UAT Only)

**Date**: 2026-11-30
**Decision Maker**: Hector Salazar
**Status**: Approved
**Impact Level**: MEDIUM

---

## Decision Statement

**While test users are switched on (UAT only), the sign-in page offers test accounts next to Windows sign-in. A portal
cookie carries every session. With test users off, which is the default and the production setting, the portal signs
people in with Windows exactly as before.**

---

## Context

- **The groups aren't ready.** The Supply Chain Workbench roles depend on AD groups (`pur-buyer`, `pur-manager`, a
  `pur-planner` still to be created, `rpt-supplychain`), and provisioning them is slower than expected.
- **Some testers can't use Windows sign-in at all.** Some are in Melbourne, on a domain that SRXGLOBAL does not trust.
  Verified 2026-11-27: `nltest /domain_trusts` lists only SRXGLOBAL. Windows sign-in can never let them in, whether on
  UAT or on a developer's machine.
- **IIS signs people in before the portal sees them.** SM-Portal has no login page of its own, so there was no place to
  add test accounts. Oskar can switch to test accounts with one setting (`AUTH_PROVIDER`) because it checks passwords
  itself.

---

## Options Considered

| Option | Outcome |
|---|---|
| Turn authentication off in UAT | Rejected. A buyer's lines are found from their account name, so anonymous users can't be scoped to their own lines. Edits couldn't be traced to a person. The UAT portal shows live company-100 data. |
| List people's own accounts in a UAT copy of `rbac-config.json` | Works only for SRXGLOBAL accounts, not Melbourne. |
| The browser's own sign-in box (HTTP Basic) for test accounts | Rejected in favour of a sign-in page: it has no sign-out, and it can't sit beside Windows sign-in. |
| **Sign-in page with test accounts beside Windows, switched by configuration** | **Selected.** |

---

## How It Works

- **Switch:** `TestUsers` in the server secrets file: `Enabled`, `ExpiresOn` (at most 90 days ahead), and `Users`
  (name, PBKDF2 password hash, role names from rbac-config). Invalid settings stop the portal at startup.
- **Test account sign-in:** `POST /auth/login` issues an HttpOnly, SameSite=Strict cookie. The name is `UAT\<name>`, and
  the roles are carried as `urn:smportal:test-user-role` claims, which `ReportAccess` honours. M3 RBAC never reads
  these claims.
- **Windows sign-in:** `GET /auth/windows` does the Windows handshake once, then copies the person's name and SIDs into
  the same cookie.
- **Page load:** `GET /auth/mode` and `GET /auth/me` never trigger a Windows challenge. Wrong passwords get a 400, not a
  401, because under IIS a 401 gets a Windows challenge added.
- **Ends on its own:** after `ExpiresOn` no test account can sign in, and open test sessions end too.
- **IIS:** while test users are on, the `/api` application has Anonymous Authentication **enabled** alongside Windows
  Authentication. A fallback policy makes every endpoint require a signed-in user unless it is marked anonymous.
- **Endpoints no longer anonymous:** `/debug/auth-schemes` now exists only in Development, and `GET /endpoints` and
  `GET /endpoints/{id}` now require sign-in.
- **Reporting-Service needs no change.** It trusts `X-SC-User`, strips the domain, and maps the name to MOVEX buyer
  codes.

---

## Consequences

- **Passwords cross the network in clear text.** UAT runs on HTTP. Mitigated by generated passwords used nowhere else, and a
  short `ExpiresOn`.
- **Passwords are memorable rather than strong** (changed 2026-11-30). Testers get two words and a number, such as
  `maple-river-47`, picked at random. The accounts are temporary and are dropped when the AD access exists, so the
  passwords need to be easy to remember rather than strong. The trade-off is about 370,000 possible passwords and no
  limit on login attempts, so an account's password could be guessed from the internal network in hours. This is accepted
  for UAT because UAT is reachable only from the internal network (confirmed by Hector Salazar, 2026-11-30), every attempt
  is audited, `ExpiresOn` is short, and the accounts reach only the Supply Chain module.
  Revisit (longer passwords or an attempt limit) if the accounts are kept longer or UAT becomes reachable from outside.
- **Test users reach the Supply Chain module only** (added 2026-11-30). The portal refuses them everywhere else, including
  Invoices, Exchange Rates, Reports and the M3 endpoints. Decision 007 gives AD users whose only roles are Supply Chain
  ones nearly the same limit (they keep Reports); the mechanism is shared (`PortalPolicies`). The home page and routes
  hide the other modules. The Reports tab inside Supply Chain stays off for test users too.
- **This is not a step towards Entra ID.** Entra sign-in redirects to Microsoft, so this password form would not be
  reused.
- **Removal:** switch off when the AD access exists (runbook, "Test Users in UAT").

## References

- Runbook: `docs/runbooks/IIS_DEPLOYMENT_RUNBOOK.md`, section "Test Users in UAT"
- Decision 007: `decision-007-supply-chain-staff-see-supply-chain-and-reports-only.md`
- Code: `src/Services/TestUsers.cs`, `src/Services/PortalSignIn.cs`, `src/Services/PortalPolicies.cs`,
  `src/Controllers/AuthController.cs`
- Tests: `tests/TestUsersTests.cs`, `tests/PortalAuthenticationTests.cs`, `frontend/src/services/authService.test.ts`,
  `frontend/src/services/sessionWatch.test.ts`
