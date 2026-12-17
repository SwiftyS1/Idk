/* Personal assistant: icons. Classic script, loaded after core.js. See team/DESIGN-SYSTEM.md "Icons".
   PA.icon(name, size = 20) returns an inline SVG element. Built with createElementNS only (no innerHTML).
   Every icon is a 24x24 line drawing: stroke currentColor, width 1.8, round caps and joins.
   Shapes are descriptors: [tag, attrs]. A shape may set its own attrs, e.g. a filled dot. */
(() => {
  'use strict';
  const PA = window.PA;
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const DOT = (cx, cy, r = 1.3) => ['circle', { cx, cy, r, fill: 'currentColor', stroke: 'none' }];

  const ICONS = {
    sun: [
      ['circle', { cx: 12, cy: 12, r: 4 }],
      ['path', { d: 'M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4' }]
    ],
    moon: [
      ['path', { d: 'M20 14.6A8.5 8.5 0 1 1 9.4 4a6.7 6.7 0 0 0 10.6 10.6z' }]
    ],
    check: [
      ['path', { d: 'M5 12.5l4.5 4.5L19 7.5' }]
    ],
    'check-circle': [
      ['circle', { cx: 12, cy: 12, r: 9 }],
      ['path', { d: 'M8 12.5l2.8 2.8L16 9.5' }]
    ],
    list: [
      ['path', { d: 'M9 6h11M9 12h11M9 18h11' }],
      DOT(4.5, 6, 0.9), DOT(4.5, 12, 0.9), DOT(4.5, 18, 0.9)
    ],
    inbox: [
      ['path', { d: 'M3 13l2.4-7.4A1.5 1.5 0 0 1 6.8 4.5h10.4a1.5 1.5 0 0 1 1.4 1.1L21 13v5.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z' }],
      ['path', { d: 'M3 13h5l1 2.5h6l1-2.5h5' }]
    ],
    mail: [
      ['rect', { x: 3, y: 5, width: 18, height: 14, rx: 2 }],
      ['path', { d: 'M3.5 6.5l8.5 6.5 8.5-6.5' }]
    ],
    calendar: [
      ['rect', { x: 3.5, y: 5, width: 17, height: 15.5, rx: 2 }],
      ['path', { d: 'M3.5 10h17M8 3v4M16 3v4' }]
    ],
    clock: [
      ['circle', { cx: 12, cy: 12, r: 9 }],
      ['path', { d: 'M12 7v5l3.5 2' }]
    ],
    wallet: [
      ['rect', { x: 3, y: 6, width: 18, height: 14, rx: 2.5 }],
      ['path', { d: 'M3 10h18M6 6l10-2.5' }],
      DOT(16.8, 14.8, 1.2)
    ],
    coins: [
      ['ellipse', { cx: 9, cy: 6.5, rx: 6, ry: 2.5 }],
      ['path', { d: 'M3 6.5v4c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5v-4' }],
      ['path', { d: 'M3 10.5v4c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5v-4' }],
      ['path', { d: 'M18.5 11.5c1.6.4 2.5 1.1 2.5 2 0 1.4-2.7 2.5-6 2.5' }]
    ],
    receipt: [
      ['path', { d: 'M6 3h12v17.5l-2.5-1.6-2.5 1.6-2.5-1.6-2.5 1.6L6 20.5z' }],
      ['path', { d: 'M9 8h6M9 12h6M9 16h3' }]
    ],
    sparkle: [
      ['path', { d: 'M11 3.5l1.7 4.8 4.8 1.7-4.8 1.7L11 16.5l-1.7-4.8L4.5 10l4.8-1.7z' }],
      ['path', { d: 'M18 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z' }]
    ],
    search: [
      ['circle', { cx: 11, cy: 11, r: 7 }],
      ['path', { d: 'M16.2 16.2L20.5 20.5' }]
    ],
    mic: [
      ['rect', { x: 9, y: 3, width: 6, height: 11, rx: 3 }],
      ['path', { d: 'M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7' }]
    ],
    plus: [
      ['path', { d: 'M12 5v14M5 12h14' }]
    ],
    x: [
      ['path', { d: 'M6 6l12 12M18 6L6 18' }]
    ],
    'chevron-right': [
      ['path', { d: 'M9 6l6 6-6 6' }]
    ],
    'chevron-left': [
      ['path', { d: 'M15 6l-6 6 6 6' }]
    ],
    'chevron-down': [
      ['path', { d: 'M6 9l6 6 6-6' }]
    ],
    more: [
      DOT(5, 12, 1.5), DOT(12, 12, 1.5), DOT(19, 12, 1.5)
    ],
    edit: [
      ['path', { d: 'M4 20h4L19 9l-4-4L4 16z' }],
      ['path', { d: 'M13.5 6.5l4 4' }]
    ],
    trash: [
      ['path', { d: 'M4 7h16M9.5 7V4.5h5V7' }],
      ['path', { d: 'M6.5 7l1 13h9l1-13' }],
      ['path', { d: 'M10 11v6M14 11v6' }]
    ],
    bell: [
      ['path', { d: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z' }],
      ['path', { d: 'M10 21a2 2 0 0 0 4 0' }]
    ],
    flag: [
      ['path', { d: 'M5 21V4' }],
      ['path', { d: 'M5 4h12l-2 4 2 4H5' }]
    ],
    tag: [
      ['path', { d: 'M3 12.5V4a1 1 0 0 1 1-1h8.5L21 11.5 12.5 20z' }],
      DOT(8, 8, 1.4)
    ],
    repeat: [
      ['path', { d: 'M4 11V9.5A2.5 2.5 0 0 1 6.5 7H20M17 4l3 3-3 3' }],
      ['path', { d: 'M20 13v1.5a2.5 2.5 0 0 1-2.5 2.5H4M7 20l-3-3 3-3' }]
    ],
    sunrise: [
      ['path', { d: 'M3 18h18M7.5 18a4.5 4.5 0 0 1 9 0' }],
      ['path', { d: 'M5.8 12.6l1.2 1.1M18.2 12.6l-1.2 1.1M12 10.5v-1' }],
      ['path', { d: 'M9 6l3-3 3 3' }]
    ],
    sunset: [
      ['path', { d: 'M3 18h18M7.5 18a4.5 4.5 0 0 1 9 0' }],
      ['path', { d: 'M5.8 12.6l1.2 1.1M18.2 12.6l-1.2 1.1M12 10.5v-1' }],
      ['path', { d: 'M9 3l3 3 3-3' }]
    ],
    coffee: [
      ['path', { d: 'M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z' }],
      ['path', { d: 'M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16' }],
      ['path', { d: 'M8 3.5c-.8 1-.8 2 0 3M12 3.5c-.8 1-.8 2 0 3' }]
    ],
    focus: [
      ['circle', { cx: 12, cy: 12, r: 4 }],
      ['path', { d: 'M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3' }]
    ],
    send: [
      ['path', { d: 'M21 3L10 14' }],
      ['path', { d: 'M21 3l-7 18-4-7-7-4z' }]
    ],
    paperclip: [
      ['path', { d: 'M20 11.5l-7.8 7.8a4.5 4.5 0 0 1-6.4-6.4L13.5 5.2a3 3 0 0 1 4.3 4.3L10.3 17a1.5 1.5 0 0 1-2.1-2.1l7.1-7.1' }]
    ],
    file: [
      ['path', { d: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z' }],
      ['path', { d: 'M14 3v5h5' }]
    ],
    link: [
      ['path', { d: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1' }],
      ['path', { d: 'M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1' }]
    ],
    'arrow-up-right': [
      ['path', { d: 'M7 17L17 7M8 7h9v9' }]
    ],
    filter: [
      ['path', { d: 'M4 5h16l-6 7.5V19l-4-2v-4.5z' }]
    ],
    refresh: [
      ['path', { d: 'M20 12a8 8 0 1 1-2.3-5.7' }],
      ['path', { d: 'M20 4v4.5h-4.5' }]
    ],
    undo: [
      ['path', { d: 'M9 14L4 9l5-5' }],
      ['path', { d: 'M4 9h10.5a5.5 5.5 0 0 1 0 11H11' }]
    ],
    star: [
      ['path', { d: 'M12 3.5l2.6 5.5 6 .7-4.5 4.1 1.2 5.9L12 16.8l-5.3 2.9 1.2-5.9L3.4 9.7l6-.7z' }]
    ],
    alert: [
      ['path', { d: 'M12 3.5L2.5 20h19z' }],
      ['path', { d: 'M12 10v4.5' }],
      DOT(12, 17.3, 1.1)
    ],
    info: [
      ['circle', { cx: 12, cy: 12, r: 9 }],
      ['path', { d: 'M12 11v5.5' }],
      DOT(12, 7.9, 1.1)
    ],
    home: [
      ['path', { d: 'M4 10.5L12 4l8 6.5V20H4z' }],
      ['path', { d: 'M10 20v-5h4v5' }]
    ],
    user: [
      ['circle', { cx: 12, cy: 8, r: 4 }],
      ['path', { d: 'M4 20.5c1.2-3.6 4.2-5.5 8-5.5s6.8 1.9 8 5.5' }]
    ],
    settings: [
      ['circle', { cx: 12, cy: 12, r: 3 }],
      ['path', { d: 'M12 2.8l1.6 2.3 2.7-.6.6 2.7 2.4 1.4-1 2.6 1 2.6-2.4 1.4-.6 2.7-2.7-.6L12 21.2l-1.6-2.3-2.7.6-.6-2.7-2.4-1.4 1-2.6-1-2.6 2.4-1.4.6-2.7 2.7.6z' }]
    ],
    grip: [
      DOT(9, 6), DOT(15, 6), DOT(9, 12), DOT(15, 12), DOT(9, 18), DOT(15, 18)
    ],
    'calendar-plus': [
      ['rect', { x: 3.5, y: 5, width: 17, height: 15.5, rx: 2 }],
      ['path', { d: 'M3.5 10h17M8 3v4M16 3v4M12 13v5M9.5 15.5h5' }]
    ],
    'list-checks': [
      ['path', { d: 'M3.5 6.5l1.5 1.5 2.5-3' }],
      ['path', { d: 'M3.5 16.5l1.5 1.5 2.5-3' }],
      ['path', { d: 'M11 6h9.5M11 16h9.5' }]
    ],
    pie: [
      ['path', { d: 'M20.5 14.5A9 9 0 1 1 9.5 3.5v9h11z' }]
    ],
    'trend-up': [
      ['path', { d: 'M3 17l6-6 4 4 8-8' }],
      ['path', { d: 'M15 7h6v6' }]
    ],
    'trend-down': [
      ['path', { d: 'M3 7l6 6 4-4 8 8' }],
      ['path', { d: 'M15 17h6v-6' }]
    ],
    'eye-off': [
      ['path', { d: 'M3 3l18 18' }],
      ['path', { d: 'M10.6 6.2A9.6 9.6 0 0 1 12 6c5 0 8.5 4.5 9.5 6a12 12 0 0 1-2.4 2.9' }],
      ['path', { d: 'M6.6 6.7C4.4 8.2 2.9 10.2 2.5 12c1 1.5 4.5 6 9.5 6a9 9 0 0 0 3.4-.7' }],
      ['path', { d: 'M9.9 9.9a3 3 0 0 0 4.2 4.2' }]
    ],
    bundle: [
      ['path', { d: 'M12 3l8.5 4.5v9L12 21l-8.5-4.5v-9z' }],
      ['path', { d: 'M3.5 7.5L12 12l8.5-4.5M12 12v9' }]
    ],
    reply: [
      ['path', { d: 'M10 8V4L3 11l7 7v-4c5 0 8 1.5 10 6-.7-6-4-9.5-10-10z' }]
    ]
  };

  const FALLBACK = [['circle', { cx: 12, cy: 12, r: 3 }]];
  const hasIcon = name => Object.prototype.hasOwnProperty.call(ICONS, name);

  PA.icon = (name, size = 20) => {
    const shapes = hasIcon(name) ? ICONS[name] : FALLBACK;
    const px = Number.isFinite(Number(size)) && Number(size) > 0 ? Number(size) : 20;
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(px));
    svg.setAttribute('height', String(px));
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('class', 'ico');
    for (const [tag, attrs] of shapes) {
      const el = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
      svg.appendChild(el);
    }
    return svg;
  };

  PA.icons = Object.keys(ICONS);
})();
