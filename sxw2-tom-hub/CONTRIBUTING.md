# Contributing

## Ground rules
- **Don't change existing reports while doing something else.** Report modules in `src/reports/` were moved verbatim from v1.4.0. Changing a calculation, wording, column, default or saved-setting key is a report change: make it on purpose, in its own PR, and say so.
- Don't tidy, rename or reformat code inside a report module. The guard tests compare it as text.
- Helpers that look the same (`esc`, `rich`, `td`, `msg`, copy functions) are **not** shared. Each module keeps its own.
- All `innerHTML` writes go through `setHTML()` from `src/shared.js`. Never call `trustedTypes.createPolicy` in a module: a second policy with the same name throws, and the panel opens blank on Outlook.
- Report HTML must be email-safe: tables, inline styles, no classes, no external images, and no canvas or SVG. Pair red and green meanings with a #fee2e2 / #dcfce7 cell background. Headings use dark text (#1f2937) on a coloured background.
- Copying HTML: keep the existing order (`GM_setClipboard` if present, then `navigator.clipboard.write(ClipboardItem)`, then the copy-event fallback). On the website `GM_setClipboard` doesn't exist, so the ClipboardItem path is what runs. Never select the preview and run execCommand on it.
- Don't add floating buttons (`position:fixed`) to reports. The hub's `tomhub-fab` is the only one.
- No network calls, CDN scripts or telemetry.

## Adding a report
1. **Add `src/reports/<name>.js`.** It defines one module that exposes `mount(container)`, using the same pattern as the others:
   ```js
     /* =====================================================================
        MODULE: My Report  (Pillar > Section)
        ===================================================================== */
     const MYREPORT_MODULE = (function () {
       'use strict';
       const store = hubStore('my_');          // pick a new, unique key prefix
       function mount(container) { setHTML(container, '...'); /* wire up inputs */ }
       return { /* pure functions for tests, */ mount };
     })();

   ```
   `mount` is called once per session. After that the report stays alive, so its inputs survive switching between reports. Any team-wide settings go in a new group in `src/config.js`.
2. **Add the file to `ORDER` in `build/build.js`**, before `src/registry.js`.
3. **Add one entry to `REPORTS`** in `src/registry.js`:
   ```js
   { pillar: 'Cost', section: 'Daily reports', id: 'my', name: 'My Report', icon: '\uD83D\uDCB7',
     description: 'One line saying what it builds.',
     mount: container => MYREPORT_MODULE.mount(container) }
   ```
   To add a new sub-section, add its name to that pillar's `sections` in `PILLARS`.
4. **Add a test fixture** in `test/fixtures/` and a test that checks the module's pure functions. Also add the module name to the `EXPOSE` line in `test/helpers/load.js`.
5. **Bump the version** in `package.json` and merge to `main`. The site deploys automatically once the tests pass.

Once the built script differs from v1.4.0 on purpose, the byte-for-byte check in `guards.test.js` will fail. When that happens, either save the new build into `reference/` as the new baseline (keep the old one), or limit that check to the modules you didn't change. Parity tests for the untouched reports should keep passing against the v1.4.0 reference.
