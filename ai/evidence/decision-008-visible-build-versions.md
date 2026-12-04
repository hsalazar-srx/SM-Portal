# Decision 008: Every Build Says Which It Is, and an Open Tab Learns of a Newer One

**Date**: 2026-12-04
**Decision Maker**: Hector Salazar
**Status**: Approved
**Impact Level**: LOW

---

## Decision Statement

**The portal shows which build is running, and feedback records it.**

| Part | Version shown as | Where it comes from |
|---|---|---|
| Page (frontend) | `0.2.0+4af23a7` | `package.json` version plus the git commit. `-dirty` marks a build made with uncommitted changes in `frontend/`. |
| Portal (this backend) | `1.0.0+4af23a7` | The informational version the .NET SDK stamps: assembly version plus commit |
| Reporting-Service | `1.0.0+d7bfb3d` | The `version` field of its `/api/v1/health` |

**An open tab checks whether a newer page has been deployed,** and offers a reload when one has.

---

## Why

- **UAT feedback must say what it was seen on.** Without it, IT can't tell whether a report is about a bug already fixed,
  or about a build not yet deployed.
- **Each Workbench slice changes the portal and Reporting-Service together.** Deploying one without the other, for
  example a page that knows `NOT_SENT` against a service that doesn't, is a likely class of bug. With the versions side
  by side, it can be spotted.
- **A tab left open after a deploy keeps running the old JavaScript against the new servers.** Buyers keep the
  Workbench open all day, so this is the commonest mismatch.

---

## Options Considered

| Option | Outcome |
|---|---|
| **Version plus commit, stamped at build time** | **Selected.** No manual step, so it can't be forgotten. |
| A version number bumped by hand per release | Not on its own. It is forgotten, and two builds of one number differ. The semver stays, as a label for people. |
| Only the frontend's version | Rejected. It doesn't show a portal and Reporting-Service deployed from different commits. |
| Force a reload when a newer build is found | Rejected. It would lose a Details note being typed. The person chooses; the banner returns 15 minutes after "Later". |

---

## How It Works

- **Build stamp:**
  - `frontend/vite.config.ts` defines `__APP_BUILD__` (version, commit, dirty, built) and writes the same object to
    `dist/version.json`.
  - Read through `frontend/src/lib/buildInfo.ts`.
  - A bare dev server shows "development build".
- **Footer:** `PageFooter` shows `v0.2.0 (4af23a7)`, with the build time as a tooltip.
- **Server versions:**
  - `GET /version` (`VersionController`, `SignedIn`, so test accounts can send feedback) returns
    `{ portal, reporting }`.
  - `reporting` comes from Reporting-Service's health, with a 5-second limit, and is null if that can't be read.
- **Feedback:** the panel sends `app`, `portal` and `reporting` with every item, and shows them under "Sent with it".
- **Newer build:** `NewVersionBanner` fetches `version.json` uncached when the tab comes back into view, and every 15
  minutes. It offers Reload when the build on the server differs: another commit, other local changes, or a later
  build time.

---

## Consequences

- **A build made from uncommitted changes says so** (`-dirty`, "local changes"). Deploying to UAT from a committed tree
  avoids it.
- **`version.json` must be deployed with the rest of `dist/`.** It is, because `npm run build` writes it there. If it
  is missing, the check finds nothing and stays quiet.
- **The release number is chosen by a person, once per release, before the build.** It goes in
  `Directory.Build.props` and `frontend/package.json`, which a test keeps equal; SM-Portal starts at 0.2.0 and
  Reporting-Service at 1.0.0. `CHANGELOG.md` records each release.
- **`scripts/Release.ps1` does the steps, and refuses the mistakes** (2026-12-04, the same script in both repos):
  - `publish` asks for a number when the build needs one, and refuses a spent or lower one;
  - it refuses uncommitted work, and checks both stamps;
  - `confirm` checks what UAT shows, including the Reporting-Service release against **Requires**, then pushes the
    `v<number>` tag;
  - a pull request workflow checks the changelog and numbers.

  The number isn't asked per pull request, because several pull requests go into one UAT release. Procedure:
  `docs/runbooks/RELEASE_VERSIONING.md`.

## References

- Decision 007, whose list of controllers open to test accounts now includes `VersionController`
- Reporting-Service `src/Reporting.Api/BuildVersion.cs` and `docs/supply-chain/08-feedback.md`
- Code: `src/BuildVersion.cs`, `src/Controllers/VersionController.cs`, `src/Services/ReportApiClient.cs`
  (`GetServiceVersionAsync`), `frontend/src/lib/buildInfo.ts`, `frontend/src/components/NewVersionBanner.tsx`,
  `frontend/src/services/versionService.ts`
- Tests: `tests/VersionTests.cs`, `tests/PortalAuthenticationTests.cs`, `frontend/src/lib/buildInfo.test.ts`,
  `frontend/src/services/versionService.test.ts`, `frontend/src/components/supply-chain/feedback.test.ts`
