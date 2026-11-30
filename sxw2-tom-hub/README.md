# SXW2 TOM Hub (website)

A one-page website with the SXW2 TOM report builders, grouped under Safety, Customer and Cost:
- **Customer:** Daily OTD, TDM Daily Deep Dive, Weekly OTD, TDM Weekly Deep Dive
- **Safety:** DXW3 Near Misses (Austin narrative)

Open the site, paste in the bridge, RTT export or dock door profile, build the report, click **Copy**, then paste into Outlook with **Ctrl+V**.

> ⚠️ **GitHub Pages sites are public.** Anyone with the link can open the page and read its code, which includes SXW2 site names, process wording and FMC links. Making the repository private does **not** hide the site. Only use it if that's acceptable to your team.

## Using it
1. Open **https://aldredja15.github.io/TOMCentral/**. The hub opens straight away. If you close it, click the **🏠 TOM Hub** button at the bottom right.
2. Pick a pillar, then a report.
3. Fill in the inputs and build the report, then click **Copy** and paste into a new Outlook email.
   - If copying is blocked, use **Download HTML**, open the file, press Ctrl+A and Ctrl+C, then paste.
4. The near-miss builder copies plain text for the Austin text boxes.

**Saved settings:** each person's targets and inputs are saved in their own browser on their own PC, using the same names as before (`otd_`, `otdw_`, `tdm_target`, `tdmw_`, `nm_`, `hub_`). Settings from the old Tampermonkey scripts don't carry over, so enter targets once. Clearing browser data clears them.

**Old Tampermonkey scripts:** disable the old SXW2 OTD, TDM, Weekly OTD and Weekly TDM scripts once everyone is using the website.

## Editing settings (CONFIG)
All team-wide settings are in **`src/config.js`**, grouped per report (`hub`, `otd`, `otdWeekly`, `tdm`, `nearMiss`, `tdmWeekly`). Edit the file on GitHub, commit to `main`, and the site updates within about a minute, provided the tests pass.

## How it's built
- `npm test` builds `dist/index.html`, then runs the parity and guard tests. It needs Node 18+ and has no dependencies.
- `node build/build.js --check` builds and shows any difference from `reference/`.
- `dist/index.html` is `src/web/page-start.html`, then the hub script (the `src/` files joined in a fixed order inside one IIFE with `'use strict'`), then `src/web/page-end.html`. Nothing is renamed, minified, transpiled or reordered, and nothing is loaded from other sites.
- **Publishing:** every push to `main` runs `.github/workflows/pages.yml`, which tests first and only publishes if everything passes.

## Layout
| File | What it is |
|---|---|
| `src/web/page-start.html` | Page shell, plus a small adapter that saves settings in the browser |
| `src/web/page-end.html` | Opens the hub on page load |
| `src/config.js` | `CONFIG` settings block |
| `src/shared.js` | Trusted Types policy (`sxw2TomHub`), `setHTML()`, `hubStore()` |
| `src/reports/*.js` | One report module each, verbatim from v1.4.0 |
| `src/registry.js` | `PILLARS` and `REPORTS` |
| `src/hub-ui.js` | Panel, home page, pillar pages, breadcrumb, Back/Home, button, Esc |
| `reference/` | The original v1.4.0 script, untouched. Used by the parity tests. |
