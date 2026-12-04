# Changelog

What each SM-Portal release brings, newest first. Add a line under **Unreleased** with each change people will
notice; `scripts/Release.ps1 prepare` files them under the release number when one is cut
(`docs/runbooks/RELEASE_VERSIONING.md`).

Each release lists **Requires** (the oldest Reporting-Service release it works with) and **One-way** (anything an
older build cannot undo) when they apply.

## Unreleased

## 0.3.0 - 2026-12-04

Supply Chain Workbench, wave 1 (branches `feat/workbench-msp-freshness`, `feat/workbench-live-corrections`,
`feat/workbench-feedback`, `feat/workbench-two-tabs`, `feat/workbench-field-updated`).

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
- **Each written field shows when it was last changed:** "updated 04 Dec" under Category, Details / Issue and
  Planners Notes, in the person's own time zone, with the year when it is not this year; who and when on hover.
- **PO status says what it means:** "35 · Confirmed", "51 · Received, in inspection", "99 · Cancelled" and so on, in
  the cell and the column's filter list (meanings from the vault's MPLINE status reference). A status without a
  confirmed meaning, such as 70, shows the code alone. Downloads keep the code.
- **Plan orders and POs are labelled:** **PLO** before a PPW plan order, **PO** before an MSP line's PO line. Downloads
  keep the bare numbers.
- **Requires:** Reporting-Service 1.1.0 or later: with the feedback endpoints, the health `version` field, `includePoOnly` on rows and
  the per-field stamps on `entry` (`categoryUpdated` and the others). An older one shows no "updated" lines.

## 0.2.0

The release number in use before versions were shown; no record of its contents. The backend reported the .NET
default `1.0.0` until 2026-12-04.
