/*
 * Copyright 2026 Robert Bienert
 * SPDX-License-Identifier: Apache-2.0
 */
/* Auto-growing text fields.
 *
 * Every <textarea class="sjs-ed-autogrow"> wraps at word boundaries and grows
 * in height, so its complete content is always visible without a scrollbar.
 * Works for all modules: fields are picked up automatically when rendered.
 *
 * - Single-line (default): Enter leaves the field (fires "change"), pasted
 *   line breaks become spaces, like an <input type="text">.
 * - data-multiline: Enter inserts a line break.
 * - data-collapse-data-uri: a Base64 "data:" URI (embedded image) is shown as a
 *   single line instead of thousands of wrapped characters.
 * - Inside a matrix table the longest word sets the min-width, so the table
 *   column widens instead of cutting words apart.
 */
(function (global) {
  "use strict";

  const SurveyEditor = (global.SurveyEditor = global.SurveyEditor || {});
  const SELECTOR = "textarea.sjs-ed-autogrow";
  const MATRIX_LABEL_MAX_WORD_PX = 240;
  let measureCtx = null;

  function isAutogrow(el) {
    return Boolean(el && el.nodeType === 1 && el.matches && el.matches(SELECTOR));
  }

  function isMultiline(ta) {
    return ta.hasAttribute("data-multiline");
  }

  function isMatrixLabel(ta) {
    return Boolean(ta.closest(".sjs-ed-matrix-table"));
  }

  function setMatrixLabelMinWidth(ta) {
    if (!measureCtx) measureCtx = document.createElement("canvas").getContext("2d");
    const cs = getComputedStyle(ta);
    measureCtx.font = cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily;
    let longest = 0;
    (ta.value + " " + ta.placeholder).split(/\s+/).forEach(function (word) {
      if (word) longest = Math.max(longest, measureCtx.measureText(word).width);
    });
    const extra = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth);
    ta.style.minWidth = "max(64px, " + Math.ceil(Math.min(longest, MATRIX_LABEL_MAX_WORD_PX) + extra + 2) + "px)";
  }

  function fit(ta) {
    if (!isAutogrow(ta)) return;
    const collapse = ta.hasAttribute("data-collapse-data-uri") && /^\s*data:/i.test(ta.value);
    ta.classList.toggle("is-data-uri", collapse);
    if (collapse) {
      ta.title = "Embedded data URI (" + Math.round(ta.value.length / 1024) + " KB of text)";
    } else if (ta.title && ta.title.indexOf("Embedded data URI") === 0) {
      ta.removeAttribute("title");
    }
    ta.style.height = "auto";
    const h = ta.scrollHeight;
    if (h > 0) {
      const cs = getComputedStyle(ta);
      ta.style.height = Math.ceil(h + parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth)) + "px";
    } else {
      // Hidden (e.g. inactive tab): the ResizeObserver re-fits once it is shown.
      ta.style.height = "";
    }
  }

  // Re-fit a field whenever its width changes (window, side panels, table columns, tab switch).
  const knownWidths = new WeakMap();
  const resizeObserver = typeof ResizeObserver === "function"
    ? new ResizeObserver(function (entries) {
        entries.forEach(function (entry) {
          const w = Math.round(entry.contentRect.width);
          if (knownWidths.get(entry.target) === w) return;
          knownWidths.set(entry.target, w);
          if (entry.target.isConnected) fit(entry.target);
        });
      })
    : null;

  function setup(ta) {
    if (ta.__sjsAutogrow) {
      fit(ta);
      return;
    }
    ta.__sjsAutogrow = true;
    if (!ta.getAttribute("rows")) ta.rows = 1;
    if (isMatrixLabel(ta)) setMatrixLabelMinWidth(ta);
    if (resizeObserver) resizeObserver.observe(ta);
    fit(ta);
  }

  function scan(root) {
    if (!root || root.nodeType !== 1) return;
    if (isAutogrow(root)) setup(root);
    root.querySelectorAll(SELECTOR).forEach(setup);
  }

  // Runs in the capture phase, i.e. before the modules' own input handlers read the value.
  document.addEventListener("input", function (ev) {
    const ta = ev.target;
    if (!isAutogrow(ta)) return;
    if (!isMultiline(ta) && /[\r\n]/.test(ta.value)) {
      const pos = ta.selectionStart;
      ta.value = ta.value.replace(/\r\n|[\r\n]/g, " ");
      ta.setSelectionRange(pos, pos);
    }
    if (isMatrixLabel(ta)) setMatrixLabelMinWidth(ta);
    fit(ta);
  }, true);

  document.addEventListener("keydown", function (ev) {
    const ta = ev.target;
    if (ev.key !== "Enter" || ev.isComposing || !isAutogrow(ta) || isMultiline(ta)) return;
    ev.preventDefault();
    ta.blur();
  }, true);

  if (typeof MutationObserver === "function") {
    new MutationObserver(function (mutations) {
      mutations.forEach(function (m) {
        m.addedNodes.forEach(scan);
      });
    }).observe(document.documentElement, { childList: true, subtree: true });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { scan(document.body); });
  } else if (document.body) {
    scan(document.body);
  }

  SurveyEditor.Autogrow = {
    // Call after setting a field's value from code.
    fit: function (ta) {
      if (!isAutogrow(ta)) return;
      if (isMatrixLabel(ta)) setMatrixLabelMinWidth(ta);
      fit(ta);
    }
  };
})(window);
