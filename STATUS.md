# STATUS

Repo: defi-yield-dashboard. Worktree: C:\Users\Jakub\.claude-worktrees\defi-yield-dashboard-1662362128\b5e56961
Current branch: robot781/variant-b-integration-b5e56961 (task 2). Task 1 branch: robot781/first-ui-prototype-b5e56961. No push.
Worktree is the session; do not edit the shared checkout.

## What exists
- Task 1: static prototype, ROADMAP.md, README.md, js/model.js (tested), js/mock-data.js, variants A/B/C.
- Tests: node tests/model.test.js (11 pass), node tests/pages.test.js (task-1 version; not updated for task 2).
- Variant B is Jakub's chosen design reference: variants/B/strategy.html.

## Task 2 so far (WIP commit 521d67b)
- css/terminal.css: B's full stylesheet plus appended shell/nav/book/filter/term-table/step/phase styles. Do not re-extract B's <style> over it.
- js/ui.js: rewritten to inject B tape + masthead (with nav) into #site-top and footer into [data-footer]. UI.chip removed.
- strategy.html + js/strategy.js: rebuilt in B's markup, driven by YDModel/YDMock. Not yet rendered or page-checked after the rewrite.
- index.html and scanner.html are NOT ported. They still load css/styles.css and call the old UI API, so both are currently broken.
- js/charts.js and css/styles.css are unused by strategy.html but still present and referenced by index/scanner.

## What's left
1. Port index.html and scanner.html to css/terminal.css and UI.init; rewrite overview.js and scanner.js in B's language (book list, filters, term tables, steps, phases).
2. Update tests/pages.test.js for the new hooks; add a Chrome --dump-dom render smoke for all three pages.
3. Delete css/styles.css and js/charts.js; update README structure.
4. Render at 1440 and 390, check no overflow, run cold critic against variants/B/strategy.html.
5. Commit small, no push.

## Gotchas
- UI.init(active, {alerts, meta, footer}) expects #site-top and [data-footer].
- Page scripts load model.js, mock-data.js, ui.js, then the page script. strategy.js does not load charts.js.
- Keep variants A/B/C; B is the reference, not a deployed page.
- Live-check values 0.34%/0.41%/0.82% and WAIT are hardcoded from the Nov 2026 study; label mock.
