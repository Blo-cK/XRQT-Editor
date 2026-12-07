/*
 * Copyright 2026 Robert Bienert
 * SPDX-License-Identifier: Apache-2.0
 */
(function (global) {
  "use strict";

  const SurveyEditor = (global.SurveyEditor = global.SurveyEditor || {});
  const Survey = global.Survey;
  const Schema = SurveyEditor.Schema;

  const STORAGE_KEY_SURVEY = "sjs_offline_editor_survey_v1";
  const STORAGE_KEY_THEME = "sjs_offline_editor_theme_v1";
  const STORAGE_KEY_MODE = "sjs_offline_editor_mode_v2";
  const MAX_HISTORY = 60;

  const DEFAULT_THEME = {
    themeName: "default",
    colorPalette: "light",
    isPanelless: false,
    cssVariables: {}
  };

  function createBlankSurveyJSON() {
    return {
      title: "Untitled Survey",
      pages: [
        {
          name: "page1"
        }
      ]
    };
  }

  const TEMPLATES = {
    blank: {
      name: "Blank Survey",
      description: "Clean single-page survey ready for your questions.",
      xrCompatible: true,
      json: createBlankSurveyJSON()
    },
    xrToolkitSample: {
      name: "XRToolkit Playtest Survey (XRQT Phase 3.1)",
      description: "Uses only XRQT-supported VR-UI templates (Single/Multiple Choice, Dropdown, Image Picker, Boolean, Rating, Matrix, Panels, visibleIf & Translations).",
      xrCompatible: true,
      json: {
        title: {
          default: "XR Playtest Evaluation",
          de: "XR-Playtest-Auswertung"
        },
        description: {
          default: "Compatible with XRQT (Choice, Dropdown, Image Choice, Boolean, Rating, Matrix, Panels, visibleIf).",
          de: "Kompatibel mit XRQT (Auswahl, Dropdown, Bildauswahl, Ja/Nein, Bewertung, Matrix, Panels, visibleIf)."
        },
        showProgressBar: true,
        progressBarLocation: "top",
        pages: [
          {
            name: "page1",
            title: { default: "Presence & Comfort", de: "Präsenz & Komfort" },
            elements: [
              {
                type: "panel",
                name: "comfortPanel",
                title: { default: "Comfort Assessment", de: "Komfortbewertung" },
                elements: [
                  {
                    type: "rating",
                    name: "comfortRating",
                    title: { default: "How comfortable was the XR session?", de: "Wie angenehm war die XR-Sitzung?" },
                    isRequired: true,
                    rateMin: 1,
                    rateMax: 5,
                    minRateDescription: { default: "Uncomfortable", de: "Unangenehm" },
                    maxRateDescription: { default: "Very Comfortable", de: "Sehr angenehm" }
                  },
                  {
                    type: "rating",
                    name: "immersionRating",
                    title: { default: "How immersed did you feel?", de: "Wie stark war das Präsenzgefühl?" },
                    rateType: "stars",
                    rateMax: 5
                  }
                ]
              }
            ]
          },
          {
            name: "page2",
            title: { default: "Interaction Ratings", de: "Interaktionsbewertung" },
            elements: [
              {
                type: "matrix",
                name: "systemMatrix",
                title: { default: "Rate each XR interaction mechanic:", de: "Bewerte jede XR-Interaktion:" },
                eachRowRequired: true,
                columns: [
                  { value: 1, text: "Poor" },
                  { value: 2, text: "Fair" },
                  { value: 3, text: "Good" },
                  { value: 4, text: "Excellent" }
                ],
                rows: [
                  { value: "grab", text: { default: "Object Grabbing", de: "Greifen von Objekten" } },
                  { value: "locomotion", text: { default: "Locomotion", de: "Fortbewegung" } },
                  { value: "ui", text: { default: "Spatial UI", de: "Räumliches UI" } }
                ]
              },
              {
                type: "rating",
                name: "followUpScore",
                title: { default: "Rate overall motion sickness (shown when comfort <= 3)", de: "Bewerte Motion-Sickness (bei Komfort <= 3)" },
                visibleIf: "{comfortRating} <= 3",
                rateMin: 1,
                rateMax: 5
              }
            ]
          }
        ],
        calculatedValues: [
          {
            name: "needsComfortReview",
            expression: "{comfortRating} <= 2",
            includeIntoResult: true
          }
        ]
      }
    },
    unityFeedback: {
      name: "Unity Playtest Feedback Survey",
      description: "Multi-page game playtest survey showcasing conditional logic, ratings, sliders, matrices, and localization.",
      xrCompatible: false,
      json: {
        title: {
          default: "Playtest Feedback Survey",
          de: "Playtest-Feedback-Umfrage"
        },
        description: {
          default: "Exported directly for Unity Engine runtime consumption.",
          de: "Direkt für die Verarbeitung in Unity Engine exportiert."
        },
        showProgressBar: true,
        progressBarLocation: "top",
        pages: [
          {
            name: "page1",
            title: { default: "Player Profile", de: "Spielerprofil" },
            elements: [
              {
                type: "text",
                name: "playerAlias",
                title: { default: "Player Alias", de: "Spielername" },
                isRequired: true,
                placeholder: "e.g. Commander_01"
              },
              {
                type: "radiogroup",
                name: "platform",
                title: { default: "Primary Platform", de: "Hauptplattform" },
                isRequired: true,
                choices: [
                  { value: "pc", text: { default: "PC (Windows/Linux)", de: "PC (Windows/Linux)" } },
                  { value: "mac", text: "macOS" },
                  { value: "console", text: { default: "Console", de: "Konsole" } },
                  { value: "vr", text: "VR Headset" }
                ]
              },
              {
                type: "slider",
                name: "hoursPlayed",
                title: { default: "Hours Played This Build", de: "Gespielte Stunden" },
                min: 0,
                max: 50,
                step: 1,
                defaultValue: 5
              }
            ]
          },
          {
            name: "page2",
            title: { default: "Gameplay & Polish", de: "Gameplay & Feinschliff" },
            elements: [
              {
                type: "rating",
                name: "overallRating",
                title: { default: "Overall Build Rating", de: "Gesamtbewertung" },
                rateType: "stars",
                rateMax: 5
              },
              {
                type: "matrix",
                name: "categoryRatings",
                title: { default: "Rate each game system:", de: "Bewerte jedes Spielsystem:" },
                columns: [
                  { value: 1, text: "Poor" },
                  { value: 2, text: "Fair" },
                  { value: 3, text: "Good" },
                  { value: 4, text: "Great" }
                ],
                rows: [
                  { value: "combat", text: "Combat Feel" },
                  { value: "audio", text: "Sound & Music" },
                  { value: "ui", text: "HUD & Menus" }
                ]
              },
              {
                type: "comment",
                name: "lowRatingReason",
                title: { default: "What lowered your rating?", de: "Was hat deine Bewertung gesenkt?" },
                visibleIf: "{overallRating} <= 3",
                isRequired: true
              }
            ]
          }
        ],
        calculatedValues: [
          {
            name: "isVeteranTester",
            expression: "{hoursPlayed} >= 10",
            includeIntoResult: true
          }
        ]
      }
    },
    showcase: {
      name: "All-In-One Schema Showcase",
      description: "Demonstrates dynamic panels, matrix dropdowns, input masks, ranking, and triggers.",
      xrCompatible: false,
      json: {
        title: "Comprehensive SurveyJS Schema",
        pages: [
          {
            name: "page1",
            title: "Standard & Masked Inputs",
            elements: [
              {
                type: "text",
                name: "email",
                title: "Contact Email",
                inputType: "email",
                validators: [{ type: "email", text: "Please enter a valid email address." }]
              },
              {
                type: "text",
                name: "budgetAmount",
                title: "Estimated Budget",
                maskType: "currency",
                maskSettings: { currencySymbol: "$", precision: 2, min: 0 }
              },
              {
                type: "ranking",
                name: "priorityOrder",
                title: "Rank your priorities",
                choices: ["Performance", "Visuals", "Story", "Multiplayer"]
              }
            ]
          },
          {
            name: "page2",
            title: "Dynamic Panels & Matrix",
            elements: [
              {
                type: "paneldynamic",
                name: "teamMembers",
                title: "Team Members",
                panelCount: 1,
                templateElements: [
                  { type: "text", name: "memberName", title: "Name", isRequired: true },
                  { type: "dropdown", name: "memberRole", title: "Role", choices: ["Designer", "Programmer", "Artist", "Audio"] }
                ]
              },
              {
                type: "matrixdynamic",
                name: "bugLog",
                title: "Reported Issues",
                columns: [
                  { name: "summary", title: "Summary", cellType: "text", isRequired: true },
                  { name: "severity", title: "Severity", cellType: "dropdown", choices: ["Low", "Medium", "High", "Blocker"] }
                ]
              }
            ]
          }
        ]
      }
    }
  };

  function safeStorageGet(key) {
    try {
      return global.localStorage ? global.localStorage.getItem(key) : null;
    } catch (e) {
      return null;
    }
  }

  function safeStorageSet(key, val) {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(key, val);
        return true;
      }
    } catch (e) {
      // Ignored on strict file:// privacy modes
    }
    return false;
  }

  function safeStorageRemove(key) {
    try {
      if (global.localStorage) global.localStorage.removeItem(key);
    } catch (e) {
      // Ignored
    }
  }

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  const listeners = {};
  let survey = null;
  let themeJson = deepClone(DEFAULT_THEME);
  let activeTab = "designer";
  let editorMode = "xrtoolkit";
  let currentPageName = "page1";
  let selectedTarget = { kind: "survey" };
  let showAdvancedProps = false;
  let undoStack = [];
  let redoStack = [];
  let debounceTimer = null;
  let pendingDebounceLabel = null;
  let lastSavedAt = null;
  let storageSupported = true;

  function on(event, handler) {
    if (!listeners[event]) listeners[event] = [];
    listeners[event].push(handler);
    return function () {
      listeners[event] = listeners[event].filter(function (h) { return h !== handler; });
    };
  }

  function emit(event, payload) {
    (listeners[event] || []).slice().forEach(function (fn) {
      try {
        fn(payload);
      } catch (e) {
        if (global.console && console.error) console.error("Event handler error [" + event + "]:", e);
      }
    });
  }

  function getSurveyJSON() {
    if (!survey) return createBlankSurveyJSON();
    return Schema.normalizeSurveyJSON(survey.toJSON());
  }

  function getThemeJSON() {
    return deepClone(themeJson);
  }

  function persistToStorage() {
    const ok1 = safeStorageSet(STORAGE_KEY_SURVEY, JSON.stringify(getSurveyJSON()));
    const ok2 = safeStorageSet(STORAGE_KEY_THEME, JSON.stringify(themeJson));
    storageSupported = ok1 && ok2;
    if (storageSupported) {
      lastSavedAt = new Date();
    }
    emit("storage:saved", { saved: storageSupported, timestamp: lastSavedAt });
  }

  function makeSnapshot(label) {
    return {
      label: label || "Change",
      surveyJson: getSurveyJSON(),
      themeJson: deepClone(themeJson),
      selectedTarget: deepClone(selectedTarget),
      currentPageName: currentPageName
    };
  }

  function commitChange(label, opts) {
    opts = opts || {};
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
      pendingDebounceLabel = null;
    }
    const snap = makeSnapshot(label);
    const last = undoStack[undoStack.length - 1];
    const snapStr = JSON.stringify(snap.surveyJson) + "|" + JSON.stringify(snap.themeJson);
    const lastStr = last ? JSON.stringify(last.surveyJson) + "|" + JSON.stringify(last.themeJson) : "";
    if (snapStr !== lastStr) {
      undoStack.push(snap);
      if (undoStack.length > MAX_HISTORY) undoStack.shift();
      redoStack = [];
    }
    persistToStorage();
    emit("survey:changed", { reason: label, source: opts.source || "ui" });
    emit("history:changed");
  }

  function scheduleDebouncedCommit(label) {
    pendingDebounceLabel = label || "Edit";
    persistToStorage();
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(function () {
      const lbl = pendingDebounceLabel || "Edit";
      debounceTimer = null;
      pendingDebounceLabel = null;
      commitChange(lbl, { source: "debounced" });
    }, 380);
    emit("survey:changed", { reason: label, source: "typing" });
  }

  function flushDebouncedCommit() {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
      const lbl = pendingDebounceLabel || "Edit";
      pendingDebounceLabel = null;
      commitChange(lbl, { source: "flush" });
    }
  }

  function buildSurveyModel(json) {
    const safeJson = json && typeof json === "object" ? deepClone(json) : createBlankSurveyJSON();
    Schema.normalizeSurveyJSON(safeJson);
    const model = new Survey.Model();
    model.setDesignMode(true);
    model.fromJSON(safeJson);
    if (!model.pages || model.pages.length === 0) {
      model.addNewPage("page1");
    }
    return model;
  }

  function applySnapshot(snap) {
    survey = buildSurveyModel(snap.surveyJson);
    themeJson = deepClone(snap.themeJson || DEFAULT_THEME);
    currentPageName = snap.currentPageName || (survey.pages[0] && survey.pages[0].name) || "page1";
    if (!survey.getPageByName(currentPageName) && survey.pages[0]) {
      currentPageName = survey.pages[0].name;
    }
    selectedTarget = deepClone(snap.selectedTarget || { kind: "survey" });
    ensureValidSelection();
    persistToStorage();
    emit("survey:reloaded");
    emit("selection:changed", { target: resolveSelectedObject() });
    emit("theme:changed", { theme: getThemeJSON() });
    emit("history:changed");
  }

  function undo() {
    flushDebouncedCommit();
    if (undoStack.length <= 1) return false;
    const current = undoStack.pop();
    redoStack.push(current);
    const prev = undoStack[undoStack.length - 1];
    applySnapshot(prev);
    return true;
  }

  function redo() {
    flushDebouncedCommit();
    if (redoStack.length === 0) return false;
    const next = redoStack.pop();
    undoStack.push(next);
    applySnapshot(next);
    return true;
  }

  function resolveSelectedObject() {
    if (!survey) return null;
    if (!selectedTarget || selectedTarget.kind === "survey") return survey;
    if (selectedTarget.kind === "page") {
      return survey.getPageByName(selectedTarget.name) || survey.pages[0] || survey;
    }
    if (selectedTarget.kind === "element") {
      return Schema.findElementByName(survey, selectedTarget.name) || survey;
    }
    if (selectedTarget.kind === "matrixcolumn") {
      const owner = Schema.findElementByName(survey, selectedTarget.ownerName);
      if (owner && Array.isArray(owner.columns)) {
        const col = owner.columns.find(function (c) { return c.name === selectedTarget.colName; });
        if (col) return col;
      }
      return owner || survey;
    }
    if (selectedTarget.kind === "multipletextitem") {
      const owner = Schema.findElementByName(survey, selectedTarget.ownerName);
      if (owner && Array.isArray(owner.items)) {
        const item = owner.items.find(function (it) { return it.name === selectedTarget.itemName; });
        if (item) return item;
      }
      return owner || survey;
    }
    return survey;
  }

  function ensureValidSelection() {
    const resolved = resolveSelectedObject();
    if (!resolved || resolved === survey) {
      if (selectedTarget && selectedTarget.kind !== "survey") {
        selectedTarget = { kind: "survey" };
      }
      return;
    }
    if (selectedTarget.kind === "element" || selectedTarget.kind === "matrixcolumn" || selectedTarget.kind === "multipletextitem") {
      const ownerName = selectedTarget.kind === "element" ? selectedTarget.name : selectedTarget.ownerName;
      const el = Schema.findElementByName(survey, ownerName);
      const pg = Schema.getPageForElement(survey, el);
      if (pg) currentPageName = pg.name;
    } else if (selectedTarget.kind === "page") {
      currentPageName = resolved.name;
    }
  }

  function selectTarget(descriptor, opts) {
    opts = opts || {};
    if (!opts.fromDesignerFocus) {
      flushDebouncedCommit();
    }
    selectedTarget = deepClone(descriptor || { kind: "survey" });
    ensureValidSelection();
    emit("selection:changed", {
      target: resolveSelectedObject(),
      descriptor: selectedTarget,
      fromDesignerFocus: Boolean(opts.fromDesignerFocus)
    });
  }

  function setCurrentPageName(pageName) {
    if (!survey) return;
    const pg = survey.getPageByName(pageName);
    if (pg) {
      currentPageName = pg.name;
      emit("page:changed", { page: pg });
    }
  }

  function getCurrentPage() {
    if (!survey) return null;
    return survey.getPageByName(currentPageName) || survey.pages[0] || null;
  }

  function setActiveTab(tab) {
    if (!Schema.isTabSupportedInMode(tab, editorMode)) {
      tab = "designer";
    }
    if (activeTab === tab) return;
    flushDebouncedCommit();
    activeTab = tab;
    emit("tab:changed", { tab: tab });
  }

  function setEditorMode(mode) {
    const next = mode === "all" ? "all" : "xrtoolkit";
    if (editorMode === next) return;
    flushDebouncedCommit();
    editorMode = next;
    safeStorageSet(STORAGE_KEY_MODE, editorMode);
    if (!Schema.isTabSupportedInMode(activeTab, editorMode)) {
      activeTab = "designer";
      emit("tab:changed", { tab: activeTab });
    }
    emit("mode:changed", { mode: editorMode });
  }

  function loadSurveyJSON(json, label, opts) {
    opts = opts || {};
    survey = buildSurveyModel(json);
    currentPageName = (survey.pages[0] && survey.pages[0].name) || "page1";
    selectedTarget = { kind: "survey" };
    if (opts.resetHistory) {
      undoStack = [makeSnapshot(label || "Load")];
      redoStack = [];
      persistToStorage();
      emit("history:changed");
    } else {
      commitChange(label || "Load Survey JSON", { source: opts.source || "json" });
    }
    emit("survey:reloaded");
    emit("selection:changed", { target: survey });
  }

  function setThemeJSON(newTheme, label) {
    themeJson = deepClone(newTheme || DEFAULT_THEME);
    commitChange(label || "Update Theme", { source: "theme" });
    emit("theme:changed", { theme: getThemeJSON() });
  }

  function downloadTextFile(filename, text, mimeType) {
    const blob = new Blob([text], { type: mimeType || "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function pickLocalFile(accept, callback) {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept || ".json,application/json";
    input.style.display = "none";
    input.addEventListener("change", function () {
      const file = input.files && input.files[0];
      document.body.removeChild(input);
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function (ev) {
        callback(null, ev.target.result, file.name);
      };
      reader.onerror = function () {
        callback(new Error("Failed to read file."));
      };
      reader.readAsText(file, "utf-8");
    });
    document.body.appendChild(input);
    input.click();
  }

  function init() {
    let initialJson = null;
    const savedSurveyRaw = safeStorageGet(STORAGE_KEY_SURVEY);
    if (savedSurveyRaw) {
      try {
        initialJson = JSON.parse(savedSurveyRaw);
      } catch (e) {
        initialJson = null;
      }
    }
    const savedThemeRaw = safeStorageGet(STORAGE_KEY_THEME);
    if (savedThemeRaw) {
      try {
        themeJson = Object.assign(deepClone(DEFAULT_THEME), JSON.parse(savedThemeRaw));
      } catch (e) {
        themeJson = deepClone(DEFAULT_THEME);
      }
    }
    const savedMode = safeStorageGet(STORAGE_KEY_MODE);
    editorMode = savedMode === "all" ? "all" : "xrtoolkit";
    if (!Schema.isTabSupportedInMode(activeTab, editorMode)) {
      activeTab = "designer";
    }
    loadSurveyJSON(initialJson || createBlankSurveyJSON(), "Initial Load", { resetHistory: true });
  }

  SurveyEditor.State = {
    TEMPLATES: TEMPLATES,
    DEFAULT_THEME: DEFAULT_THEME,
    init: init,
    on: on,
    emit: emit,
    getSurvey: function () { return survey; },
    getSurveyJSON: getSurveyJSON,
    loadSurveyJSON: loadSurveyJSON,
    getThemeJSON: getThemeJSON,
    setThemeJSON: setThemeJSON,
    getActiveTab: function () { return activeTab; },
    setActiveTab: setActiveTab,
    getEditorMode: function () { return editorMode; },
    setEditorMode: setEditorMode,
    getCurrentPage: getCurrentPage,
    getCurrentPageName: function () { return currentPageName; },
    setCurrentPageName: setCurrentPageName,
    getSelectedDescriptor: function () { return deepClone(selectedTarget); },
    getSelectedObject: resolveSelectedObject,
    selectTarget: selectTarget,
    getShowAdvancedProps: function () { return showAdvancedProps; },
    setShowAdvancedProps: function (v) { showAdvancedProps = !!v; emit("selection:changed", { target: resolveSelectedObject() }); },
    commitChange: commitChange,
    scheduleDebouncedCommit: scheduleDebouncedCommit,
    flushDebouncedCommit: flushDebouncedCommit,
    undo: undo,
    redo: redo,
    canUndo: function () { return undoStack.length > 1; },
    canRedo: function () { return redoStack.length > 0; },
    getHistoryInfo: function () { return { undoCount: undoStack.length - 1, redoCount: redoStack.length, storageSupported: storageSupported, lastSavedAt: lastSavedAt }; },
    clearSavedStorage: function () {
      safeStorageRemove(STORAGE_KEY_SURVEY);
      safeStorageRemove(STORAGE_KEY_THEME);
      loadSurveyJSON(createBlankSurveyJSON(), "Reset Workspace", { resetHistory: true });
    },
    downloadTextFile: downloadTextFile,
    pickLocalFile: pickLocalFile
  };
})(window);
