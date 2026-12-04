## Summary
<!-- Why this change is needed, then what it does. 1-3 sentences. -->

## Type of Change
- [ ] Bug fix (`fix`)
- [ ] New feature (`feat`)
- [ ] Refactor / chore / test
- [ ] Documentation or ADR
- [ ] Breaking change (API contract, config schema, role names or AD group mappings)

## Related
Closes #(issue number) · ADR / vault learning:

## Changes Made
-

## Testing
<!-- Paste results, e.g. "dotnet test: 142 passed". -->
- [ ] Test written first, then the change
- [ ] `dotnet test tests/MovexPortal.Tests.csproj` passes
- [ ] `npm run lint` and `npm run build` pass (if `frontend/` changed)
- [ ] Config changes (`config/*.json`) covered by a test that loads the real file
- [ ] Manual check — environment and steps:

## Release
<!-- The "Release check" workflow runs scripts/Release.ps1 check -PullRequest on this PR. The release number is not set
     here: Release.ps1 prepare asks for it before a UAT build (docs/runbooks/RELEASE_VERSIONING.md). -->
- [ ] `CHANGELOG.md` → `## Unreleased` says what people get from this change (or a commit says `[no changelog]`)
- [ ] Needs a Reporting-Service change: the Unreleased **Requires:** line says which
- [ ] One-way changes and new settings are noted under Unreleased

## Checklist
- [ ] New or changed endpoints have an RBAC check, audit logging and masked sensitive fields
- [ ] No secrets, PII, customer identifiers or hardcoded URLs / M3 company numbers
- [ ] Deployment impact noted (server config, `web.config`, env vars) — or none
- [ ] Docs, runbook or ADR updated where behaviour or decisions changed
- [ ] Self-review done; no `TODO` without a reference

## Screenshots
<!-- UI changes only: before / after. -->

## Notes for Reviewers
<!-- Where to focus, rollback steps if risky, known limitations, follow-ups. -->
