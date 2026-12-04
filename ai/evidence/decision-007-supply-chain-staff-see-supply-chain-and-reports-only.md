# Decision 007: Supply Chain Staff See the Supply Chain Module and Reports Only

**Date**: 2026-11-30
**Decision Maker**: Hector Salazar
**Status**: Approved
**Impact Level**: MEDIUM

---

## Decision Statement

**A person whose only portal roles are Supply Chain ones reaches the Supply Chain module and Reports, and nothing else.
This applies in production and UAT. Anyone who holds any other portal role keeps every module.**

---

## Who It Applies To

A person is **Supply Chain only** when both are true:

1. They hold a Workbench role: `SupplyChain_Buyer`, `SupplyChain_Planner` or `SupplyChain_Manager` (today from
   `pur-buyer`, `pur-manager` and `pur-admin`).
2. Every role they hold is one of those three, `Reporting_SupplyChain` or `Reporting_SupplyChain_Management`.

| Person | Supply Chain | Reports | Invoice Extract, Exchange Rates, M3 endpoints |
|---|---|---|---|
| Supply Chain only | Yes | Yes, only the reports their roles allow | No |
| UAT test account (decision 006) | Yes | No | No |
| Anyone else, including people with no portal role | Yes, if they hold a Workbench role | As their roles allow | Yes, as before |

Roles come from `config/rbac-config.json`, matched by group SID as for Reports (`ReportAccess`).

---

## Options Considered

| Option | Outcome |
|---|---|
| Limit everyone who holds a Supply Chain role | Rejected. Admins and people with finance, IT or report roles would lose modules they use. |
| **Limit only people whose roles are all Supply Chain ones** | **Selected.** |
| Also take Reports away from them | Rejected. Reports is today the only way to run the Supply Chain reports: the module's own Reports tab is not built yet (slice 6). |
| Apply only while UAT test users are on | Rejected. This is an access rule, not a testing switch. |

---

## How It Works

- **`SupplyChainAccess.SupplyChainOnly`** applies the rule above. It is always true for a test account.
- **Policies (`src/Services/PortalPolicies.cs`):**
  - A plain `[Authorize]` uses the default policy, which refuses Supply-Chain-only people and test accounts. This covers
    Invoices, Exchange Rates and the M3 endpoints.
  - `SupplyChainController`, the Windows sign-in check `/auth/test` and `VersionController` (decision 008) use
    `SignedIn`.
  - `ReportsController` uses `Reports`, which refuses only test accounts.
  - A new module is closed to Supply-Chain-only people unless it names one of these policies.
    `PortalAuthenticationTests` lists every controller that does.
- **The home page** reads `supplyChainOnly` from the sign-in answer (`/auth/test`, `/auth/me`, `/auth/login`,
  `/auth/windows`). It disables the Invoice Extract and Exchange Rates tiles, and their routes go back to the home page.

---

## Consequences

- **`pur-admin` members with no other role are Supply Chain only.** `pur-admin` maps to `SupplyChain_Manager` alone. If
  they need Invoices or Exchange Rates, give them a role that grants it.
- **A group that can't be resolved at startup counts as not held.** `ReportAccess` logs it. Someone whose only other
  role comes through such a group would be treated as Supply Chain only until it resolves.
- **The rule reads only rbac-config roles.** Invoice Extract and Exchange Rates have no role of their own. "Keeps every
  module" means "holds some other portal role", not "is allowed invoices".

## References

- Decision 006 (test users), which shares the mechanism
- Code: `src/Services/SupplyChainAccess.cs`, `src/Services/ReportAccess.cs` (`RolesHeldBy`),
  `src/Services/PortalPolicies.cs`, `frontend/src/App.tsx`, `frontend/src/components/WelcomePage.tsx`
- Tests: `tests/SupplyChainAccessTests.cs`, `tests/PortalAuthenticationTests.cs`, `frontend/src/services/authService.test.ts`
