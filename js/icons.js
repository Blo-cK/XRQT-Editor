/*
 * Copyright 2026 Robert Bienert
 * SPDX-License-Identifier: Apache-2.0
 */
(function (global) {
  "use strict";

  const SurveyEditor = (global.SurveyEditor = global.SurveyEditor || {});

  function svg(body, cls) {
    return (
      '<svg class="sjs-ed-icon ' +
      (cls || "") +
      '" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      body +
      "</svg>"
    );
  }

  const TYPE_ICONS = {
    survey: svg('<rect x="3" y="2.5" width="14" height="15" rx="2"/><line x1="6.5" y1="6.5" x2="13.5" y2="6.5"/><line x1="6.5" y1="10" x2="13.5" y2="10"/><line x1="6.5" y1="13.5" x2="10.5" y2="13.5"/>'),
    page: svg('<path d="M5 2.5h7l4 4v11a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 4 17.5V4A1.5 1.5 0 0 1 5 2.5z"/><polyline points="12 2.5 12 6.5 16 6.5"/>'),
    panel: svg('<rect x="2.5" y="3.5" width="15" height="13" rx="2"/><line x1="2.5" y1="7.5" x2="17.5" y2="7.5"/><line x1="6" y1="11.5" x2="14" y2="11.5"/>'),
    paneldynamic: svg('<rect x="2" y="4" width="12.5" height="10.5" rx="1.5"/><path d="M6 17h10.5a1.5 1.5 0 0 0 1.5-1.5V7"/><line x1="5" y1="8.5" x2="11.5" y2="8.5"/><line x1="8.25" y1="6" x2="8.25" y2="11"/>'),
    radiogroup: svg('<circle cx="10" cy="10" r="7"/><circle cx="10" cy="10" r="3" fill="currentColor" stroke="none"/>'),
    checkbox: svg('<rect x="3" y="3" width="14" height="14" rx="2.5"/><polyline points="6.5 10.2 9 12.7 13.8 7.5"/>'),
    dropdown: svg('<rect x="2.5" y="5.5" width="15" height="9" rx="2"/><polyline points="12.5 9 14.5 11 16.5 9"/><line x1="5.5" y1="10" x2="10.5" y2="10"/>'),
    tagbox: svg('<rect x="2" y="5" width="16" height="10" rx="2"/><rect x="4" y="7.5" width="5" height="5" rx="1" fill="currentColor" stroke="none"/><rect x="10.5" y="7.5" width="5" height="5" rx="1"/>'),
    buttongroup: svg('<rect x="2" y="6" width="16" height="8" rx="2"/><line x1="7.3" y1="6" x2="7.3" y2="14"/><line x1="12.7" y1="6" x2="12.7" y2="14"/>'),
    boolean: svg('<rect x="2.5" y="6" width="15" height="8" rx="4"/><circle cx="13.5" cy="10" r="2.2" fill="currentColor" stroke="none"/>'),
    text: svg('<rect x="2.5" y="6" width="15" height="8" rx="1.8"/><line x1="5.5" y1="8.5" x2="5.5" y2="11.5"/><line x1="4.5" y1="8.5" x2="6.5" y2="8.5"/>'),
    comment: svg('<rect x="2.5" y="3.5" width="15" height="13" rx="2"/><line x1="5.5" y1="7" x2="14.5" y2="7"/><line x1="5.5" y1="10" x2="14.5" y2="10"/><line x1="5.5" y1="13" x2="10.5" y2="13"/>'),
    multipletext: svg('<rect x="2.5" y="3.5" width="15" height="5" rx="1.2"/><rect x="2.5" y="11.5" width="15" height="5" rx="1.2"/><line x1="5" y1="6" x2="9" y2="6"/><line x1="5" y1="14" x2="9" y2="14"/>'),
    rating: svg('<polygon points="10 2.5 12.3 7.2 17.5 7.9 13.7 11.6 14.6 16.8 10 14.3 5.4 16.8 6.3 11.6 2.5 7.9 7.7 7.2 10 2.5"/>'),
    slider: svg('<line x1="3" y1="10" x2="17" y2="10"/><circle cx="11.5" cy="10" r="2.7" fill="currentColor"/><line x1="3" y1="14" x2="3" y2="15.5"/><line x1="10" y1="14" x2="10" y2="15.5"/><line x1="17" y1="14" x2="17" y2="15.5"/>'),
    ranking: svg('<line x1="4" y1="5.5" x2="16" y2="5.5"/><line x1="4" y1="10" x2="16" y2="10"/><line x1="4" y1="14.5" x2="16" y2="14.5"/><polyline points="14 3.5 16 5.5 14 7.5"/><polyline points="6 12.5 4 14.5 6 16.5"/>'),
    imagepicker: svg('<rect x="2.5" y="3.5" width="6.5" height="6" rx="1"/><rect x="11" y="3.5" width="6.5" height="6" rx="1"/><rect x="2.5" y="11.5" width="6.5" height="5.5" rx="1"/><rect x="11" y="11.5" width="6.5" height="5.5" rx="1"/>'),
    image: svg('<rect x="2.5" y="3.5" width="15" height="13" rx="2"/><circle cx="7" cy="7.5" r="1.4"/><polyline points="3.5 14.5 8 10 11.5 13 13.5 11 16.5 14.5"/>'),
    html: svg('<polyline points="7 6 3 10 7 14"/><polyline points="13 6 17 10 13 14"/><line x1="11" y1="4.5" x2="9" y2="15.5"/>'),
    expression: svg('<path d="M5.5 15.5C7 15.5 8 14 8.8 10c.8-4 1.8-5.5 3.3-5.5"/><line x1="6" y1="9.5" x2="12" y2="9.5"/><line x1="13" y1="11" x2="17" y2="15"/><line x1="17" y1="11" x2="13" y2="15"/>'),
    file: svg('<path d="M10 13V4.5"/><polyline points="6.5 8 10 4.5 13.5 8"/><path d="M3.5 13.5v2A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5v-2"/>'),
    signaturepad: svg('<path d="M3 14.5c2-4 3.5-7 5-7s1 5.5 2.5 5.5c1.5 0 2.5-3 4-3s2 2.5 2.5 2.5"/><line x1="3" y1="16.5" x2="17" y2="16.5"/>'),
    matrix: svg('<rect x="2.5" y="3.5" width="15" height="13" rx="1.5"/><line x1="2.5" y1="8" x2="17.5" y2="8"/><line x1="8" y1="3.5" x2="8" y2="16.5"/><circle cx="11" cy="11.5" r="1" fill="currentColor" stroke="none"/><circle cx="14.5" cy="14" r="1" fill="currentColor" stroke="none"/>'),
    matrixdropdown: svg('<rect x="2.5" y="3.5" width="15" height="13" rx="1.5"/><line x1="2.5" y1="8" x2="17.5" y2="8"/><line x1="7.5" y1="3.5" x2="7.5" y2="16.5"/><line x1="12.5" y1="3.5" x2="12.5" y2="16.5"/><line x1="2.5" y1="12.5" x2="17.5" y2="12.5"/>'),
    matrixdynamic: svg('<rect x="2.5" y="3" width="15" height="10.5" rx="1.5"/><line x1="2.5" y1="7" x2="17.5" y2="7"/><line x1="8.5" y1="3" x2="8.5" y2="13.5"/><line x1="10" y1="15.5" x2="10" y2="18.5"/><line x1="8.5" y1="17" x2="11.5" y2="17"/>'),
    filter: svg('<polygon points="3 4 17 4 11.5 10.5 11.5 16 8.5 14.5 8.5 10.5 3 4"/>'),
    imagemap: svg('<rect x="2.5" y="3.5" width="15" height="13" rx="1.5"/><polygon points="5.5 7 9.5 6 11 10 6.5 11.5"/><circle cx="14" cy="12" r="2"/>'),
    flowpanel: svg('<rect x="2.5" y="3.5" width="15" height="13" rx="2"/><line x1="5" y1="7.5" x2="10" y2="7.5"/><line x1="12" y1="7.5" x2="15" y2="7.5"/><line x1="5" y1="11.5" x2="14" y2="11.5"/>')
  };

  const UI_ICONS = {
    undo: svg('<polyline points="7 5 3.5 8.5 7 12"/><path d="M4 8.5h8a4.5 4.5 0 0 1 0 9h-2"/>'),
    redo: svg('<polyline points="13 5 16.5 8.5 13 12"/><path d="M16 8.5H8a4.5 4.5 0 0 0 0 9h2"/>'),
    plus: svg('<line x1="10" y1="4" x2="10" y2="16"/><line x1="4" y1="10" x2="16" y2="10"/>'),
    trash: svg('<polyline points="4 6 16 6"/><path d="M6.5 6V4.5A1.5 1.5 0 0 1 8 3h4a1.5 1.5 0 0 1 1.5 1.5V6"/><path d="M5.5 6l1 10.5a1.5 1.5 0 0 0 1.5 1.5h4a1.5 1.5 0 0 0 1.5-1.5L14.5 6"/>'),
    copy: svg('<rect x="6.5" y="6.5" width="10" height="10" rx="1.5"/><path d="M4 13.5H3.5A1.5 1.5 0 0 1 2 12V3.5A1.5 1.5 0 0 1 3.5 2H12a1.5 1.5 0 0 1 1.5 1.5V4"/>'),
    up: svg('<polyline points="5 12 10 7 15 12"/>'),
    down: svg('<polyline points="5 8 10 13 15 8"/>'),
    wand: svg('<path d="M13 3l4 4-9.5 9.5-4-4L13 3z"/><line x1="11" y1="5" x2="15" y2="9"/><line x1="4" y1="4" x2="5" y2="6"/><line x1="7" y1="3" x2="7.5" y2="4.5"/>'),
    logic: svg('<circle cx="5" cy="5" r="2"/><circle cx="15" cy="5" r="2"/><circle cx="10" cy="15" r="2"/><path d="M5 7v2.5c0 1.5 1 2.5 5 2.5s5-1 5-2.5V7"/><line x1="10" y1="12" x2="10" y2="13"/>'),
    drag: svg('<circle cx="7.5" cy="5.5" r="1" fill="currentColor" stroke="none"/><circle cx="12.5" cy="5.5" r="1" fill="currentColor" stroke="none"/><circle cx="7.5" cy="10" r="1" fill="currentColor" stroke="none"/><circle cx="12.5" cy="10" r="1" fill="currentColor" stroke="none"/><circle cx="7.5" cy="14.5" r="1" fill="currentColor" stroke="none"/><circle cx="12.5" cy="14.5" r="1" fill="currentColor" stroke="none"/>'),
    search: svg('<circle cx="9" cy="9" r="5.5"/><line x1="13.2" y1="13.2" x2="17" y2="17"/>'),
    download: svg('<path d="M10 3.5v8.5"/><polyline points="6.5 8.5 10 12 13.5 8.5"/><path d="M3.5 13.5v2A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5v-2"/>'),
    upload: svg('<path d="M10 12.5V4"/><polyline points="6.5 7.5 10 4 13.5 7.5"/><path d="M3.5 13.5v2A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5v-2"/>'),
    check: svg('<polyline points="4 10.5 8 14.5 16 6.5"/>'),
    warning: svg('<path d="M10 3L2.5 16.5h15L10 3z"/><line x1="10" y1="8" x2="10" y2="12"/><circle cx="10" cy="14.5" r="0.6" fill="currentColor" stroke="none"/>'),
    settings: svg('<circle cx="10" cy="10" r="2.7"/><path d="M10 2.8v1.7M10 15.5v1.7M4.9 4.9l1.2 1.2M13.9 13.9l1.2 1.2M2.8 10h1.7M15.5 10h1.7M4.9 15.1l1.2-1.2M13.9 6.1l1.2-1.2"/>'),
    rotate: svg('<path d="M16.5 10a6.5 6.5 0 1 1-1.9-4.6"/><polyline points="16.5 2.5 16.5 6.5 12.5 6.5"/>'),
    chevronRight: svg('<polyline points="7.5 5 12.5 10 7.5 15"/>'),
    chevronDown: svg('<polyline points="5 7.5 10 12.5 15 7.5"/>'),
    close: svg('<line x1="5" y1="5" x2="15" y2="15"/><line x1="15" y1="5" x2="5" y2="15"/>'),
    reset: svg('<path d="M4.5 10a5.5 5.5 0 1 0 1.6-3.9"/><polyline points="4.5 3.5 4.5 6.5 7.5 6.5"/>'),
    info: svg('<circle cx="10" cy="10" r="7.5"/><line x1="10" y1="9" x2="10" y2="14"/><circle cx="10" cy="6.2" r="0.7" fill="currentColor" stroke="none"/>')
  };

  SurveyEditor.Icons = {
    forType: function (type) {
      return TYPE_ICONS[type] || TYPE_ICONS.text;
    },
    ui: function (name) {
      return UI_ICONS[name] || "";
    }
  };
})(window);
