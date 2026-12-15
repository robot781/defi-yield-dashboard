# STATUS

Branch: `robot781/deltazero-brand` (worktree, not pushed, not merged). 2026-12-15.

## DeltaZero branding
- Project renamed DeltaZero. Assets in `assets/brand/`: `deltazero-a-gold.png`, `deltazero-icon.png`, `deltazero-icon.svg` (same geometry as PNG, renders within antialiasing), `favicon-32.png`, `favicon-64.png`, `make_logo.py`, `make_favicons.py`, README.
- README: logo on top, title `DeltaZero`, existing description and rest unchanged.
- Masthead (`js/ui.js`, `css/terminal.css`): 26px icon + `DeltaZero` name, sub stays `YIELD MANAGER`; old `YD` box removed.
- Pages (`index.html`, `strategy.html`, `data.html`, `scanner.html`): titles use `Page · DeltaZero`, SVG + 32/64 PNG favicon links added.
- Tests: `pages.test.js` 18/18, `render.test.js` 15/15, `layout.test.js` 26/26 green. Added brand asset/title checks.
- Screenshot: `shots/deltazero-header.png` (untracked; copy also in shared checkout shots/).
- Left: owner reviews and merges; not pushed per project rules.

## Gotchas
- Do not commit live files: `js/live-data.js`, `js/paper-state.js`, `data/paper-position.json`.
- `data/scanner-snapshot.json` and `js/scanner-data.js` stay committed and in sync.
- `shots/` is gitignored; screenshots never get committed.
- SVG icon geometry: triangle stroke 14, incircle ring outer radius 129.533333 (inner edges), inner 115.533333, colors #0D0D0F / #F0ECE2 / #C6A052.
