/*
 * Copyright 2026 Robert Bienert
 * SPDX-License-Identifier: Apache-2.0
 */
(function (global) {
  "use strict";

  const SurveyEditor = (global.SurveyEditor = global.SurveyEditor || {});
  const Survey = global.Survey;
  const SurveyUI = global.SurveyUI;
  const State = SurveyEditor.State;
  const Schema = SurveyEditor.Schema;
  const Icons = SurveyEditor.Icons;

  const DEVICES = [
    { id: "desktop", label: "Desktop (100%)", width: "100%", height: "100%" },
    { id: "laptop", label: "Laptop (1280×800)", width: 1280, height: 800 },
    { id: "tablet", label: "Tablet (768×1024)", width: 768, height: 1024 },
    { id: "iphone", label: "Mobile iPhone (390×844)", width: 390, height: 844 },
    { id: "android", label: "Mobile Android (360×800)", width: 360, height: 800 }
  ];

  let rootEl = null;
  let activeDevice = "desktop";
  let landscape = false;
  let showInvisible = false;
  let previewLocale = "";
  let showResultsPane = true;
  let previewModel = null;
  let mountContainer = null;
  let latestResults = { data: {}, plainData: [], completed: false };

  function unmountPreview() {
    if (mountContainer && SurveyUI && typeof SurveyUI.unmountComponentAtNode === "function") {
      try {
        SurveyUI.unmountComponentAtNode(mountContainer);
      } catch (e) {}
    }
    if (mountContainer) {
      mountContainer.innerHTML = "";
    }
    previewModel = null;
  }

  function refreshResultsDisplay() {
    if (!rootEl) return;
    const preEl = rootEl.querySelector(".sjs-ed-results-json");
    const statusEl = rootEl.querySelector(".sjs-ed-results-status");
    if (preEl) {
      preEl.textContent = JSON.stringify(latestResults.data, null, 2);
    }
    if (statusEl) {
      statusEl.textContent = latestResults.completed ? "Completed Payload" : "Live Draft Data";
      statusEl.className = "sjs-ed-results-status " + (latestResults.completed ? "done" : "live");
    }
  }

  function mountSurveyInstance() {
    if (!rootEl) return;
    mountContainer = rootEl.querySelector(".sjs-ed-preview-mount");
    if (!mountContainer) return;
    unmountPreview();

    const json = State.getSurveyJSON();
    previewModel = new Survey.Model(json);
    previewModel.showInvisibleElements = showInvisible;
    if (previewLocale) {
      previewModel.locale = previewLocale;
    }

    const theme = State.getThemeJSON();
    if (theme && typeof previewModel.applyTheme === "function") {
      try {
        previewModel.applyTheme(theme);
      } catch (e) {}
    }

    latestResults = { data: previewModel.data || {}, plainData: [], completed: false };

    previewModel.onValueChanged.add(function (sender) {
      latestResults = {
        data: sender.data || {},
        plainData: typeof sender.getPlainData === "function" ? sender.getPlainData() : [],
        completed: false
      };
      refreshResultsDisplay();
    });

    previewModel.onCurrentPageChanged.add(function (sender) {
      const pageSel = rootEl.querySelector(".sjs-ed-prev-page-sel");
      if (pageSel && sender.currentPage) {
        pageSel.value = sender.currentPage.name;
      }
    });

    previewModel.onComplete.add(function (sender) {
      latestResults = {
        data: sender.data || {},
        plainData: typeof sender.getPlainData === "function" ? sender.getPlainData() : [],
        completed: true
      };
      refreshResultsDisplay();
    });

    previewModel.render(mountContainer);

    // Populate page dropdown accurately from rendered model
    const pageSel = rootEl.querySelector(".sjs-ed-prev-page-sel");
    if (pageSel) {
      pageSel.innerHTML = "";
      (previewModel.pages || []).forEach(function (pg, idx) {
        const opt = document.createElement("option");
        opt.value = pg.name;
        opt.textContent = pg.title || pg.name || "Page " + (idx + 1);
        if (previewModel.currentPage && previewModel.currentPage.name === pg.name) {
          opt.selected = true;
        }
        pageSel.appendChild(opt);
      });
    }
    refreshResultsDisplay();
  }

  function getFrameStyle() {
    const dev = DEVICES.find(function (d) { return d.id === activeDevice; }) || DEVICES[0];
    if (dev.id === "desktop") {
      return "width:100%;height:100%;max-width:100%;";
    }
    const w = landscape ? dev.height : dev.width;
    const h = landscape ? dev.width : dev.height;
    return "width:" + w + "px;min-height:" + h + "px;max-width:100%;";
  }

  function render() {
    if (!rootEl) return;
    if (State.getActiveTab() !== "preview") {
      unmountPreview();
      return;
    }

    const survey = State.getSurvey();
    const usedLocales = survey.getUsedLocales ? survey.getUsedLocales() : [];
    const localeNames = Survey.surveyLocalization.localeNames || {};
    const allLocs = new Set(["", "en"].concat(usedLocales));
    if (survey.locale) allLocs.add(survey.locale);

    let html = '<div class="sjs-ed-subtoolbar">';
    html += '<div class="sjs-ed-toolbar-group">';
    html += '<label class="sjs-ed-inline-lbl">Device <select class="sjs-ed-select sjs-ed-prev-device">';
    DEVICES.forEach(function (d) {
      html += '<option value="' + d.id + '"' + (d.id === activeDevice ? " selected" : "") + ">" + Schema.escapeHtml(d.label) + "</option>";
    });
    html += "</select></label>";

    if (activeDevice !== "desktop") {
      html +=
        '<button type="button" class="sjs-ed-btn sjs-ed-btn-secondary sjs-ed-btn-sm sjs-ed-prev-rotate" title="Rotate Portrait / Landscape">' +
        Icons.ui("rotate") +
        (landscape ? " Landscape" : " Portrait") +
        "</button>";
    }

    html += '<label class="sjs-ed-inline-lbl">Page <select class="sjs-ed-select sjs-ed-prev-page-sel"></select></label>';

    html += '<label class="sjs-ed-inline-lbl">Locale <select class="sjs-ed-select sjs-ed-prev-locale">';
    allLocs.forEach(function (loc) {
      const lbl = loc === "" ? "Survey Default (" + (survey.locale || "en") + ")" : loc + (localeNames[loc] ? " - " + localeNames[loc] : "");
      html += '<option value="' + Schema.escapeHtml(loc) + '"' + (previewLocale === loc ? " selected" : "") + ">" + Schema.escapeHtml(lbl) + "</option>";
    });
    html += "</select></label>";

    html +=
      '<label class="sjs-ed-mini-chk"><input type="checkbox" class="sjs-ed-prev-invis"' +
      (showInvisible ? " checked" : "") +
      "> Show Invisible Elements</label>";
    html += "</div>";

    html += '<div class="sjs-ed-toolbar-group">';
    html += '<button type="button" class="sjs-ed-btn sjs-ed-btn-secondary sjs-ed-btn-sm sjs-ed-prev-restart">' + Icons.ui("reset") + " Restart Survey</button>";
    html += '<button type="button" class="sjs-ed-btn sjs-ed-btn-secondary sjs-ed-btn-sm sjs-ed-prev-toggle-res">' + (showResultsPane ? "Hide Results JSON" : "Show Results JSON") + "</button>";
    html += "</div></div>";

    html += '<div class="sjs-ed-preview-body">';
    html += '<div class="sjs-ed-preview-stage">';
    html += '<div class="sjs-ed-device-frame ' + (activeDevice === "desktop" ? "desktop" : "simulated") + '" style="' + getFrameStyle() + '">';
    html += '<div class="sjs-ed-preview-mount sjs-preview-host"></div>';
    html += "</div></div>";

    if (showResultsPane) {
      html += '<aside class="sjs-ed-results-pane">';
      html += '<div class="sjs-ed-results-head"><div><strong>Survey Results JSON</strong><span class="sjs-ed-results-status live">Live Draft Data</span></div>';
      html += '<button type="button" class="sjs-ed-btn-xs sjs-ed-copy-results">' + Icons.ui("copy") + " Copy</button></div>";
      html += '<pre class="sjs-ed-results-json">{}</pre>';
      html += "</aside>";
    }
    html += "</div>";

    rootEl.innerHTML = html;

    rootEl.querySelector(".sjs-ed-prev-device").addEventListener("change", function (ev) {
      activeDevice = ev.target.value;
      render();
    });

    const rotBtn = rootEl.querySelector(".sjs-ed-prev-rotate");
    if (rotBtn) {
      rotBtn.addEventListener("click", function () {
        landscape = !landscape;
        render();
      });
    }

    rootEl.querySelector(".sjs-ed-prev-page-sel").addEventListener("change", function (ev) {
      if (previewModel) {
        const pg = previewModel.getPageByName(ev.target.value);
        if (pg) previewModel.currentPage = pg;
      }
    });

    rootEl.querySelector(".sjs-ed-prev-locale").addEventListener("change", function (ev) {
      previewLocale = ev.target.value;
      if (previewModel) {
        previewModel.locale = previewLocale;
      }
    });

    rootEl.querySelector(".sjs-ed-prev-invis").addEventListener("change", function (ev) {
      showInvisible = ev.target.checked;
      if (previewModel) {
        previewModel.showInvisibleElements = showInvisible;
      }
    });

    rootEl.querySelector(".sjs-ed-prev-restart").addEventListener("click", function () {
      mountSurveyInstance();
    });

    rootEl.querySelector(".sjs-ed-prev-toggle-res").addEventListener("click", function () {
      showResultsPane = !showResultsPane;
      render();
    });

    const copyRes = rootEl.querySelector(".sjs-ed-copy-results");
    if (copyRes) {
      copyRes.addEventListener("click", function () {
        const txt = JSON.stringify(latestResults.data, null, 2);
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).catch(function () {});
        }
      });
    }

    mountSurveyInstance();
  }

  function mount(el) {
    rootEl = el;
    State.on("tab:changed", function (info) {
      if (info && info.tab === "preview") render();
      else unmountPreview();
    });
    State.on("theme:changed", function () {
      if (State.getActiveTab() === "preview") render();
    });
    State.on("survey:reloaded", function () {
      if (State.getActiveTab() === "preview") render();
    });
  }

  SurveyEditor.Preview = {
    mount: mount,
    render: render
  };
})(window);
