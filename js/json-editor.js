/*
 * Copyright 2026 Robert Bienert
 * SPDX-License-Identifier: Apache-2.0
 */
(function (global) {
  "use strict";

  const SurveyEditor = (global.SurveyEditor = global.SurveyEditor || {});
  const Survey = global.Survey;
  const State = SurveyEditor.State;
  const Schema = SurveyEditor.Schema;
  const Icons = SurveyEditor.Icons;

  let rootEl = null;
  let currentText = "";
  // true while the editor text has edits that are not yet applied to the survey
  // (debounce pending, or the text is currently invalid JSON).
  let dirty = false;
  let liveTimer = null;
  let applyingFromEditor = false;
  const LIVE_APPLY_DELAY_MS = 350;

  function findJsonErrorPos(src) {
    let i = 0;
    const n = src.length;
    function skipWs() {
      while (i < n && (src[i] === " " || src[i] === "\t" || src[i] === "\n" || src[i] === "\r")) i++;
    }
    function parseStr() {
      if (src[i] !== '"') return false;
      i++;
      while (i < n) {
        const ch = src[i];
        if (ch === '"') { i++; return true; }
        if (ch === "\\") {
          i += 2;
          continue;
        }
        if (src.charCodeAt(i) < 32) return false;
        i++;
      }
      return false;
    }
    function parseVal() {
      skipWs();
      if (i >= n) return false;
      const ch = src[i];
      if (ch === '"') return parseStr();
      if (ch === "{") {
        i++;
        skipWs();
        if (src[i] === "}") { i++; return true; }
        while (true) {
          skipWs();
          if (!parseStr()) return false;
          skipWs();
          if (src[i] !== ":") return false;
          i++;
          if (!parseVal()) return false;
          skipWs();
          if (src[i] === ",") { i++; continue; }
          if (src[i] === "}") { i++; return true; }
          return false;
        }
      }
      if (ch === "[") {
        i++;
        skipWs();
        if (src[i] === "]") { i++; return true; }
        while (true) {
          if (!parseVal()) return false;
          skipWs();
          if (src[i] === ",") { i++; continue; }
          if (src[i] === "]") { i++; return true; }
          return false;
        }
      }
      if (src.slice(i, i + 4) === "true") { i += 4; return true; }
      if (src.slice(i, i + 5) === "false") { i += 5; return true; }
      if (src.slice(i, i + 4) === "null") { i += 4; return true; }
      const numMatch = src.slice(i).match(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/);
      if (numMatch) { i += numMatch[0].length; return true; }
      return false;
    }
    parseVal();
    skipWs();
    return Math.min(i, n);
  }

  function computeJsonErrorLocation(text, err) {
    const msg = err && err.message ? err.message : "Invalid JSON";
    let line = 1;
    let col = 1;

    // Firefox format: "JSON.parse: ... at line X column Y of the JSON data"
    const ffMatch = msg.match(/line\s+(\d+)\s+column\s+(\d+)/i);
    if (ffMatch) {
      line = Number(ffMatch[1]);
      col = Number(ffMatch[2]);
      return { message: msg, line: line, col: col };
    }

    // Legacy Chrome/V8 format: "... at position N", else fallback to exact scanner
    const posMatch = msg.match(/position\s+(\d+)/i);
    const pos = posMatch ? Math.min(Number(posMatch[1]), text.length) : findJsonErrorPos(text);
    const before = text.slice(0, pos);
    const lines = before.split("\n");
    line = lines.length;
    col = lines[lines.length - 1].length + 1;
    return { message: msg, line: line, col: col };
  }

  function validateRawJson(text) {
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      return { syntaxError: computeJsonErrorLocation(text, e), schemaErrors: [], exprErrors: [], parsed: null };
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { syntaxError: { message: "Root JSON must be an object {...}", line: 1, col: 1 }, schemaErrors: [], exprErrors: [], parsed: null };
    }
    const testModel = new Survey.Model(parsed);
    const schemaErrors = testModel.jsonErrors || [];
    const exprErrors = Schema.validateAllExpressions(testModel);
    return { syntaxError: null, schemaErrors: schemaErrors, exprErrors: exprErrors, parsed: parsed };
  }

  function updateGutterAndStatus() {
    if (!rootEl) return;
    const gutter = rootEl.querySelector(".sjs-ed-json-gutter");
    const statusBox = rootEl.querySelector(".sjs-ed-json-status");
    const lines = currentText.split("\n");
    const check = validateRawJson(currentText);
    const errLine = check.syntaxError ? check.syntaxError.line : -1;

    if (gutter) {
      let gHtml = "";
      for (let i = 1; i <= lines.length; i++) {
        gHtml += '<div class="sjs-ed-ln' + (i === errLine ? " err" : "") + '">' + i + "</div>";
      }
      gutter.innerHTML = gHtml;
    }

    if (statusBox) {
      if (check.syntaxError) {
        statusBox.className = "sjs-ed-json-status error";
        statusBox.innerHTML =
          Icons.ui("warning") +
          " <strong>JSON Syntax Error</strong> (Line " +
          check.syntaxError.line +
          ", Col " +
          check.syntaxError.col +
          "): " +
          Schema.escapeHtml(check.syntaxError.message) +
          " — not applied, the Designer keeps the last valid state.";
      } else if (check.schemaErrors.length > 0 || check.exprErrors.length > 0) {
        const msgs = check.schemaErrors.map(function (e) { return e.message || e.type; })
          .concat(check.exprErrors.map(function (e) { return "Expression in " + (e.obj?.name || "survey") + "." + e.propertyName; }));
        statusBox.className = "sjs-ed-json-status warn";
        statusBox.innerHTML =
          Icons.ui("warning") +
          " <strong>Valid JSON with " +
          msgs.length +
          " Schema/Expression Warning(s):</strong> " +
          Schema.escapeHtml(msgs.slice(0, 3).join(" | "));
      } else {
        const xrUnsupported =
          State.getEditorMode() === "xrtoolkit" && check.parsed
            ? Schema.findUnsupportedXrElements(new Survey.Model(check.parsed))
            : [];
        if (xrUnsupported.length > 0) {
          statusBox.className = "sjs-ed-json-status warn";
          statusBox.innerHTML =
            Icons.ui("warning") +
            " <strong>Valid SurveyJS JSON, but " +
            xrUnsupported.length +
            " element(s) are unsupported in XRToolkit Support:</strong> " +
            Schema.escapeHtml(xrUnsupported.slice(0, 4).map(function (u) { return u.name + " (" + u.type + ")"; }).join(", "));
        } else {
          statusBox.className = "sjs-ed-json-status ok";
          statusBox.innerHTML =
            Icons.ui("check") +
            " Valid SurveyJS JSON schema" +
            (dirty ? " (applying…)" : " (live-synced with Designer)");
        }
      }
    }

    return check;
  }

  function render(forceReload) {
    if (!rootEl) return;
    if (State.getActiveTab() !== "json" && !forceReload) return;
    if (!dirty || forceReload) {
      currentText = JSON.stringify(State.getSurveyJSON(), null, 2);
      dirty = false;
    }

    let html = '<div class="sjs-ed-subtoolbar">';
    html += '<div class="sjs-ed-toolbar-group">';
    html += '<button type="button" class="sjs-ed-btn sjs-ed-btn-secondary sjs-ed-btn-sm sjs-ed-json-format" title="Pretty-print the JSON (2-space indent)">Format</button>';
    html += '<button type="button" class="sjs-ed-btn sjs-ed-btn-secondary sjs-ed-btn-sm sjs-ed-json-minify" title="Remove all whitespace">Minify</button>';
    html += "</div>";
    html += '<div class="sjs-ed-toolbar-group">';
    html += '<button type="button" class="sjs-ed-btn sjs-ed-btn-secondary sjs-ed-btn-sm sjs-ed-json-copy">' + Icons.ui("copy") + " Copy</button>";
    html += '<button type="button" class="sjs-ed-btn sjs-ed-btn-secondary sjs-ed-btn-sm sjs-ed-json-import">' + Icons.ui("upload") + " Load .json</button>";
    html += '<button type="button" class="sjs-ed-btn sjs-ed-btn-secondary sjs-ed-btn-sm sjs-ed-json-export">' + Icons.ui("download") + " Save .json</button>";
    html += "</div></div>";

    html += '<div class="sjs-ed-json-status ok"></div>';
    html += '<div class="sjs-ed-json-editor-wrap">';
    html += '<div class="sjs-ed-json-gutter" aria-hidden="true"></div>';
    html += '<textarea class="sjs-ed-json-textarea" spellcheck="false" wrap="off"></textarea>';
    html += "</div>";

    rootEl.innerHTML = html;

    const ta = rootEl.querySelector(".sjs-ed-json-textarea");
    const gutter = rootEl.querySelector(".sjs-ed-json-gutter");
    ta.value = currentText;

    ta.addEventListener("scroll", function () {
      gutter.scrollTop = ta.scrollTop;
    });

    ta.addEventListener("keydown", function (ev) {
      if (ev.key === "Tab") {
        ev.preventDefault();
        const start = ta.selectionStart;
        const end = ta.selectionEnd;
        ta.value = ta.value.slice(0, start) + "  " + ta.value.slice(end);
        ta.selectionStart = ta.selectionEnd = start + 2;
        onEditorTextChanged(ta.value, false);
      }
    });

    ta.addEventListener("input", function () {
      onEditorTextChanged(ta.value, false);
    });

    // Leaving the editor (e.g. clicking another tab) applies pending edits immediately.
    ta.addEventListener("blur", flushLiveApply);

    rootEl.querySelector(".sjs-ed-json-format").addEventListener("click", function () {
      try {
        const parsed = JSON.parse(ta.value);
        ta.value = JSON.stringify(parsed, null, 2);
        onEditorTextChanged(ta.value, true);
      } catch (e) {}
    });

    rootEl.querySelector(".sjs-ed-json-minify").addEventListener("click", function () {
      try {
        const parsed = JSON.parse(ta.value);
        ta.value = JSON.stringify(parsed);
        onEditorTextChanged(ta.value, true);
      } catch (e) {}
    });

    rootEl.querySelector(".sjs-ed-json-copy").addEventListener("click", function () {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(ta.value).catch(function () {});
      }
    });

    rootEl.querySelector(".sjs-ed-json-import").addEventListener("click", function () {
      State.pickLocalFile(".json,application/json", function (err, content) {
        if (err || !content) return;
        ta.value = content;
        onEditorTextChanged(content, true);
      });
    });

    rootEl.querySelector(".sjs-ed-json-export").addEventListener("click", function () {
      const check = validateRawJson(ta.value);
      const normalized = check.parsed ? Schema.normalizeSurveyJSON(check.parsed) : null;
      const out = normalized ? JSON.stringify(normalized, null, 2) : ta.value;
      if (SurveyEditor.App && typeof SurveyEditor.App.requestSurveyExport === "function") {
        SurveyEditor.App.requestSurveyExport(out, "survey.json", normalized);
      } else {
        State.downloadTextFile("survey.json", out, "application/json;charset=utf-8");
      }
    });

    updateGutterAndStatus();
  }

  function onEditorTextChanged(text, immediate) {
    currentText = text;
    dirty = true;
    if (liveTimer) clearTimeout(liveTimer);
    liveTimer = null;
    if (immediate) {
      applyEditorText();
    } else {
      updateGutterAndStatus();
      liveTimer = setTimeout(applyEditorText, LIVE_APPLY_DELAY_MS);
    }
  }

  function flushLiveApply() {
    if (liveTimer) {
      clearTimeout(liveTimer);
      liveTimer = null;
      applyEditorText();
    }
  }

  // Applies the editor text to the survey. The text itself stays as typed (no re-format,
  // caret untouched); invalid JSON is not applied and the survey keeps its last valid state.
  function applyEditorText() {
    if (liveTimer) clearTimeout(liveTimer);
    liveTimer = null;
    const check = validateRawJson(currentText);
    if (check.syntaxError || !check.parsed) {
      updateGutterAndStatus();
      return false;
    }
    applyingFromEditor = true;
    try {
      State.loadSurveyJSON(check.parsed, "Edit JSON", { source: "json" });
    } finally {
      applyingFromEditor = false;
    }
    dirty = false;
    updateGutterAndStatus();
    return true;
  }

  function mount(el) {
    rootEl = el;
    State.on("tab:changed", function (info) {
      if (info && info.tab === "json") render(true);
    });
    State.on("survey:changed", function (info) {
      if (applyingFromEditor) return;
      if (State.getActiveTab() === "json" && info && info.source !== "json") {
        render(true);
      }
    });
    State.on("survey:reloaded", function () {
      if (applyingFromEditor) return;
      if (State.getActiveTab() === "json") render(true);
    });
    State.on("mode:changed", function () {
      if (State.getActiveTab() === "json") updateGutterAndStatus();
    });
  }

  SurveyEditor.JsonEditor = {
    mount: mount,
    render: render,
    validateRawJson: validateRawJson,
    applyEditorText: applyEditorText,
    flushLiveApply: flushLiveApply,
    setRawTextForTest: function (txt) {
      currentText = txt;
      dirty = true;
      if (rootEl && rootEl.querySelector(".sjs-ed-json-textarea")) {
        rootEl.querySelector(".sjs-ed-json-textarea").value = txt;
      }
      return updateGutterAndStatus();
    }
  };
})(window);
