/*
 * Copyright 2026 Robert Bienert
 * SPDX-License-Identifier: Apache-2.0
 */
(function (global) {
  "use strict";

  const SurveyEditor = (global.SurveyEditor = global.SurveyEditor || {});
  const State = SurveyEditor.State;
  const Schema = SurveyEditor.Schema;
  const Icons = SurveyEditor.Icons;
  const Modals = SurveyEditor.Modals;

  function updateHeaderButtons() {
    const undoBtn = document.getElementById("sjs-btn-undo");
    const redoBtn = document.getElementById("sjs-btn-redo");
    if (undoBtn) undoBtn.disabled = !State.canUndo();
    if (redoBtn) redoBtn.disabled = !State.canRedo();

    const saveBadge = document.getElementById("sjs-save-badge");
    if (saveBadge) {
      const info = State.getHistoryInfo();
      if (!info.storageSupported) {
        saveBadge.textContent = "Export to Save";
      } else if (info.lastSavedAt) {
        saveBadge.textContent = "Auto-saved";
      }
    }
  }

  function updateTabPanels(activeTab) {
    document.querySelectorAll("[data-tab-target]").forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-tab-target") === activeTab);
    });
    document.querySelectorAll(".sjs-ed-view").forEach(function (view) {
      view.classList.toggle("active", view.id === "sjs-view-" + activeTab);
    });
  }

  function updateModeUI(mode) {
    document.querySelectorAll(".sjs-ed-mode-btn[data-editor-mode]").forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-editor-mode") === mode);
    });
    const themeTabBtn = document.querySelector('[data-tab-target="theme"]');
    if (themeTabBtn) {
      themeTabBtn.style.display = Schema.isTabSupportedInMode("theme", mode) ? "" : "none";
    }
    const appRoot = document.getElementById("sjs-editor-app");
    if (appRoot) {
      appRoot.setAttribute("data-editor-mode", mode);
    }
  }

  function openProjectModal() {
    const wrap = document.createElement("div");
    wrap.innerHTML =
      '<p class="sjs-ed-help-text">Standard <strong>Export Survey JSON</strong> outputs pure SurveyJS schema JSON (ideal for Unity Engine). Use Project files only when you want to bundle Survey JSON + Theme JSON together for backup.</p>' +
      '<div class="sjs-ed-inline-actions">' +
      '<button type="button" class="sjs-ed-btn sjs-ed-btn-primary sjs-ed-proj-exp">Export Combined Project (.sjsproj.json)</button>' +
      '<button type="button" class="sjs-ed-btn sjs-ed-btn-secondary sjs-ed-proj-imp">Import Combined Project</button>' +
      '<button type="button" class="sjs-ed-btn sjs-ed-btn-danger sjs-ed-proj-reset">Clear Saved Auto-Save</button>' +
      "</div>";

    Modals.openModal({
      title: "Project & Storage Options",
      sizeClass: "sjs-ed-modal-md",
      bodyEl: wrap,
      buttons: [{ label: "Close", cls: "sjs-ed-btn-secondary" }],
      onMount: function (dialog, closeModal) {
        dialog.querySelector(".sjs-ed-proj-exp").addEventListener("click", function () {
          const bundle = {
            format: "surveyjs-local-editor-project",
            version: 1,
            survey: State.getSurveyJSON(),
            theme: State.getThemeJSON()
          };
          State.downloadTextFile("survey-project.sjsproj.json", JSON.stringify(bundle, null, 2));
        });
        dialog.querySelector(".sjs-ed-proj-imp").addEventListener("click", function () {
          State.pickLocalFile(".json,application/json", function (err, content) {
            if (err || !content) return;
            try {
              const parsed = JSON.parse(content);
              if (parsed.survey) {
                State.loadSurveyJSON(parsed.survey, "Import Project");
                if (parsed.theme) State.setThemeJSON(parsed.theme, "Import Project Theme");
              } else {
                State.loadSurveyJSON(parsed, "Import JSON");
              }
              closeModal();
            } catch (e) {}
          });
        });
        dialog.querySelector(".sjs-ed-proj-reset").addEventListener("click", function () {
          State.clearSavedStorage();
          closeModal();
        });
      }
    });
  }

  function openAboutModal() {
    const wrap = document.createElement("div");
    wrap.innerHTML =
      '<p class="sjs-ed-about-lead"><strong>XRQT Editor v1.0.0</strong> <span class="sjs-ed-muted">(based on SurveyJS Form Library v3.2.7)</span></p>' +
      '<p class="sjs-ed-help-text">Offline-capable companion web editor for the <strong>XR Questionnaire Toolkit (XRQT)</strong> Unity package.</p>' +
      '<div class="sjs-ed-about-links">' +
      '<div><strong>XR Questionnaire Toolkit (Unity Package):</strong><br>' +
      '<a href="https://github.com/Blo-cK/XR-Questionnaire-Toolkit" target="_blank" rel="noopener noreferrer">https://github.com/Blo-cK/XR-Questionnaire-Toolkit</a></div>' +
      '<div><strong>XRQT Editor (Repository):</strong><br>' +
      '<a href="https://github.com/Blo-cK/XRQT-Editor" target="_blank" rel="noopener noreferrer">https://github.com/Blo-cK/XRQT-Editor</a></div>' +
      "</div>" +
      '<div class="sjs-ed-about-meta">' +
      "<p>Licensed under <strong>Apache License 2.0</strong> – Copyright 2026 Robert Bienert.</p>" +
      "<p>Developed as part of a master&#39;s thesis at Hochschule Karlsruhe, Institut für Intelligente Interaktion und Immersive Erfahrung (IIIX).</p>" +
      "<p>XRQT is an independent open-source project and is not affiliated with or endorsed by Devsoft Baltic OÜ / SurveyJS.</p>" +
      "</div>";

    Modals.openModal({
      title: "About XRQT Editor",
      sizeClass: "sjs-ed-modal-md",
      bodyEl: wrap,
      buttons: [{ label: "Close", cls: "sjs-ed-btn-secondary" }]
    });
  }

  function requestSurveyExport(customJsonText, customFilename, parsedOverride) {
    if (SurveyEditor.JsonEditor) SurveyEditor.JsonEditor.flushLiveApply();
    State.flushDebouncedCommit();
    const json = parsedOverride || State.getSurveyJSON();
    const text = customJsonText !== undefined ? customJsonText : JSON.stringify(json, null, 2);
    const titleSlug = String(json.title && typeof json.title === "string" ? json.title : "survey")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "survey";
    const filename = customFilename || (titleSlug + ".json");

    function doDownload() {
      State.downloadTextFile(filename, text, "application/json;charset=utf-8");
    }

    if (State.getEditorMode() === "xrtoolkit") {
      const checkModel = parsedOverride ? new global.Survey.Model(parsedOverride) : State.getSurvey();
      const unsupported = Schema.findUnsupportedXrElements(checkModel);
      if (unsupported.length > 0) {
        Modals.openXrExportWarningModal(unsupported, doDownload);
        return;
      }
    }
    doDownload();
  }

  function exportSurveyJsonFile() {
    requestSurveyExport();
  }

  function init() {
    State.init();

    // Inject icons into top toolbar buttons
    document.getElementById("sjs-btn-undo").innerHTML = Icons.ui("undo");
    document.getElementById("sjs-btn-redo").innerHTML = Icons.ui("redo");
    document.getElementById("sjs-btn-open").innerHTML = Icons.ui("upload") + " Open";
    document.getElementById("sjs-btn-export").innerHTML = Icons.ui("download") + " Export JSON";
    document.getElementById("sjs-btn-copy").innerHTML = Icons.ui("copy") + " Copy";
    const aboutBtn = document.getElementById("sjs-btn-about");
    if (aboutBtn) aboutBtn.innerHTML = Icons.ui("info");

    // Mount modules
    SurveyEditor.Toolbox.mount(document.getElementById("sjs-toolbox-panel"));
    SurveyEditor.Designer.mount(document.getElementById("sjs-designer-panel"));
    SurveyEditor.PropertyGrid.mount(document.getElementById("sjs-property-grid-panel"));
    SurveyEditor.Preview.mount(document.getElementById("sjs-view-preview"));
    SurveyEditor.Logic.mount(document.getElementById("sjs-view-logic"));
    SurveyEditor.JsonEditor.mount(document.getElementById("sjs-view-json"));
    SurveyEditor.Translation.mount(document.getElementById("sjs-view-translation"));
    SurveyEditor.ThemeEditor.mount(document.getElementById("sjs-view-theme"));

    // Tab switching
    document.querySelectorAll("[data-tab-target]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        State.setActiveTab(btn.getAttribute("data-tab-target"));
      });
    });

    // Mode switching (XRToolkit Support vs Full SurveyJS)
    document.querySelectorAll(".sjs-ed-mode-btn[data-editor-mode]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        State.setEditorMode(btn.getAttribute("data-editor-mode"));
      });
    });

    State.on("tab:changed", function (info) {
      updateTabPanels(info.tab);
    });
    State.on("mode:changed", function (info) {
      updateModeUI(info.mode);
    });
    State.on("history:changed", updateHeaderButtons);
    State.on("storage:saved", updateHeaderButtons);

    // Header Actions
    document.getElementById("sjs-btn-new").addEventListener("click", function () {
      Modals.openNewSurveyModal();
    });
    document.getElementById("sjs-btn-open").addEventListener("click", function () {
      State.pickLocalFile(".json,application/json", function (err, content) {
        if (err || !content) return;
        try {
          const parsed = JSON.parse(content);
          if (parsed && parsed.format === "surveyjs-local-editor-project" && parsed.survey) {
            State.loadSurveyJSON(parsed.survey, "Open Project Survey");
            if (parsed.theme) State.setThemeJSON(parsed.theme, "Open Project Theme");
          } else {
            State.loadSurveyJSON(parsed, "Open Survey JSON");
          }
        } catch (e) {
          Modals.openModal({
            title: "Invalid JSON File",
            bodyHtml: '<div class="sjs-ed-status-err">' + Schema.escapeHtml(e.message) + "</div>",
            buttons: [{ label: "OK", cls: "sjs-ed-btn-primary" }]
          });
        }
      });
    });
    document.getElementById("sjs-btn-export").addEventListener("click", exportSurveyJsonFile);
    document.getElementById("sjs-btn-copy").addEventListener("click", function () {
      State.flushDebouncedCommit();
      const txt = JSON.stringify(State.getSurveyJSON(), null, 2);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).catch(function () {});
      }
      const btn = document.getElementById("sjs-btn-copy");
      const prev = btn.innerHTML;
      btn.innerHTML = Icons.ui("check") + " Copied!";
      setTimeout(function () { btn.innerHTML = prev; }, 1200);
    });
    document.getElementById("sjs-btn-undo").addEventListener("click", function () {
      State.undo();
    });
    document.getElementById("sjs-btn-redo").addEventListener("click", function () {
      State.redo();
    });
    document.getElementById("sjs-btn-project").addEventListener("click", openProjectModal);
    if (aboutBtn) aboutBtn.addEventListener("click", openAboutModal);

    // Global Keyboard Shortcuts
    document.addEventListener("keydown", function (ev) {
      const mod = ev.ctrlKey || ev.metaKey;
      const inEditable = ev.target && (ev.target.tagName === "INPUT" || ev.target.tagName === "TEXTAREA" || ev.target.tagName === "SELECT" || ev.target.isContentEditable);

      if (mod && ev.key.toLowerCase() === "s") {
        ev.preventDefault();
        exportSurveyJsonFile();
        return;
      }
      if (mod && !inEditable && ev.key.toLowerCase() === "z") {
        ev.preventDefault();
        if (ev.shiftKey) State.redo();
        else State.undo();
        return;
      }
      if (mod && !inEditable && ev.key.toLowerCase() === "y") {
        ev.preventDefault();
        State.redo();
      }
    });

    updateModeUI(State.getEditorMode());
    updateTabPanels(State.getActiveTab());
    updateHeaderButtons();
  }

  SurveyEditor.App = {
    requestSurveyExport: requestSurveyExport
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})(window);
