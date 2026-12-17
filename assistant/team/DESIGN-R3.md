# Release 3 design file: Daylight redesign

Figma file: https://www.figma.com/design/rInlM6s1eX4xbKKlZ6LVHh (name: "Personal assistant: Daylight redesign", page "Page 1")

Layout on the canvas: `Tokens` frame at x=0 (1400 wide); six 390x844 phone frames in a row from x=1500, 430px apart.

## Frames
- Tokens (node 2:2): colour swatches (neutrals, 6 section colours with tints, danger/warning/success), type scale, radii, shadows, components (buttons pill/primary/ghost/danger/icon, input and focused input, chips, segmented control, list rows with round checkbox, card, meters, progress rings, bottom tab bar). Checked by screenshot.
- Today (4:2): time-of-day sky hero (peach gradient, sun with glow, two hills), greeting, status line, morning brief card with Plan my day, 3 summary tiles (ring, next event, money left). Checked by screenshot.
- Tasks (4:96): big title, rounded quick-add, Today and Upcoming groups with counts, round checkboxes, due text, tag chips, priority flags, one done row. Checked by screenshot.
- Inbox (4:211): segmented All/Unread/Bundles, bundle card, five mail rows with initials avatars, bold unread, time right. Checked by screenshot.
- Calendar (5:2): week strip of day pills (Thu 17 selected, rose), agenda with time column and tinted event blocks. NOT screenshot-checked (Figma MCP rate limit reached); built with the same helpers, so check for clipping first.
- Money (5:142): "Left to spend" hero ($1,240, ring, meter), category rows with icon chips and meters (one over budget in danger red), upcoming bills. NOT screenshot-checked. The 6-month bars were left out for space.
- Ask (5:267): "Ask anything about your stuff", suggestion chips, question bubble, Claude answer card with [1] [2] citations, source rows, pill input pinned above the tab bar. NOT screenshot-checked.

## Notes for engineers
1. Phone shell: 390x844. Status bar 44px (Today's is inside the hero). Tab bar is 81px tall: 8px top, 22px bottom (safe area), 6px sides; six equal tabs, each a 52x30 pill (section tint when selected) over a 22px icon (stroke 2 selected, 1.8 otherwise) with an 11px label (700 selected, 500 otherwise). Inbox count bubble is 18px, rose, 11px bold white, offset 30,-2 from the pill.
2. Spacing: screen side padding 16px; vertical gap between blocks 12px (Today) or 14 to 16px elsewhere; card padding 18px; list row padding 12 to 14px vertical and 16px horizontal with 12 to 14px gap; hairline separators 1px `#e6e5e1` between rows (not after the last). Cards are 22px radius with the two-layer sh1 shadow; chips are pills.
3. Sizes: title 34px/40 ExtraBold -2% tracking; big number 40px/48; section header 20px/28 Bold; row title 16px/22 SemiBold; meta 13px/18; chips 12px/16 text with 2px by 8px padding (the larger token chip is 13px with 4px by 10px). Buttons are 44px tall pills (12px by 20px padding, 15px SemiBold text); inputs 48px (Ask pill input 52px); checkbox 24px round (2px grey ring, filled with a white 14px tick when done); icon chips 32px (36px in rows); avatars 44px.
4. Today hero: 390x236 with 28px bottom corners, vertical gradient `#ffd2ab` to `#fff1e4`. Sun disk 80px `#ffb347` with a 132px glow `#ffe3a8` at 55% opacity, hills `#ffb98a` and `#ff9f63` as clipped ellipses starting around y=196. Greeting 32px ExtraBold, wrapped at 250px. Summary tiles are three equal fill-width cards 132px tall with a 10px gap; progress ring is 56px (tiles) or 64px (Money hero), 7px stroke, round caps.
5. Colour and contrast: white text on the sun orange `#ff8a3d` is below AA, so use a darker label (`#b3541a`, or ink) for small text and keep white only on large or bold text. Section colours, tints and the neutrals are exactly those in DESIGN-SYSTEM.md. Calendar events and avatars use the section tint as fill with the section colour for the icon or initials. Over-budget meters and amounts switch to `#e5484d`. All text is Plus Jakarta Sans.
