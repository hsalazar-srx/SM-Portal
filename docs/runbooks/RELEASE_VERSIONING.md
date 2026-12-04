# Release Versioning

How SM-Portal's version is kept, when it changes, and what to do before and after a deploy to UAT. Reporting-Service
follows the same rules with its own number (its `docs/runbooks/release-versioning.md`). Background: decision 008.

---

## The two parts of a version

`v0.3.0 (3e4ed9e)`, as shown in the page footer:

| Part | Example | Set by | Tells you |
|---|---|---|---|
| **Release number** | `0.3.0` | You, once per release | Which release this is, in words people can use ("is 0.3.0 in UAT yet?") |
| **Commit** | `3e4ed9e` | The build, automatically | Exactly which code is running. Two builds of the same number from different commits are told apart. |
| **Local changes** marker | `(3e4ed9e, local changes)`, `-dirty` | The build, automatically | The frontend was built with uncommitted changes. **Never deploy such a build.** |

The commit identifies a build exactly without anyone remembering anything. The release number is for people, so it
changes only when you cut a release.

## Where the number lives

SM-Portal has two tools that each read their own file, so the number is written in two places. They must match, and
`VersionTests.TheBackendAndTheFrontend_CarryTheSameReleaseNumber` fails if they don't.

| File | Read by | Shown at |
|---|---|---|
| `Directory.Build.props` (`<Version>`) | the .NET SDK, for the backend | `GET /version` → `portal: "0.3.0+3e4ed9e"` |
| `frontend/package.json` (`"version"`) | Vite, for the page | the footer, `version.json`, feedback's `app` |

Reporting-Service has its own number in its own `Directory.Build.props`, reported by its health and by `/version` as
`reporting`.

## Which number to choose (Semantic Versioning)

| Change in the release | Bump | Example |
|---|---|---|
| Fixes only; nothing new for people | PATCH | 0.3.0 → 0.3.1 |
| Something new or changed for people: a slice, a wave, a new tab or column | MINOR | 0.3.1 → 0.4.0 |
| A deliberate break: a removed feature or an API other systems call changed incompatibly | MAJOR | 0.x → 1.0.0 |

- **Never reuse a number.** A number that reached UAT is spent, even if that deploy was rolled back.
- **A schema upgrade or a dependency on the other repo is not a MAJOR by itself.** Write it in the changelog
  (see below) so whoever deploys knows the order and that it is one-way.
- **0.x:** SM-Portal is below 1.0. A reasonable moment for 1.0.0 is the Supply Chain Workbench going live for
  buyers in production; until then MINOR carries new features.

## Procedure

```mermaid
---
config:
  theme: light
  layout: elk
  look: classic
---
flowchart LR
    A["1. Choose the number"] --> B["2. Set it in both files"]
    B --> C["3. Changelog"]
    C --> D["4. Tests"]
    D --> E["5. Release commit"]
    E --> F["6. Build from a clean tree"]
    F --> G["Deploy to UAT<br/>(IIS runbook)"]
    G --> H["7. Check the versions"]
    H --> I["8. Tag and push the tag"]
    H -- "a problem" --> J["Fix, then PATCH:<br/>back to 1"]
```

**The number is stamped when the code is built, so it changes before the build, not after the deploy.** After the
deploy you only check and tag.

### Before building

1. **Choose the number**, using the table above. Also decide the Reporting-Service number if it is released with
   this one.
2. **Set it in both files:**

   ```powershell
   cd frontend
   npm version 0.3.0 --no-git-tag-version   # updates package.json and package-lock.json; makes no commit or tag
   cd ..
   # then edit Directory.Build.props: <Version>0.3.0</Version>
   ```

3. **Changelog.** In `CHANGELOG.md`, rename `## Unreleased` to `## 0.3.0 - <date>` and start a new empty
   `## Unreleased` above it. Under the release, keep or add:
   - **Requires:** the oldest Reporting-Service release it works with, for example "Reporting-Service 1.1.0 or later
     (feedback endpoints)".
   - **One-way:** anything an older build cannot undo, for example "Workbench store upgraded to schema 3".
4. **Tests:** `dotnet test tests/MovexPortal.Tests.csproj` and, in `frontend/`, `npm test`. `VersionTests` catches
   the two files disagreeing.
5. **Release commit:** `chore(release): v0.3.0`, containing only the two version files, `package-lock.json` and
   the changelog.
6. **Build from a clean tree.** `git status` must show nothing to commit. Then build as the IIS runbook says, and check
   `frontend/dist/version.json`:

   ```json
   { "version": "0.3.0", "commit": "<the release commit>", "dirty": false, "built": "..." }
   ```

   `"dirty": true` means something was not committed: commit it or discard it, then build again.

### After deploying to UAT

7. **Check the versions**, signed in to UAT:
   - The footer shows `v0.3.0 (<commit>)`, with no "local changes".
   - `GET /api/version` shows `portal: "0.3.0+<commit>"` and `reporting` with the Reporting-Service release you meant
     to pair it with (not `null`).
   - Open **Share feedback** in Supply Chain. Under "Sent with it", the Versions line shows the page, portal and
     Reporting builds you expect.
8. **Tag the deployed commit**, only once step 7 passes, so that a tag always means "this ran in UAT":

   ```powershell
   git tag -a v0.3.0 -m "UAT <date>: <one line on what the release brings>"
   git push origin v0.3.0
   ```

   Then tell the testers the release number: their feedback carries it, so an item names the release it was seen on.

### When UAT finds a problem

- **Fix it, and release the next PATCH (0.3.1) from step 1.** Don't move a tag or rebuild a spent number.
- **Rolling back** follows the IIS runbook. The footer then shows the older release again, and open tabs offer a
  reload.

### Promoting to production

- **Deploy the same tagged commit; it keeps its number.** If anything changes between UAT and production, it's a new
  release with a new number, and it goes through UAT first.
- **A UAT release deployed from a feature branch** keeps its tag even when the branch is squash-merged and deleted
  later. If the merged commit on `master` differs from the tagged one, cut a new PATCH from `master` for production.

---

## Quick reference

| Question | Answer |
|---|---|
| Where do I see what is running? | Footer (page); `GET /api/version` (portal and Reporting-Service); feedback "Sent with it" |
| The footer says "local changes" | Built from uncommitted work. Rebuild from a clean tree before anyone tests it. |
| `reporting` is `null` in `/version` | Reporting-Service can't be reached, or its build predates the version field (a5416b9). |
| A tester says "it still looks old" | Their tab predates the deploy. The newer-version banner offers a reload within 15 minutes, or when the tab is reopened. |
| Do I bump for a docs-only change? | No release, no bump: nothing was deployed. |
