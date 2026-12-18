# Visual and accessibility QA (subs)

Method: Playwright with test/mock-claude.js, 10 seeded subscriptions (2 trials, 2 price increases, a yearly, a paused, a cancelled), budget $150. Screens: Overview, Subscriptions, detail sheet (top and cancel helper), edit form, Find (before, scanning, review), Insights, Settings. Sizes 390x844 and 1280x800, light and dark.
Screenshots: /tmp/claude-0/s/911279228487/scratchpad/vqa/ (`<width>-<scheme>-<n>-<screen>.png`). Scripts: scratchpad/shots.js and audit.js.
Programmatic audit (computed WCAG contrast on every text node, target sizes, overflow, labels, headings, focus) ran on each screen. 200% text zoom was checked as a 195px-wide viewport with reduced motion on.

## Fixed
1. Insights at 390px scrolled sideways (page 406px wide). The visually hidden data tables were wider than the page. Added class `sr-table` (insights.js) and CSS in app.css; the page is now 390 wide, and 195 wide at 200% zoom.
2. Dark mode: the pressed "Monthly/Yearly" segmented button was white on #737c94 (4.17:1, fails AA). Now #646d85 (5.16:1).
3. Settings sheet: the Sounds, Export and Import headings had no space above them, unlike the detail sheet. Added `#modal-body>h3` margin of 24px and 8px.
4. 200% zoom: the page heading "Subscriptions" overflowed at 195px. Added `overflow-wrap:anywhere` and a smaller h2 below 240px.

## Checked, no problem
- Contrast: 0 failures in light and dark on all screens after fix 2, including chips, warn, danger and green text.
- Focus: visible 3px outline on tabs, buttons, chips, rows. Inputs get a 2px outline plus a ring.
- Headings: h1 brand, one h2 per screen or sheet, h3 sections, h4 week groups. No skipped levels.
- Labels: every input, select and textarea has a label or aria-label. No unnamed buttons.
- Colour-only meaning: urgent trials add a clock icon, text and a border. Status chips, confidence chips and price-up chips have icon and text. Chart legends have glyphs.
- Reduced motion: a global rule disables animation and transitions.
- Phone targets of 44px or more for all buttons, tabs, chips, rows and selects.

## Not fixed
- Find review checkboxes and the Settings "Sounds" checkbox are 24x24px (the design shows 24px). This meets WCAG 2.2 AA (2.5.8) but not the 44px goal. Fixing it needs a bigger hit area or a clickable row (behaviour or markup change in find.js).
- At 195px width (200% zoom), the "Often" segment is 41px wide and the Price field is 37px wide. Both are at least 44px tall.
- Insights "Open <name>" ghost buttons in the "You could save" cards are indented relative to the text above them. Cosmetic.
- Price-history sparkline with 2 changes draws a step shape that looks odd. Cosmetic.
- Full-page screenshots show the fixed tab bar mid-page. That is a capture artefact.
