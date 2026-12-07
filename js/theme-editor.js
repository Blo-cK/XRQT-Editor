/*
 * Copyright 2026 Robert Bienert
 * SPDX-License-Identifier: Apache-2.0
 */
(function (global) {
  "use strict";

  const SurveyEditor = (global.SurveyEditor = global.SurveyEditor || {});
  const Survey = global.Survey;
  const SurveyUI = global.SurveyUI;
  const SurveyTheme = global.SurveyTheme || {};
  const State = SurveyEditor.State;
  const Schema = SurveyEditor.Schema;
  const Icons = SurveyEditor.Icons;

  let rootEl = null;
  let mountEl = null;

  const PRESET_FAMILIES = [
    { key: "Default", label: "Default" },
    { key: "Flat", label: "Flat" },
    { key: "Contrast", label: "Contrast" },
    { key: "Borderless", label: "Borderless" },
    { key: "Plain", label: "Plain" },
    { key: "Monochrome", label: "Monochrome" },
    { key: "Soft", label: "Soft" },
    { key: "ThreeDimensional", label: "3D" }
  ];

  const TOKEN_CONTROLS = [
    { key: "--sjs2-color-project-brand-600", label: "Primary Brand Color", type: "color", fallback: "#19b394" },
    { key: "--sjs2-color-bg-basic-primary", label: "Page Background", type: "color", fallback: "#f3f3f3" },
    { key: "--sjs2-color-bg-basic-secondary", label: "Question Card Background", type: "color", fallback: "#ffffff" },
    { key: "--sjs2-color-fg-basic-primary", label: "Primary Text Color", type: "color", fallback: "#161616" },
    { key: "--sjs2-color-fg-basic-secondary", label: "Secondary Text Color", type: "color", fallback: "#737373" },
    { key: "--sjs2-color-border-basic-secondary", label: "Border Color", type: "color", fallback: "#d4d4d4" },
    { key: "--sjs2-base-unit-font-size", label: "Base Font Unit (e.g. 8px)", type: "text", fallback: "8px" },
    { key: "--sjs2-base-unit-radius", label: "Base Radius Unit (e.g. 8px)", type: "text", fallback: "8px" },
    { key: "--sjs2-base-unit-spacing", label: "Base Spacing Unit (e.g. 8px)", type: "text", fallback: "8px" },
    { key: "--sjs2-typography-font-family-text", label: "Font Family", type: "text", fallback: "Open Sans, sans-serif" }
  ];

  function toHexOrFallback(val, fallback) {
    if (!val) return fallback;
    if (/^#[0-9a-f]{6}$/i.test(val.trim())) return val.trim();
    const m = val.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (m) {
      const hex = function (n) { return ("0" + Math.max(0, Math.min(255, Number(n))).toString(16)).slice(-2); };
      return "#" + hex(m[1]) + hex(m[2]) + hex(m[3]);
    }
    return fallback;
  }

  function findPresetKey(theme) {
    const tName = (theme.themeName || "default").toLowerCase();
    const palette = (theme.colorPalette || "light").toLowerCase() === "dark" ? "Dark" : "Light";
    const suffix = theme.isPanelless ? "Panelless" : "";
    const family = PRESET_FAMILIES.find(function (f) { return f.key.toLowerCase() === tName; }) || PRESET_FAMILIES[0];
    return family.key + palette + suffix;
  }

  function applyPreset(familyKey, palette, panelless) {
    const exportKey = familyKey + (palette === "dark" ? "Dark" : "Light") + (panelless ? "Panelless" : "");
    const preset = SurveyTheme[exportKey];
    const base = preset ? JSON.parse(JSON.stringify(preset)) : {
      themeName: familyKey.toLowerCase(),
      colorPalette: palette,
      isPanelless: !!panelless,
      cssVariables: {}
    };
    if (panelless && base.isPanelless === undefined) base.isPanelless = true;
    State.setThemeJSON(base, "Apply Theme Preset: " + exportKey);
  }

  function unmountLive() {
    if (mountEl && SurveyUI && typeof SurveyUI.unmountComponentAtNode === "function") {
      try {
        SurveyUI.unmountComponentAtNode(mountEl);
      } catch (e) {}
    }
    if (mountEl) mountEl.innerHTML = "";
  }

  function renderLivePreview() {
    if (!rootEl) return;
    mountEl = rootEl.querySelector(".sjs-ed-theme-mount");
    if (!mountEl) return;
    unmountLive();

    const json = State.getSurveyJSON();
    const model = new Survey.Model(json);
    const theme = State.getThemeJSON();
    if (typeof model.applyTheme === "function") {
      try {
        model.applyTheme(theme);
      } catch (e) {}
    }
    model.render(mountEl);
  }

  function render() {
    if (!rootEl) return;
    if (State.getActiveTab() !== "theme") {
      unmountLive();
      return;
    }

    const theme = State.getThemeJSON();
    const cssVars = theme.cssVariables || {};
    const header = theme.header || {};
    const curFamily = PRESET_FAMILIES.find(function (f) { return f.key.toLowerCase() === (theme.themeName || "default").toLowerCase(); }) || PRESET_FAMILIES[0];
    const curPalette = theme.colorPalette === "dark" ? "dark" : "light";
    const curPanelless = Boolean(theme.isPanelless);

    let html = '<div class="sjs-ed-theme-layout">';
    html += '<aside class="sjs-ed-theme-sidebar">';
    html += '<div class="sjs-ed-theme-top">';
    html += '<h3>Theme Editor (<code>ITheme</code>)</h3>';
    html += '<p class="sjs-ed-help-text">Saved separately from Survey JSON so Unity survey exports stay clean.</p>';
    html += '<div class="sjs-ed-inline-actions">';
    html += '<button type="button" class="sjs-ed-btn sjs-ed-btn-secondary sjs-ed-btn-sm sjs-ed-th-imp">' + Icons.ui("upload") + " Import</button>";
    html += '<button type="button" class="sjs-ed-btn sjs-ed-btn-primary sjs-ed-btn-sm sjs-ed-th-exp">' + Icons.ui("download") + " Export Theme JSON</button>";
    html += '<button type="button" class="sjs-ed-btn sjs-ed-btn-secondary sjs-ed-btn-sm sjs-ed-th-rst">Reset</button>';
    html += "</div></div>";

    html += '<div class="sjs-ed-theme-controls">';

    // Preset selector
    html += '<div class="sjs-ed-pg-cat"><div class="sjs-ed-pg-cat-body">';
    html += '<div class="sjs-ed-prop-row"><div class="sjs-ed-prop-head"><span class="sjs-ed-prop-title">Theme Preset</span><code class="sjs-ed-prop-key">themeName</code></div>';
    html += '<select class="sjs-ed-select sjs-ed-th-family">';
    PRESET_FAMILIES.forEach(function (f) {
      html += '<option value="' + f.key + '"' + (f.key === curFamily.key ? " selected" : "") + ">" + Schema.escapeHtml(f.label) + "</option>";
    });
    html += "</select></div>";

    html += '<div class="sjs-ed-prop-row"><div class="sjs-ed-prop-head"><span class="sjs-ed-prop-title">Color Palette</span><code class="sjs-ed-prop-key">colorPalette</code></div>';
    html += '<div class="sjs-ed-pill-group"><button type="button" class="sjs-ed-pill-btn sjs-ed-th-pal ' + (curPalette === "light" ? "active" : "") + '" data-pal="light">Light</button>';
    html += '<button type="button" class="sjs-ed-pill-btn sjs-ed-th-pal ' + (curPalette === "dark" ? "active" : "") + '" data-pal="dark">Dark</button></div></div>';

    html += '<div class="sjs-ed-prop-row"><div class="sjs-ed-prop-head"><span class="sjs-ed-prop-title">Panelless Mode</span><code class="sjs-ed-prop-key">isPanelless</code></div>';
    html += '<label class="sjs-ed-mini-chk"><input type="checkbox" class="sjs-ed-th-panelless"' + (curPanelless ? " checked" : "") + "> Panelless question layout</label></div>";
    html += "</div></div>";

    // Design tokens
    html += '<div class="sjs-ed-pg-cat"><div class="sjs-ed-pg-cat-title"><span>Design Tokens (<code>cssVariables</code>)</span></div><div class="sjs-ed-pg-cat-body">';
    TOKEN_CONTROLS.forEach(function (tok) {
      const val = cssVars[tok.key] || "";
      html += '<div class="sjs-ed-prop-row"><div class="sjs-ed-prop-head"><span class="sjs-ed-prop-title">' + Schema.escapeHtml(tok.label) + '</span><code class="sjs-ed-prop-key">' + Schema.escapeHtml(tok.key) + "</code></div>";
      if (tok.type === "color") {
        html += '<div class="sjs-ed-input-group">';
        html += '<input type="color" class="sjs-ed-color-picker sjs-ed-th-tok-col" data-tok="' + Schema.escapeHtml(tok.key) + '" value="' + Schema.escapeHtml(toHexOrFallback(val, tok.fallback)) + '">';
        html += '<textarea rows="1" spellcheck="false" class="sjs-ed-input sjs-ed-mono sjs-ed-autogrow sjs-ed-th-tok-txt" data-tok="' + Schema.escapeHtml(tok.key) + '" placeholder="' + Schema.escapeHtml(tok.fallback) + '">' + Schema.escapeHtml(val) + "</textarea>";
        html += "</div>";
      } else {
        html += '<textarea rows="1" spellcheck="false" class="sjs-ed-input sjs-ed-mono sjs-ed-autogrow sjs-ed-th-tok-txt" data-tok="' + Schema.escapeHtml(tok.key) + '" placeholder="' + Schema.escapeHtml(tok.fallback) + '">' + Schema.escapeHtml(val) + "</textarea>";
      }
      html += "</div>";
    });
    html += "</div></div>";

    // Background & Header
    html += '<div class="sjs-ed-pg-cat"><div class="sjs-ed-pg-cat-title">Background & Header</div><div class="sjs-ed-pg-cat-body">';
    html += '<div class="sjs-ed-prop-row"><div class="sjs-ed-prop-head"><span class="sjs-ed-prop-title">Background Image URL</span><code class="sjs-ed-prop-key">backgroundImage</code></div>';
    html += '<textarea rows="1" spellcheck="false" data-collapse-data-uri class="sjs-ed-input sjs-ed-autogrow sjs-ed-th-root" data-th="backgroundImage" placeholder="https://... or data:image/...">' + Schema.escapeHtml(theme.backgroundImage || "") + "</textarea></div>";

    html += '<div class="sjs-ed-prop-row"><div class="sjs-ed-prop-head"><span class="sjs-ed-prop-title">Background Opacity</span><code class="sjs-ed-prop-key">backgroundOpacity</code></div>';
    html += '<input type="number" min="0" max="1" step="0.1" class="sjs-ed-input sjs-ed-th-root-num" data-th="backgroundOpacity" value="' + Schema.escapeHtml(theme.backgroundOpacity !== undefined ? theme.backgroundOpacity : 1) + '"></div>';

    html += '<div class="sjs-ed-prop-row"><div class="sjs-ed-prop-head"><span class="sjs-ed-prop-title">Header View</span><code class="sjs-ed-prop-key">headerView</code></div>';
    html += '<select class="sjs-ed-select sjs-ed-th-root" data-th="headerView"><option value="basic"' + (theme.headerView !== "advanced" ? " selected" : "") + '>basic</option><option value="advanced"' + (theme.headerView === "advanced" ? " selected" : "") + ">advanced</option></select></div>";

    if (theme.headerView === "advanced") {
      html += '<div class="sjs-ed-prop-row"><div class="sjs-ed-prop-head"><span class="sjs-ed-prop-title">Header Height (px)</span><code class="sjs-ed-prop-key">header.height</code></div>';
      html += '<input type="number" class="sjs-ed-input sjs-ed-th-hdr-num" data-hk="height" value="' + Schema.escapeHtml(header.height !== undefined ? header.height : 256) + '"></div>';
      html += '<div class="sjs-ed-prop-row"><div class="sjs-ed-prop-head"><span class="sjs-ed-prop-title">Overlap Content</span><code class="sjs-ed-prop-key">header.overlapEnabled</code></div>';
      html += '<label class="sjs-ed-mini-chk"><input type="checkbox" class="sjs-ed-th-hdr-chk" data-hk="overlapEnabled"' + (header.overlapEnabled ? " checked" : "") + "> Overlap</label></div>";
      html += '<div class="sjs-ed-prop-row"><div class="sjs-ed-prop-head"><span class="sjs-ed-prop-title">Header Background Image</span><code class="sjs-ed-prop-key">header.backgroundImage</code></div>';
      html += '<textarea rows="1" spellcheck="false" data-collapse-data-uri class="sjs-ed-input sjs-ed-autogrow sjs-ed-th-hdr-txt" data-hk="backgroundImage">' + Schema.escapeHtml(header.backgroundImage || "") + "</textarea></div>";
    }
    html += "</div></div>";

    html += "</div></aside>";
    html += '<div class="sjs-ed-theme-preview-pane"><div class="sjs-ed-theme-mount sjs-preview-host"></div></div>';
    html += "</div>";

    const prevScroll = rootEl.querySelector(".sjs-ed-theme-controls")?.scrollTop || 0;
    rootEl.innerHTML = html;
    const ctrlEl = rootEl.querySelector(".sjs-ed-theme-controls");
    if (ctrlEl) ctrlEl.scrollTop = prevScroll;

    // Bindings
    rootEl.querySelector(".sjs-ed-th-family").addEventListener("change", function (ev) {
      applyPreset(ev.target.value, curPalette, curPanelless);
    });
    rootEl.querySelectorAll(".sjs-ed-th-pal").forEach(function (btn) {
      btn.addEventListener("click", function () {
        applyPreset(curFamily.key, btn.getAttribute("data-pal"), curPanelless);
      });
    });
    rootEl.querySelector(".sjs-ed-th-panelless").addEventListener("change", function (ev) {
      applyPreset(curFamily.key, curPalette, ev.target.checked);
    });

    rootEl.querySelectorAll(".sjs-ed-th-tok-col").forEach(function (colIn) {
      const key = colIn.getAttribute("data-tok");
      colIn.addEventListener("change", function () {
        const next = State.getThemeJSON();
        next.cssVariables = next.cssVariables || {};
        next.cssVariables[key] = colIn.value;
        State.setThemeJSON(next, "Edit Theme Token " + key);
      });
    });
    rootEl.querySelectorAll(".sjs-ed-th-tok-txt").forEach(function (txtIn) {
      const key = txtIn.getAttribute("data-tok");
      txtIn.addEventListener("change", function () {
        const next = State.getThemeJSON();
        next.cssVariables = next.cssVariables || {};
        if (txtIn.value.trim()) next.cssVariables[key] = txtIn.value.trim();
        else delete next.cssVariables[key];
        State.setThemeJSON(next, "Edit Theme Token " + key);
      });
    });

    rootEl.querySelectorAll(".sjs-ed-th-root").forEach(function (inp) {
      const k = inp.getAttribute("data-th");
      inp.addEventListener("change", function () {
        const next = State.getThemeJSON();
        if (inp.value.trim()) next[k] = inp.value.trim();
        else delete next[k];
        State.setThemeJSON(next, "Update Theme " + k);
      });
    });
    rootEl.querySelectorAll(".sjs-ed-th-root-num").forEach(function (inp) {
      const k = inp.getAttribute("data-th");
      inp.addEventListener("change", function () {
        const next = State.getThemeJSON();
        next[k] = Number(inp.value);
        State.setThemeJSON(next, "Update Theme " + k);
      });
    });
    rootEl.querySelectorAll(".sjs-ed-th-hdr-num").forEach(function (inp) {
      const hk = inp.getAttribute("data-hk");
      inp.addEventListener("change", function () {
        const next = State.getThemeJSON();
        next.header = next.header || {};
        next.header[hk] = Number(inp.value);
        State.setThemeJSON(next, "Update Header " + hk);
      });
    });
    rootEl.querySelectorAll(".sjs-ed-th-hdr-chk").forEach(function (inp) {
      const hk = inp.getAttribute("data-hk");
      inp.addEventListener("change", function () {
        const next = State.getThemeJSON();
        next.header = next.header || {};
        next.header[hk] = inp.checked;
        State.setThemeJSON(next, "Update Header " + hk);
      });
    });
    rootEl.querySelectorAll(".sjs-ed-th-hdr-txt").forEach(function (inp) {
      const hk = inp.getAttribute("data-hk");
      inp.addEventListener("change", function () {
        const next = State.getThemeJSON();
        next.header = next.header || {};
        next.header[hk] = inp.value.trim();
        State.setThemeJSON(next, "Update Header " + hk);
      });
    });

    rootEl.querySelector(".sjs-ed-th-exp").addEventListener("click", function () {
      State.downloadTextFile("survey-theme.json", JSON.stringify(State.getThemeJSON(), null, 2), "application/json;charset=utf-8");
    });
    rootEl.querySelector(".sjs-ed-th-imp").addEventListener("click", function () {
      State.pickLocalFile(".json,application/json", function (err, content) {
        if (err || !content) return;
        try {
          const parsed = JSON.parse(content);
          State.setThemeJSON(parsed, "Import Theme JSON");
        } catch (e) {}
      });
    });
    rootEl.querySelector(".sjs-ed-th-rst").addEventListener("click", function () {
      State.setThemeJSON(State.DEFAULT_THEME, "Reset Theme");
    });

    renderLivePreview();
  }

  function mount(el) {
    rootEl = el;
    State.on("tab:changed", function (info) {
      if (info && info.tab === "theme") render();
      else unmountLive();
    });
    State.on("theme:changed", function () {
      if (State.getActiveTab() === "theme") render();
    });
    State.on("survey:reloaded", function () {
      if (State.getActiveTab() === "theme") render();
    });
  }

  SurveyEditor.ThemeEditor = {
    mount: mount,
    render: render,
    applyPreset: applyPreset,
    findPresetKey: findPresetKey
  };
})(window);
