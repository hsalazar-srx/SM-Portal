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

SM-Portal has two tools that each read their own file, so the number is written in two places.
- `scripts/Release.ps1 prepare` writes both.
- They must match, and `VersionTests.TheBackendAndTheFrontend_CarryTheSameReleaseNumber` fails if they don't, as does
  the pull request check.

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

## Procedure: `scripts/Release.ps1`

```mermaid
---
config:
  theme: light
  layout: elk
  look: classic
---
flowchart LR
    W["Each pull request:<br/>a line under Unreleased<br/>(Release check workflow)"] --> P["Release.ps1 publish"]
    P -- "needs a number" --> R["asks for it, suggests one;<br/>sets both files, files the changelog,<br/>asks Requires, tests, commits"]
    R --> B
    P -- "number ready" --> B["builds; checks both stamps;<br/>tags v&lt;n&gt; locally"]
    B --> D["Deploy to UAT<br/>(IIS runbook)"]
    D --> C["Release.ps1 confirm:<br/>compares what UAT shows,<br/>checks Requires, pushes the tag"]
    C -- "a problem" --> F["Fix + changelog line,<br/>publish again: next PATCH"]
```

**The number is stamped when the code is built, so it changes before the build, not after the deploy.** One script
does the steps and refuses the mistakes. Reporting-Service has the same script; `scripts/release.config.psd1` holds
what differs.

### While working

- **Each pull request adds a line under `## Unreleased` in `CHANGELOG.md`:**
  - what people get;
  - anything **one-way** (an older build cannot undo it);
  - **Requires:** when it needs a Reporting-Service change.
- **The Release check workflow** (`.github/workflows/release-check.yml`) fails a pull request when:
  - it changes shipped code (`src/`, `frontend/` outside tests, `config/`) without a changelog line;
  - its version files disagree;
  - its number goes down or reuses a tag.
- **If people get nothing from a change,** put `[no changelog]` in a commit message.
- **Run the same check locally** with `.\scripts\Release.ps1 check -PullRequest`.

### Build for UAT

```powershell
.\scripts\Release.ps1 publish -Output C:\Deploy\SM-Portal-Release    # default output: publish\ (git-ignored)
```

1. **It checks the tree:** it refuses uncommitted changes, and untracked files under `src/`, `frontend/` or
   `config/`.
2. **It asks for a release number when the build needs one.** That happens when Unreleased has entries, when the
   current number is spent (tagged at another commit), or when the number is lower than a released one.
   - It suggests a number from the commits since the last tag: `feat` → MINOR, otherwise PATCH, `!` or
     `BREAKING CHANGE` → MAJOR (MINOR while below 1.0). Enter accepts the suggestion.
   - It refuses a number that isn't higher than the current one and every tag.
   - It asks for the oldest Reporting-Service release this one needs, unless the Requires line already names one. It
     writes "Reporting-Service 1.1.0 or later" on that line.
   - It sets the number in `Directory.Build.props` and `frontend/package.json` (with `package-lock.json`).
   - It files Unreleased under `## 0.3.0 - <date>`.
   - It runs `dotnet test tests/MovexPortal.Tests.csproj` and `npm test`.
   - It commits `chore(release): v0.3.0`, containing only those files. If a test fails, it puts the files back.
   - `.\scripts\Release.ps1 prepare` does this step on its own.
3. **It builds the page** (`npm run build`; add `-Install` for `npm ci` first). It checks that
   `frontend/dist/version.json` says `0.3.0`, this commit, and `"dirty": false`.
4. **It publishes the backend.** It checks that `MovexPortal.API.dll` is stamped `0.3.0+<this commit>`.
5. **It tags the commit `v0.3.0` locally.** From then on the number is spent: building other code under it is
   refused.

Then deploy as the IIS runbook says: the backend from the output folder, the page from `frontend/dist`.

### After deploying to UAT

```powershell
.\scripts\Release.ps1 confirm      # asks for the versions UAT shows
```

1. **Paste what UAT shows,** signed in:
   - the footer (`v0.3.0 (4ab0516)`) or `portal` from `GET /api/version`;
   - then `reporting` from the same response.
2. **It refuses when:**
   - the build had local changes;
   - that commit doesn't carry the number and its changelog entry;
   - the tag points elsewhere;
   - the Reporting-Service release is older than **Requires**.
3. **Otherwise it pushes the tag** (asking first). It can run on another clone than the one that built, after a
   `git fetch`.
4. **Open Share feedback in Supply Chain,** and check the Versions line under "Sent with it".
5. **Tell the testers the release number.** Their feedback carries it, so an item names the release it was seen on.

**Read-only check at any time:** `.\scripts\Release.ps1 check` says whether this commit can be built for UAT, and
why not.

### When UAT finds a problem

- **Fix it, add the changelog line, and `publish` again.** It asks for the next PATCH (0.3.1), because the old
  number is spent. Don't move a tag.
- **A number tagged by `publish` that never reached UAT** (the deploy was abandoned) can be freed: delete the local
  tag with `git tag -d v0.3.0`. Do this only if the tag was never pushed.
- **Rolling back** follows the IIS runbook. The footer then shows the older release again, and open tabs offer a
  reload.

### By hand, if the script can't run

1. Set both files: `npm version <n> --no-git-tag-version` in `frontend/`, then `<Version>` in
   `Directory.Build.props`.
2. File Unreleased under the number.
3. Run the tests.
4. Commit `chore(release): v<n>`.
5. Build from a clean tree, and check `version.json`.
6. Check the versions after the deploy.
7. Run `git tag -a v<n>` and `git push origin v<n>`.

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
| `publish` says the number is spent | Code changed since that number was built. Add the changelog line; `publish` asks for the next number. |
| The pull request check fails on the changelog | Add a line under `## Unreleased`, or `[no changelog]` in a commit message if people get nothing. |
| `confirm` says Reporting-Service is too old | Deploy the Reporting-Service release named under **Requires** first, then run `confirm` again. |
