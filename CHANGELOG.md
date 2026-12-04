# Changelog

What each SM-Portal release brings, newest first. Add a line under **Unreleased** with each change people will
notice; `scripts/Release.ps1 prepare` files them under the release number when one is cut
(`docs/runbooks/RELEASE_VERSIONING.md`).

Each release lists **Requires** (the oldest Reporting-Service release it works with) and **One-way** (anything an
older build cannot undo) when they apply.

## Unreleased

Supply Chain Workbench, wave 1 (branches `feat/workbench-msp-freshness`, `feat/workbench-live-corrections`,
`feat/workbench-feedback`, `feat/workbench-two-tabs`).

- **MSP lines name the morning file their daily columns come from.** "Buy status" is renamed **Last MSP Status**.
- **Live corrections to the morning file:**
  - a PO cancelled in MOVEX puts the line back in No PO;
  - a PO raised since the file is shown on the line;
  - a released PO not yet sent shows as **Not yet sent**.
- **Feedback in the module:**
  - **Share feedback** (Issue, Improvement, Question);
  - **Give feedback on these lines** from the bulk bar;
  - a **Feedback** tab where managers set the status and answer.
- **Build versions:**
  - the footer shows the release and commit;
  - `GET /version` reports the portal's and Reporting-Service's builds, and feedback records all three;
  - an open tab offers a reload when a newer build is deployed.
- **Two tabs, PPW planned buys and MSP lines.** The Open PO actions tab is gone:
  - MSP lines carry the PO action, with a New required (MRP) column; the PO action filter is the old Action list;
  - open PO lines on no MSP line show as **PO only** rows (**Show PO-only lines**, on by default);
  - the supplier report's layout downloads from MSP lines (**Download as Open PO actions**);
  - an MSP line with a PO action also offers the Open PO categories.
- **Requires:** Reporting-Service with the feedback endpoints, the health `version` field and `includePoOnly` on rows.

## 0.2.0

The release number in use before versions were shown; no record of its contents. The backend reported the .NET
default `1.0.0` until 2026-12-04.
