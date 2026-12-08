/*
 * Copyright 2026 Robert Bienert
 * SPDX-License-Identifier: Apache-2.0
 */
(function (global) {
  "use strict";

  const SurveyEditor = (global.SurveyEditor = global.SurveyEditor || {});
  const Survey = global.Survey;

  function escapeHtml(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function makePlaceholderImageDataUri(label, bgColor) {
    const svgStr =
      '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="150" viewBox="0 0 240 150">' +
      '<rect width="240" height="150" rx="10" fill="' + bgColor + '"/>' +
      '<rect x="16" y="16" width="208" height="118" rx="6" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="2" stroke-dasharray="6 4"/>' +
      '<text x="120" y="82" text-anchor="middle" font-family="sans-serif" font-size="18" font-weight="600" fill="#ffffff">' +
      escapeHtml(label) +
      "</text></svg>";
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgStr);
  }

  const TOOLBOX_CATALOG = [
    {
      category: "Choice Questions",
      items: [
        { type: "radiogroup", label: "Radio Button Group", shortLabel: "Radio Group", convertibleGroup: "choice" },
        { type: "checkbox", label: "Checkboxes", shortLabel: "Checkboxes", convertibleGroup: "choice" },
        { type: "dropdown", label: "Dropdown", shortLabel: "Dropdown", convertibleGroup: "choice" },
        { type: "tagbox", label: "Multi-Select Dropdown (Tag Box)", shortLabel: "Tag Box", convertibleGroup: "choice" },
        { type: "buttongroup", label: "Button Group", shortLabel: "Button Group", convertibleGroup: "choice" },
        { type: "ranking", label: "Ranking", shortLabel: "Ranking", convertibleGroup: "choice" },
        { type: "imagepicker", label: "Image Picker", shortLabel: "Image Picker", convertibleGroup: "choice" }
      ]
    },
    {
      category: "Text & Inputs",
      items: [
        { type: "text", label: "Single-Line Input", shortLabel: "Single Input", convertibleGroup: "text" },
        { type: "comment", label: "Long Text", shortLabel: "Long Text", convertibleGroup: "text" },
        { type: "multipletext", label: "Multiple Textboxes", shortLabel: "Multiple Text" }
      ]
    },
    {
      category: "Boolean & Scale",
      items: [
        { type: "boolean", label: "Yes/No (Boolean)", shortLabel: "Boolean" },
        { type: "rating", label: "Rating Scale", shortLabel: "Rating Scale", convertibleGroup: "scale" },
        { type: "slider", label: "Slider", shortLabel: "Slider", convertibleGroup: "scale" }
      ]
    },
    {
      category: "Matrix / Tables",
      items: [
        { type: "matrix", label: "Single-Select Matrix", shortLabel: "Single-Select Matrix", convertibleGroup: "matrix" },
        // Standard SurveyJS: a single-select matrix with cellType "checkbox" (multiple columns per row).
        { id: "matrix-multiselect", type: "matrix", preset: { cellType: "checkbox" }, label: "Multi-Select Matrix", shortLabel: "Multi-Select Matrix", convertibleGroup: "matrix" },
        // Not offered in the toolbox; kept so existing JSON with matrixdropdown still loads and displays.
        { type: "matrixdropdown", label: "Matrix Dropdown", shortLabel: "Matrix Dropdown", convertibleGroup: "matrix", hidden: true },
        { type: "matrixdynamic", label: "Dynamic Matrix", shortLabel: "Dynamic Matrix", convertibleGroup: "matrix" }
      ]
    },
    {
      category: "Containers",
      items: [
        { type: "panel", label: "Panel", shortLabel: "Panel" },
        { type: "paneldynamic", label: "Dynamic Panel", shortLabel: "Dynamic Panel" }
      ]
    },
    {
      category: "Media, Logic & Specialized",
      items: [
        { type: "html", label: "HTML", shortLabel: "HTML" },
        { type: "image", label: "Image", shortLabel: "Image" },
        { type: "expression", label: "Expression (read-only)", shortLabel: "Expression" },
        { type: "file", label: "File Upload", shortLabel: "File Upload" },
        { type: "signaturepad", label: "Signature Pad", shortLabel: "Signature" },
        { type: "filter", label: "Filter", shortLabel: "Filter" }
      ]
    }
  ];

  // Keyed by toolbox id: the SurveyJS type, or an id for a preset variant of a type
  // (e.g. "matrix-multiselect" = type "matrix" + cellType "checkbox").
  const TYPE_META = {};
  TOOLBOX_CATALOG.forEach(function (group) {
    group.items.forEach(function (item) {
      if (!item.id) item.id = item.type;
      TYPE_META[item.id] = Object.assign({ category: group.category }, item);
    });
  });

  function resolveKind(kind) {
    const meta = TYPE_META[kind];
    if (meta) return { type: meta.type, preset: meta.preset || null };
    return { type: kind, preset: null };
  }

  // Toolbox id that describes an existing element (inverse of resolveKind).
  function getElementKind(el) {
    if (!el || typeof el.getType !== "function") return "";
    const type = el.getType();
    if (type === "matrix" && el.cellType === "checkbox") return "matrix-multiselect";
    return type;
  }

  // Discover any extra registered ElementFactory types dynamically so nothing built-in is missed.
  (function syncElementFactoryTypes() {
    const efTypes = Survey.ElementFactory.Instance.getAllTypes(true) || [];
    const extraGroup = TOOLBOX_CATALOG[TOOLBOX_CATALOG.length - 1];
    efTypes.forEach(function (t) {
      if (!TYPE_META[t]) {
        const label = t.charAt(0).toUpperCase() + t.slice(1);
        const item = { id: t, type: t, label: label, shortLabel: label, category: extraGroup.category };
        extraGroup.items.push(item);
        TYPE_META[t] = item;
      }
    });
  })();

  const CONVERTIBLE_TYPES = [
    "radiogroup",
    "checkbox",
    "dropdown",
    "tagbox",
    "buttongroup",
    "ranking",
    "imagepicker",
    "text",
    "comment",
    "boolean",
    "rating",
    "slider",
    "matrix",
    "matrix-multiselect",
    "matrixdynamic",
    "multipletext",
    "expression",
    "html",
    "image",
    "file",
    "signaturepad",
    "filter"
  ];

  // Properties the XRQT Unity runtime evaluates (IMPLEMENTATION_PLAN_XRQT_PROPERTIES.md, "Property-Whitelist").
  const XR_BASE_QUESTION_PROPS = [
    "name", "title", "description", "isRequired", "requiredIf", "requiredErrorText", "visible", "visibleIf",
    "showNumber", "validators", "resetValueIf", "setValueIf", "setValueExpression", "defaultValueExpression",
    "defaultValue", "defaultDisplayValue", "clearIfInvisible", "useDisplayValuesInDynamicTexts", "correctAnswer"
  ];
  const XR_CHOICE_PROPS = [
    "choices", "choicesFromQuestion", "choicesFromQuestionMode", "choicesOrder", "choicesVisibleIf",
    "choicesEnableIf", "hideIfChoicesEmpty", "showOtherItem", "otherText", "showNoneItem", "noneText"
  ];
  const XR_CHECKBOX_PROPS = ["showSelectAllItem", "selectAllText", "minSelectedChoices", "maxSelectedChoices"];

  // Central XRQT / XRToolkit support configuration (Phase 3.1 — fully supported VR-UI templates)
  const XRTOOLKIT_CONFIG = {
    supportedProperties: {
      survey: [
        "title", "description", "locale", "completedHtml", "showTitle", "showPageTitles", "showPageNumbers",
        "showQuestionNumbers", "requiredMark", "questionOrder", "autoAdvanceEnabled", "clearInvisibleValues",
        "triggers", "calculatedValues", "showTimer", "timerInfoMode", "timeLimit", "timeLimitPerPage"
      ],
      page: ["name", "title", "description", "visible", "visibleIf", "requiredIf", "requiredErrorText", "questionOrder", "timeLimit"],
      panel: ["name", "title", "description", "visible", "visibleIf", "isRequired", "requiredIf", "requiredErrorText", "questionOrder"],
      radiogroup: XR_BASE_QUESTION_PROPS.concat(XR_CHOICE_PROPS),
      checkbox: XR_BASE_QUESTION_PROPS.concat(XR_CHOICE_PROPS, XR_CHECKBOX_PROPS),
      tagbox: XR_BASE_QUESTION_PROPS.concat(XR_CHOICE_PROPS, XR_CHECKBOX_PROPS),
      dropdown: XR_BASE_QUESTION_PROPS.concat(XR_CHOICE_PROPS, ["placeholder", "choicesMin", "choicesMax", "choicesStep"]),
      boolean: XR_BASE_QUESTION_PROPS.concat(["labelTrue", "labelFalse", "valueTrue", "valueFalse"]),
      rating: XR_BASE_QUESTION_PROPS.concat([
        "autoGenerate", "rateCount", "rateMin", "rateMax", "rateStep", "rateValues", "minRateDescription", "maxRateDescription"
      ]),
      matrix: XR_BASE_QUESTION_PROPS.concat([
        "cellType", "eachRowRequired", "eachRowUnique", "columns", "rows", "columnsVisibleIf", "rowsVisibleIf",
        "hideIfRowsEmpty", "rowOrder"
      ]),
      imagepicker: XR_BASE_QUESTION_PROPS.concat([
        "choices", "multiSelect", "choicesFromQuestion", "choicesFromQuestionMode", "choicesOrder", "choicesVisibleIf",
        "choicesEnableIf", "hideIfChoicesEmpty"
      ]),
      text: XR_BASE_QUESTION_PROPS.concat(["placeholder", "maxLength"]),
      comment: XR_BASE_QUESTION_PROPS.concat(["placeholder", "maxLength"])
    },
    // Supported properties SurveyJS hides in its own property grid but XRQT evaluates (shown in XRToolkit mode).
    alwaysVisibleProperties: {
      page: ["requiredErrorText", "timeLimit"]
    },
    supportedElementTypes: [
      "radiogroup",
      "boolean",
      "checkbox",
      "rating",
      "matrix",
      "dropdown",
      "imagepicker",
      "panel"
    ],
    supportedConvertibleTypes: [
      "radiogroup",
      "boolean",
      "checkbox",
      "rating",
      "matrix",
      "matrix-multiselect",
      "dropdown",
      "imagepicker"
    ],
    mappedElementTypes: {
      tagbox: "checkbox"
    },
    elementNotes: {
      boolean: "XRQT: represented as a radio button group with prefilled answers"
    },
    pageNote: "XRQT: In Unity, pages are interpreted as logical groups (the page title can optionally be displayed). Elements placed directly on a page are shown one at a time — wrap elements in a Panel to display them together on one screen.",
    panelNote: "XRQT: In Unity, a panel is interpreted as a single screen displaying all contained elements together. Only 1 panel level deep is supported.",
    nestedPanelWarning: "XRQT: Only 1 panel level deep is supported — nested panels are interpreted by flattening them into the outer panel in Unity.",
    phase4ElementTypes: ["text", "comment"],
    defaultQuestionType: "rating",
    supportedTabs: ["designer", "preview", "logic", "json", "translation"]
  };

  function isElementPhase4InXr(type) {
    return XRTOOLKIT_CONFIG.phase4ElementTypes.indexOf(type) !== -1;
  }

  function getXrMappedType(type) {
    return (XRTOOLKIT_CONFIG.mappedElementTypes && XRTOOLKIT_CONFIG.mappedElementTypes[type]) || null;
  }

  function getXrElementNote(type) {
    return (XRTOOLKIT_CONFIG.elementNotes && XRTOOLKIT_CONFIG.elementNotes[type]) || null;
  }

  function getXrPageNote() {
    return XRTOOLKIT_CONFIG.pageNote || null;
  }

  function getXrPanelNote() {
    return XRTOOLKIT_CONFIG.panelNote || null;
  }

  function getXrNestedPanelWarning() {
    return XRTOOLKIT_CONFIG.nestedPanelWarning || null;
  }

  function isPanelNested(survey, element) {
    if (!survey || !element || !element.isPanel) return false;
    let cur = element;
    while (cur) {
      const parentInfo = getParentContainer(survey, cur);
      if (!parentInfo) return false;
      if (parentInfo.ownerType === "panel") return true;
      cur = parentInfo.owner;
    }
    return false;
  }

  // Short property explanations for the property grid (i) tooltips. Lookup: "<type>.<name>" first, then "<name>".
  const PROPERTY_HELP = {
    // --- survey
    "survey.title": "Survey title, shown on the start screen.",
    "survey.description": "Text below the survey title on the start screen. Supports {variable} piping.",
    locale: "Default language of the survey texts.",
    completedHtml: "Message on the end screen. Supports {variable} piping, e.g. {correctAnswers}.",
    showTitle: "Show the survey title and description.",
    showPageTitles: "Show page titles above the questions.",
    showPageNumbers: "Prefix page titles with their number (1., 2., ...).",
    showQuestionNumbers: "Question numbering: off, on (continuous), onPage (restart per page) or recursive (1.1 inside panels).",
    requiredMark: "Symbol appended to required question titles (default *).",
    "survey.questionOrder": "Question order on every page: initial or random. Pages and panels can override it.",
    autoAdvanceEnabled: "Go to the next screen automatically once all questions on it are answered.",
    clearInvisibleValues: "When answers of hidden questions are removed: onComplete (default), onHidden, onHiddenContainer or none (keep).",
    triggers: "Actions that run when a condition becomes true: set/copy value, run expression, skip, complete, show/hide.",
    calculatedValues: "Named formulas usable as {name} in expressions and texts; optionally saved with the results.",
    showTimer: "Show the timer (in XRQT: a line below the progress counter in the navigation bar).",
    timerInfoMode: "Timer content: page time, survey time, or both (combined).",
    "survey.timeLimit": "Maximum time for the whole survey in seconds (0 = none). Completes the survey when it runs out.",
    timeLimitPerPage: "Default maximum time per page in seconds (0 = none). Moves on when it runs out.",

    // --- page / panel
    "page.name": "Unique page ID used in expressions, triggers and exports.",
    "page.title": "Page title, shown above the questions (see showPageTitles).",
    "page.description": "Text below the page title. Supports {variable} piping.",
    "page.visible": "Show this page. Hidden pages are skipped.",
    "page.visibleIf": "Show the page only while this condition is true.",
    "page.requiredIf": "While true, at least one visible question on the page must be answered.",
    "page.requiredErrorText": "Message shown when the page requirement (requiredIf) is not met.",
    "page.questionOrder": "Question order on this page: default (survey setting), initial or random.",
    "page.timeLimit": "Maximum time on this page in seconds (0 = use timeLimitPerPage). Time from all visits counts.",
    "panel.name": "Unique panel ID.",
    "panel.title": "Panel title. In XRQT a panel is one screen showing all its questions together.",
    "panel.description": "Text below the panel title. Supports {variable} piping.",
    "panel.visible": "Show this panel and its questions.",
    "panel.visibleIf": "Show the panel only while this condition is true.",
    "panel.isRequired": "At least one visible question in the panel must be answered.",
    "panel.requiredIf": "While true, at least one visible question in the panel must be answered.",
    "panel.requiredErrorText": "Message shown when the panel requirement is not met.",
    "panel.questionOrder": "Question order inside this panel: default, initial or random.",

    // --- all questions
    name: "Unique question ID: the variable name in expressions ({name}) and the column name in exports.",
    title: "Question text. Supports {variable} piping.",
    description: "Additional text below the question title.",
    isRequired: "The question must be answered before moving on.",
    requiredIf: "Make the question required while this condition is true.",
    requiredErrorText: "Custom message shown when a required answer is missing (Next is clicked while greyed out).",
    visible: "Show the question. Hidden questions are skipped.",
    visibleIf: "Show the question only while this condition is true.",
    showNumber: "Include this question in the question numbering.",
    validators: "Extra answer checks (expression, numeric, answer count, text, regex, email) with custom messages.",
    resetValueIf: "When this condition becomes true, the answer is reset to its default (or cleared without a default).",
    setValueIf: "When this condition becomes true, the answer is set to setValueExpression.",
    setValueExpression: "Value (expression) written into the answer when setValueIf becomes true.",
    defaultValueExpression: "Computed default answer; re-evaluated until the participant changes the answer. Wins over defaultValue.",
    defaultValue: "Preselected answer at the start (and after resetValueIf).",
    defaultDisplayValue: "Text used for {name} piping while the question has no answer.",
    clearIfInvisible: "Overrides the survey's clearInvisibleValues for this question.",
    useDisplayValuesInDynamicTexts: "Piping {name} shows the choice text instead of the stored value.",
    correctAnswer: "Correct answer for quiz scoring ({correctAnswers}, exported as correct_answers).",
    enableIf: "Enable the element only while true. Not evaluated in XRQT (VR shows only active questions).",
    readOnly: "Show the question but do not allow changes.",

    // --- choices
    choices: "Answer options (value + display text). Items can have their own visibleIf / enableIf.",
    choicesFromQuestion: "Take the answer options from another choice question.",
    choicesFromQuestionMode: "Which options to take over: all, selected or unselected ones.",
    choicesOrder: "Option order: none (as defined), asc, desc or random (stable per session).",
    choicesVisibleIf: "Show only options for which this condition is true; use {item} for the option value.",
    choicesEnableIf: "Options are selectable only while true; use {item} for the option value.",
    hideIfChoicesEmpty: "Hide the question when no option is left.",
    showOtherItem: "Add an \"Other\" option with a free-text field.",
    otherText: "Label of the \"Other\" option.",
    showNoneItem: "Add a \"None\" option (in checkboxes it deselects all other options).",
    noneText: "Label of the \"None\" option.",
    showSelectAllItem: "Add a \"Select All\" option.",
    selectAllText: "Label of the \"Select All\" option.",
    minSelectedChoices: "Minimum number of selected options (checked when Next is clicked).",
    maxSelectedChoices: "Maximum number of selectable options (0 = no limit).",
    placeholder: "Hint text shown while nothing is selected or entered.",
    choicesMin: "Generate numeric options starting at this value (with choicesMax / choicesStep).",
    choicesMax: "Last generated numeric option.",
    choicesStep: "Step between generated numeric options.",
    multiSelect: "Allow selecting more than one image.",

    // --- boolean
    labelTrue: "Text of the \"yes\" answer.",
    labelFalse: "Text of the \"no\" answer.",
    valueTrue: "Value stored for the \"yes\" answer (default true).",
    valueFalse: "Value stored for the \"no\" answer (default false).",

    // --- rating
    autoGenerate: "Generate the scale from rateMin / rateMax / rateStep (off: use rateValues).",
    rateCount: "Number of scale points when generated.",
    rateMin: "Lowest scale value.",
    rateMax: "Highest scale value.",
    rateStep: "Step between scale values.",
    rateValues: "Explicit scale points (value + text); items can have their own visibleIf.",
    minRateDescription: "Label for the lowest scale point.",
    maxRateDescription: "Label for the highest scale point.",

    // --- matrix
    cellType: "Answer type per row: radio (one column) or checkbox (several columns).",
    eachRowRequired: "Every visible row must be answered.",
    eachRowUnique: "No two rows may have the same answer.",
    columns: "Answer columns shared by all rows. Columns can have their own visibleIf.",
    rows: "Statements to rate. Rows can have their own visibleIf.",
    "comment.rows": "Height of the text box in lines.",
    columnsVisibleIf: "Show only columns for which this condition is true; use {item} for the column value.",
    rowsVisibleIf: "Show only rows for which this condition is true; use {item} for the row value.",
    hideIfRowsEmpty: "Hide the matrix when no row is left.",
    rowOrder: "Row order: initial or random (stable per session).",

    // --- text / comment
    maxLength: "Maximum number of characters (0 = no limit, -1 = survey default)."
  };

  function getPropertyHelp(obj, propName) {
    const type = obj && obj.getType ? obj.getType() : "survey";
    return PROPERTY_HELP[type + "." + propName] || PROPERTY_HELP[propName] || "";
  }

  function getXrSupportedPropertySet(obj) {
    if (!obj) return null;
    const type = obj.getType ? obj.getType() : "survey";
    const list = XRTOOLKIT_CONFIG.supportedProperties[type];
    return list ? new Set(list) : null;
  }

  function isXrAlwaysVisibleProperty(obj, propName) {
    const type = obj && obj.getType ? obj.getType() : "survey";
    const list = XRTOOLKIT_CONFIG.alwaysVisibleProperties[type];
    return Boolean(list) && list.indexOf(propName) !== -1;
  }

  function describeJsonValue(v) {
    let text;
    try {
      text = typeof v === "string" ? v : JSON.stringify(v);
    } catch (e) {
      text = String(v);
    }
    text = text === undefined ? "" : String(text);
    return text.length > 60 ? text.slice(0, 57) + "..." : text;
  }

  // Structural JSON keys (containers, type marker) are never reported as ignored properties.
  const XR_STRUCTURAL_KEYS = new Set(["type", "pages", "elements", "templateElements", "questions"]);

  // Properties present in the element's own JSON (i.e. set away from their SurveyJS default) that the XRQT Unity
  // runtime does not evaluate. Uses toJSON() because isDefaultValueByObj() also flags untouched computed defaults.
  function getXrIgnoredProperties(obj) {
    const supported = getXrSupportedPropertySet(obj);
    if (!supported || typeof obj.toJSON !== "function") return [];
    let json;
    try {
      json = obj.toJSON() || {};
    } catch (e) {
      return [];
    }
    const type = obj.getType ? obj.getType() : "survey";
    const result = [];
    Object.keys(json).forEach(function (key) {
      if (supported.has(key) || XR_STRUCTURAL_KEYS.has(key)) return;
      const prop = Survey.Serializer.findProperty(type, key);
      if (!prop) return;
      result.push({
        prop: prop,
        name: key,
        label: formatPropertyLabel(key),
        valueText: describeJsonValue(json[key])
      });
    });
    result.sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
    return result;
  }

  function isElementSupportedInMode(type, editorMode) {
    if (editorMode !== "xrtoolkit") return true;
    return XRTOOLKIT_CONFIG.supportedElementTypes.indexOf(resolveKind(type).type) !== -1;
  }

  function isTabSupportedInMode(tab, editorMode) {
    if (editorMode !== "xrtoolkit") return true;
    return XRTOOLKIT_CONFIG.supportedTabs.indexOf(tab) !== -1;
  }

  function getConvertibleTypesForMode(currentType, editorMode) {
    const list = editorMode !== "xrtoolkit" ? CONVERTIBLE_TYPES.slice() : XRTOOLKIT_CONFIG.supportedConvertibleTypes.slice();
    if (currentType && list.indexOf(currentType) === -1) {
      list.unshift(currentType);
    }
    return list;
  }

  function findUnsupportedXrElements(survey) {
    const unsupported = [];
    if (!survey) return unsupported;
    (survey.pages || []).forEach(function (page) {
      walkElements(page.elements || [], function (el) {
        const type = el.getType ? el.getType() : "text";
        if (!isElementSupportedInMode(type, "xrtoolkit") && !getXrMappedType(type)) {
          unsupported.push({
            name: el.name,
            title: el.title || el.name,
            type: type,
            pageName: page.name
          });
        }
      });
    });
    return unsupported;
  }

  const LEGACY_ALIAS_PROPS = new Set([
    "hasOther",
    "hasNone",
    "hasComment",
    "hideNumber",
    "commentPlaceHolder",
    "otherPlaceHolder",
    "elements",
    "pages",
    "templateElements",
    "page"
  ]);

  const CATEGORY_ORDER = [
    "General",
    "Choices / Items",
    "Columns & Rows",
    "Scale & Range",
    "Input Mask",
    "Validation",
    "Logic & Conditions",
    "Layout & Appearance",
    "Data & Values",
    "Navigation & Quiz",
    "Timer & Progress",
    "Completion",
    "Media & Files",
    "Advanced"
  ];

  function categorizeProperty(obj, prop) {
    const name = prop.name;
    const type = prop.type;

    if (
      name === "name" ||
      name === "title" ||
      name === "description" ||
      name === "placeholder" ||
      name === "inputType" ||
      name === "isRequired" ||
      name === "readOnly" ||
      name === "visible" ||
      name === "state" ||
      name === "html" ||
      name === "expression" ||
      name === "cellType" ||
      name === "rows" && obj.getType && obj.getType() === "comment" ||
      name === "labelTrue" ||
      name === "labelFalse" ||
      name === "valueTrue" ||
      name === "valueFalse" ||
      name === "swapOrder" ||
      name === "renderAs"
    ) {
      return "General";
    }

    if (
      name === "maskType" ||
      name === "maskSettings"
    ) {
      return "Input Mask";
    }

    if (
      name === "validators" ||
      name === "requiredErrorText" ||
      name === "requiredIf" ||
      name === "checkErrorsMode" ||
      name === "validateVisitedEmptyFields" ||
      name === "maxTextLength" ||
      name === "maxCommentLength" ||
      name === "otherErrorText" ||
      name === "minLength" ||
      name === "maxLength" ||
      name === "minValueExpression" ||
      name === "maxValueExpression" ||
      name === "minErrorText" ||
      name === "maxErrorText" ||
      name === "eachRowRequired" ||
      name === "eachRowUnique" ||
      name === "isUnique"
    ) {
      return "Validation";
    }

    if (
      type === "condition" ||
      name === "triggers" ||
      name === "calculatedValues" ||
      name.endsWith("If") ||
      name === "setValueExpression" ||
      name === "defaultValueExpression" ||
      name === "hideIfChoicesEmpty" ||
      name === "hideIfRowsEmpty"
    ) {
      return "Logic & Conditions";
    }

    if (
      name.indexOf("choice") === 0 ||
      name === "showOtherItem" ||
      name === "showNoneItem" ||
      name === "showSelectAllItem" ||
      name === "showRefuseItem" ||
      name === "showDontKnowItem" ||
      name === "otherText" ||
      name === "noneText" ||
      name === "selectAllText" ||
      name === "refuseText" ||
      name === "dontKnowText" ||
      name === "otherPlaceholder" ||
      name === "separateSpecialChoices" ||
      name === "storeOthersAsComment" ||
      name === "showCommentArea" ||
      name === "commentText" ||
      name === "commentPlaceholder" ||
      name === "items" ||
      name === "selectToRankEnabled" ||
      name === "selectToRankAreasLayout" ||
      name === "minSelectedChoices" ||
      name === "maxSelectedChoices" ||
      name === "searchEnabled" ||
      name === "allowCustomChoices" ||
      name === "allowClear" ||
      name === "fields" ||
      name === "defaultItem" ||
      name === "source"
    ) {
      return "Choices / Items";
    }

    if (
      name === "columns" ||
      name === "rows" ||
      name === "cells" ||
      name === "rowCount" ||
      name === "minRowCount" ||
      name === "maxRowCount" ||
      name === "defaultRowValue" ||
      name === "addRowText" ||
      name === "removeRowText" ||
      name === "confirmDelete" ||
      name === "confirmDeleteText" ||
      name === "allowAddRows" ||
      name === "allowRemoveRows" ||
      name === "allowRowsDragAndDrop" ||
      name === "columnLayout" ||
      name === "transposeData" ||
      name === "showHeader" ||
      name === "alternateRows" ||
      name === "showFooter" ||
      name === "totalText" ||
      name.indexOf("total") === 0 ||
      name === "detailPanelMode" ||
      name === "detailPanelShowOnAdding" ||
      name.indexOf("panel") === 0 ||
      name === "templateTitle" ||
      name === "templateDescription" ||
      name === "templateTabTitle" ||
      name === "minPanelCount" ||
      name === "maxPanelCount" ||
      name === "panelCount" ||
      name === "allowAddPanel" ||
      name === "allowRemovePanel" ||
      name === "defaultPanelValue"
    ) {
      return "Columns & Rows";
    }

    if (
      name.indexOf("rate") === 0 ||
      name === "autoGenerate" ||
      name === "minRateDescription" ||
      name === "maxRateDescription" ||
      name === "displayRateDescriptionsAsExtremeItems" ||
      name === "scaleColorMode" ||
      name === "sliderType" ||
      name === "min" ||
      name === "max" ||
      name === "step" ||
      name === "minRangeLength" ||
      name === "maxRangeLength" ||
      name === "customLabels" ||
      name === "showLabels" ||
      name === "tooltipVisibility" ||
      name === "labelFormat" ||
      name === "tooltipFormat" ||
      name === "allowDragRange" ||
      name === "allowSwap" ||
      name === "labelCount"
    ) {
      return "Scale & Range";
    }

    if (
      name.indexOf("completed") === 0 ||
      name.indexOf("navigateToUrl") === 0 ||
      name === "showCompletePage" ||
      name === "loadingHtml"
    ) {
      return "Completion";
    }

    if (
      name.indexOf("timer") >= 0 ||
      name.indexOf("Timer") >= 0 ||
      name === "timeLimit" ||
      name === "timeLimitPerPage" ||
      name.indexOf("progressBar") === 0 ||
      name === "showProgressBar" ||
      name === "showTOC" ||
      name === "tocLocation"
    ) {
      return "Timer & Progress";
    }

    if (
      name.indexOf("navigation") >= 0 ||
      name === "showNavigationButtons" ||
      name === "showPrevButton" ||
      name === "firstPageIsStartPage" ||
      name === "questionsOnPageMode" ||
      name === "showPreviewBeforeComplete" ||
      name === "previewMode" ||
      name === "autoAdvanceEnabled" ||
      name === "autoAdvanceAllowComplete" ||
      name === "startSurveyText" ||
      name === "pagePrevText" ||
      name === "pageNextText" ||
      name === "completeText" ||
      name === "previewText" ||
      name === "editText" ||
      name === "navigationTitle" ||
      name === "navigationDescription" ||
      name === "correctAnswer"
    ) {
      return "Navigation & Quiz";
    }

    if (
      name.indexOf("image") >= 0 ||
      name.indexOf("Image") >= 0 ||
      name.indexOf("logo") === 0 ||
      name === "acceptedTypes" ||
      name === "acceptedCategories" ||
      name === "allowMultiple" ||
      name === "maxSize" ||
      name === "storeDataAsText" ||
      name === "waitForUpload" ||
      name === "showPreview" ||
      name === "signatureWidth" ||
      name === "signatureHeight" ||
      name === "penColor" ||
      name === "penMinWidth" ||
      name === "penMaxWidth" ||
      name === "dataFormat" ||
      name === "altText" ||
      name === "contentMode" ||
      name === "multiSelect" ||
      name === "showLabel"
    ) {
      return "Media & Files";
    }

    if (
      name === "valueName" ||
      name === "defaultValue" ||
      name === "defaultDisplayValue" ||
      name === "clearIfInvisible" ||
      name === "textUpdateMode" ||
      name === "locale" ||
      name === "regionalFormat" ||
      name === "precision" ||
      name === "currency" ||
      name === "format" ||
      name === "displayStyle" ||
      name === "useDisplayValuesInDynamicTexts" ||
      name === "dataList" ||
      name === "autocomplete" ||
      name === "bindings" ||
      name === "cookieName" ||
      name === "partialSendEnabled"
    ) {
      return "Data & Values";
    }

    if (
      name === "width" ||
      name === "minWidth" ||
      name === "maxWidth" ||
      name === "widthMode" ||
      name === "startWithNewLine" ||
      name === "indent" ||
      name === "innerIndent" ||
      name === "colCount" ||
      name === "colSpan" ||
      name === "titleLocation" ||
      name === "descriptionLocation" ||
      name === "errorLocation" ||
      name === "questionTitleLocation" ||
      name === "questionDescriptionLocation" ||
      name === "questionErrorLocation" ||
      name === "questionTitleWidth" ||
      name === "showTitle" ||
      name === "showPageTitles" ||
      name === "showNumber" ||
      name === "showPageNumbers" ||
      name === "showQuestionNumbers" ||
      name === "questionStartIndex" ||
      name === "questionOrder" ||
      name === "requiredMark" ||
      name === "gridLayoutEnabled" ||
      name === "gridLayoutColumns" ||
      name === "displayMode" ||
      name === "autoGrow" ||
      name === "autoGrowComment" ||
      name === "allowResize" ||
      name === "allowResizeComment" ||
      name === "commentAreaRows"
    ) {
      return "Layout & Appearance";
    }

    return "Advanced";
  }

  function formatPropertyLabel(name) {
    if (!name) return "";
    return name
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .replace(/^./, function (c) { return c.toUpperCase(); });
  }

  function collectAllNames(survey) {
    const used = new Set();
    if (!survey) return used;
    (survey.pages || []).forEach(function (page) {
      if (page.name) used.add(page.name);
      walkElements(page.elements || [], function (el) {
        if (el.name) used.add(el.name);
      });
    });
    (survey.calculatedValues || []).forEach(function (cv) {
      if (cv.name) used.add(cv.name);
    });
    return used;
  }

  function walkElements(elements, fn) {
    if (!Array.isArray(elements)) return;
    for (let i = 0; i < elements.length; i++) {
      const el = elements[i];
      fn(el);
      if (el.isPanel && el.elements) {
        walkElements(el.elements, fn);
      } else if (el.getType && el.getType() === "paneldynamic" && el.templateElements) {
        walkElements(el.templateElements, fn);
      }
    }
  }

  function createItemValue(clsName, props) {
    let it = Survey.Serializer.createClass(clsName || "itemvalue");
    if (!it) {
      it = new Survey.ItemValue(props && props.value !== undefined ? props.value : "item");
    }
    if (props && typeof props === "object") {
      Object.keys(props).forEach(function (k) {
        if (props[k] !== undefined) {
          it[k] = props[k];
        }
      });
    }
    return it;
  }

  // SurveyJS ItemValue: if `text` is not set, the `value` is displayed.
  // The editor shows the value as placeholder and only stores an explicit text.
  function getNextDefaultItemValue(items, prefix) {
    const used = new Set();
    (items || []).forEach(function (it) {
      if (it && it.value !== undefined && it.value !== null) {
        used.add(String(it.value));
      }
    });
    let n = (items ? items.length : 0) + 1;
    while (used.has(prefix + " " + n)) {
      n++;
    }
    return prefix + " " + n;
  }

  function getItemExplicitText(item, propName) {
    if (!item) return "";
    const name = propName || "text";
    const locStr = getLocalizableString(item, name);
    if (locStr) {
      const txt = locStr.getLocaleText("");
      return txt !== undefined && txt !== null ? String(txt) : "";
    }
    return "";
  }

  function setItemExplicitText(item, rawInput, propName) {
    if (!item) return;
    const name = propName || "text";
    const str = rawInput !== undefined && rawInput !== null ? String(rawInput) : "";
    const next = str.trim() === "" ? undefined : str;
    const locStr = getLocalizableString(item, name);
    if (locStr) locStr.setLocaleText("", next);
    else item[name] = next;
  }

  function getNextRatingValue(items) {
    const used = new Set();
    let maxNum = null;
    (items || []).forEach(function (it) {
      if (!it || it.value === undefined || it.value === null) return;
      const s = String(it.value).trim();
      if (s !== "") used.add(s);
      if (typeof it.value === "number" && Number.isFinite(it.value)) {
        maxNum = maxNum === null ? it.value : Math.max(maxNum, it.value);
      }
    });
    let n = maxNum !== null ? Math.floor(maxNum) + 1 : (items ? items.length : 0) + 1;
    while (used.has(String(n))) {
      n++;
    }
    return n;
  }

  function getFallbackRatingValue(items, idx, selfItem) {
    const used = new Set();
    (items || []).forEach(function (it) {
      if (!it || it === selfItem || it.value === undefined || it.value === null) return;
      const s = String(it.value).trim();
      if (s !== "") used.add(s);
    });
    let n = (typeof idx === "number" && idx >= 0 ? idx : 0) + 1;
    while (used.has(String(n))) {
      n++;
    }
    return n;
  }

  function isCanonicalNumberString(str) {
    if (typeof str !== "string") return false;
    return /^-?\d+(\.\d+)?$/.test(str) && String(Number(str)) === str;
  }

  function parseNormalizedRatePrimitive(rawVal) {
    if (typeof rawVal === "number" && Number.isFinite(rawVal)) {
      return { valid: true, value: rawVal };
    }
    if (typeof rawVal === "string") {
      const trimmed = rawVal.trim();
      if (trimmed === "") return { valid: false };
      return {
        valid: true,
        value: isCanonicalNumberString(trimmed) ? Number(trimmed) : trimmed
      };
    }
    if (rawVal !== undefined && rawVal !== null) {
      return { valid: true, value: rawVal };
    }
    return { valid: false };
  }

  function normalizeRateValues(rateValues) {
    if (!Array.isArray(rateValues)) return rateValues;
    const used = new Set();
    rateValues.forEach(function (rawItem) {
      const isObj = rawItem !== null && typeof rawItem === "object" && !Array.isArray(rawItem);
      const parsed = parseNormalizedRatePrimitive(isObj ? rawItem.value : rawItem);
      if (parsed.valid) {
        used.add(String(parsed.value));
      }
    });

    return rateValues.map(function (rawItem, idx) {
      const isObj = rawItem !== null && typeof rawItem === "object" && !Array.isArray(rawItem);
      const rawVal = isObj ? rawItem.value : rawItem;
      const rawText = isObj ? rawItem.text : undefined;
      const extraProps = {};
      if (isObj) {
        Object.keys(rawItem).forEach(function (k) {
          if (k !== "value" && k !== "text") {
            extraProps[k] = rawItem[k];
          }
        });
      }

      const parsedVal = parseNormalizedRatePrimitive(rawVal);
      let val;
      if (parsedVal.valid) {
        val = parsedVal.value;
      } else {
        let n = idx + 1;
        while (used.has(String(n))) {
          n++;
        }
        val = n;
        used.add(String(n));
      }

      let text;
      if (rawText === undefined || rawText === null) {
        text = undefined;
      } else if (typeof rawText === "string") {
        text = rawText.trim() === "" || rawText === String(val) ? undefined : rawText;
      } else if (typeof rawText === "object" && !Array.isArray(rawText)) {
        const cleanedLoc = {};
        Object.keys(rawText).forEach(function (loc) {
          const lv = rawText[loc];
          if (lv === undefined || lv === null) return;
          const ls = String(lv);
          if (ls.trim() !== "") cleanedLoc[loc] = ls;
        });
        const keys = Object.keys(cleanedLoc);
        if (keys.length === 0) {
          text = undefined;
        } else if (keys.length === 1 && keys[0] === "default") {
          text = cleanedLoc.default === String(val) ? undefined : cleanedLoc.default;
        } else {
          text = cleanedLoc;
        }
      }

      if (text === undefined && Object.keys(extraProps).length === 0) {
        return val;
      }
      return Object.assign({ value: val }, text !== undefined ? { text: text } : {}, extraProps);
    });
  }

  function normalizeSurveyJSON(json) {
    if (!json || typeof json !== "object") return json;

    function walkElementObj(el, inheritedCellType) {
      if (!el || typeof el !== "object") return;
      const effectiveType = el.type || el.cellType || inheritedCellType;
      if ((effectiveType === "rating" || el.cellType === "rating") && Array.isArray(el.rateValues)) {
        el.rateValues = normalizeRateValues(el.rateValues);
      }
      if (Array.isArray(el.elements)) {
        el.elements.forEach(function (child) { walkElementObj(child, null); });
      }
      if (Array.isArray(el.templateElements)) {
        el.templateElements.forEach(function (child) { walkElementObj(child, null); });
      }
      if (Array.isArray(el.detailElements)) {
        el.detailElements.forEach(function (child) { walkElementObj(child, null); });
      }
      if (Array.isArray(el.columns)) {
        el.columns.forEach(function (col) { walkElementObj(col, el.cellType || null); });
      }
    }

    if (Array.isArray(json.elements)) {
      json.elements.forEach(function (el) { walkElementObj(el, null); });
    }
    if (Array.isArray(json.pages)) {
      json.pages.forEach(function (page) {
        if (page && Array.isArray(page.elements)) {
          page.elements.forEach(function (el) { walkElementObj(el, null); });
        }
      });
    }
    return json;
  }

  function generateUniqueName(survey, basePrefix) {
    const used = collectAllNames(survey);
    let idx = 1;
    while (used.has(basePrefix + idx)) {
      idx++;
    }
    return basePrefix + idx;
  }

  function createElement(kind, survey, customName) {
    const resolved = resolveKind(kind);
    const type = resolved.type;
    const basePrefix = type === "page" ? "page" : type === "panel" ? "panel" : type === "paneldynamic" ? "panel_dynamic" : "question";
    const name = customName || generateUniqueName(survey, basePrefix);
    let el = null;
    if (Survey.ElementFactory.Instance.getAllTypes(true).indexOf(type) !== -1) {
      el = Survey.ElementFactory.Instance.createElement(type, name);
    } else {
      el = Survey.Serializer.createClass(type);
      if (el) el.name = name;
    }
    if (!el) return null;

    if (type === "buttongroup" && (!el.choices || el.choices.length === 0)) {
      el.choices = ["item1", "item2", "item3"];
    } else if (type === "imagepicker" && (!el.choices || el.choices.length === 0)) {
      el.choices = [
        { value: "Option 1", imageLink: makePlaceholderImageDataUri("Option 1", "#3b82f6") },
        { value: "Option 2", imageLink: makePlaceholderImageDataUri("Option 2", "#10b981") }
      ];
      el.showLabel = true;
    } else if (type === "matrix") {
      // Same defaults as SurveyJS Creator.
      el.columns = ["Column 1", "Column 2", "Column 3"];
      el.rows = ["Row 1", "Row 2"];
    } else if (type === "html" && !el.html) {
      el.html = "<p>Enter custom HTML content here...</p>";
    }
    if (resolved.preset) {
      Object.keys(resolved.preset).forEach(function (k) {
        el[k] = resolved.preset[k];
      });
    }
    return el;
  }

  function getParentContainer(survey, element) {
    if (!survey || !element) return null;
    function searchContainer(container, ownerType, ownerEl) {
      const list = container.elements || [];
      for (let i = 0; i < list.length; i++) {
        const cur = list[i];
        if (cur === element) {
          return { container: container, index: i, ownerType: ownerType, owner: ownerEl };
        }
        if (cur.isPanel) {
          const found = searchContainer(cur, "panel", cur);
          if (found) return found;
        } else if (cur.getType && cur.getType() === "paneldynamic" && cur.template) {
          const found = searchContainer(cur.template, "paneldynamic", cur);
          if (found) return found;
        }
      }
      return null;
    }
    const pages = survey.pages || [];
    for (let p = 0; p < pages.length; p++) {
      const found = searchContainer(pages[p], "page", pages[p]);
      if (found) return found;
    }
    return null;
  }

  function findElementByName(survey, name) {
    if (!survey || !name) return null;
    let found = null;
    (survey.pages || []).forEach(function (page) {
      if (page.name === name) found = page;
      walkElements(page.elements || [], function (el) {
        if (!found && el.name === name) found = el;
      });
    });
    return found;
  }

  function getPageForElement(survey, element) {
    if (!survey || !element) return null;
    if (element.getType && element.getType() === "page") return element;
    const pages = survey.pages || [];
    for (let i = 0; i < pages.length; i++) {
      let match = false;
      walkElements(pages[i].elements || [], function (el) {
        if (el === element) match = true;
      });
      if (match) return pages[i];
    }
    return null;
  }

  function convertElementType(survey, element, newKind) {
    if (!survey || !element || !newKind) return null;
    if (getElementKind(element) === newKind) return element;
    const resolved = resolveKind(newKind);
    const newType = resolved.type;
    const oldType = element.getType();
    if (oldType === newType && oldType === "matrix") {
      // Single-Select <-> Multi-Select Matrix: same SurveyJS type, only cellType differs.
      // Answers change shape (value vs. array), so a stored defaultValue/correctAnswer is dropped.
      element.cellType = resolved.preset && resolved.preset.cellType ? resolved.preset.cellType : "radio";
      element.defaultValue = undefined;
      element.correctAnswer = undefined;
      return element;
    }
    if (element.isPanel || oldType === "paneldynamic" || newType === "panel" || newType === "paneldynamic") {
      return null;
    }
    const parentInfo = getParentContainer(survey, element);
    if (!parentInfo) return null;

    const srcJson = element.toJSON();
    delete srcJson.type;

    const targetProps = new Set(
      (Survey.Serializer.getProperties(newType) || []).map(function (p) {
        return p.name;
      })
    );
    const filteredJson = {};
    Object.keys(srcJson).forEach(function (key) {
      if (targetProps.has(key)) {
        filteredJson[key] = srcJson[key];
      }
    });

    const newEl = createElement(newKind, survey, element.name);
    if (!newEl) return null;
    new Survey.JsonObject().toObject(filteredJson, newEl);
    newEl.name = element.name;
    if (resolved.preset) {
      Object.keys(resolved.preset).forEach(function (k) {
        newEl[k] = resolved.preset[k];
      });
    } else if (newType === "matrix" && oldType !== "matrix") {
      newEl.cellType = "radio";
    }

    // Ensure choice questions retain starter choices if converted from a non-choice type
    const newProps = new Set(
      (Survey.Serializer.getProperties(newType) || []).map(function (p) {
        return p.name;
      })
    );
    if (newProps.has("choices") && (!newEl.choices || newEl.choices.length === 0) && newType !== "imagepicker") {
      newEl.choices = ["item1", "item2", "item3"];
    }

    parentInfo.container.removeElement(element);
    parentInfo.container.addElement(newEl, parentInfo.index);
    return newEl;
  }

  // In XRToolkit mode only the properties of XRTOOLKIT_CONFIG.supportedProperties are offered (element types without
  // an entry, i.e. unsupported types, keep the full grid). Dynamic SurveyJS visibility still applies.
  function getEditableProperties(obj, showAdvanced, editorMode) {
    if (!obj) return [];
    const xrSupported = editorMode === "xrtoolkit" ? getXrSupportedPropertySet(obj) : null;
    if (xrSupported) showAdvanced = false;
    const props = (Survey.Serializer.getPropertiesByObj(obj) || []).filter(function (prop) {
      return !xrSupported || xrSupported.has(prop.name);
    });
    const grouped = new Map();
    CATEGORY_ORDER.forEach(function (cat) {
      grouped.set(cat, []);
    });

    props.forEach(function (prop) {
      if (prop.isSerializable === false) return;
      if (LEGACY_ALIAS_PROPS.has(prop.name)) return;
      if (!showAdvanced && !(xrSupported && isXrAlwaysVisibleProperty(obj, prop.name))) {
        let isVis = true;
        try {
          isVis = prop.isVisible(null, obj);
        } catch (e) {
          isVis = prop.visible !== false;
        }
        if (!isVis) return;
        if (prop.name === "maskSettings" && (!obj.maskType || obj.maskType === "none")) {
          return;
        }
      }
      const cat = categorizeProperty(obj, prop);
      if (!grouped.has(cat)) grouped.set(cat, []);
      grouped.get(cat).push({
        prop: prop,
        name: prop.name,
        label: formatPropertyLabel(prop.name),
        category: cat
      });
    });

    const result = [];
    grouped.forEach(function (items, cat) {
      if (items.length === 0) return;
      items.sort(function (a, b) {
        if (a.name === "name") return -1;
        if (b.name === "name") return 1;
        if (a.name === "title") return -1;
        if (b.name === "title") return 1;
        return 0;
      });
      result.push({ category: cat, properties: items });
    });
    return result;
  }

  function getPropertyChoices(obj, prop) {
    if (!prop) return null;
    if (obj && obj.getType && obj.getType() === "survey" && prop.name === "locale") {
      const names = Survey.surveyLocalization.localeNames || {};
      const opts = [{ value: "", text: "Default (" + (Survey.surveyLocalization.defaultLocale || "en") + ")" }];
      Object.keys(names).sort().forEach(function (code) {
        opts.push({ value: code, text: code + " - " + names[code] });
      });
      return opts;
    }
    if (!prop.hasChoices) return null;
    try {
      const raw = prop.getChoices(obj);
      if (!Array.isArray(raw)) return null;
      return raw.map(function (c) {
        if (c && typeof c === "object") {
          return { value: c.value !== undefined ? c.value : String(c), text: c.text !== undefined ? c.text : String(c.value) };
        }
        return { value: c, text: String(c) };
      });
    } catch (e) {
      return null;
    }
  }

  function getLocalizableString(obj, propOrName) {
    if (!obj) return null;
    const prop =
      typeof propOrName === "string"
        ? Survey.Serializer.findProperty(obj.getType ? obj.getType() : "", propOrName)
        : propOrName;
    if (prop && prop.serializationProperty && obj[prop.serializationProperty]) {
      return obj[prop.serializationProperty];
    }
    const propName = typeof propOrName === "string" ? propOrName : propOrName.name;
    if (typeof obj.getLocalizableString === "function") {
      return obj.getLocalizableString(propName);
    }
    const cap = propName.charAt(0).toUpperCase() + propName.slice(1);
    return obj["loc" + cap] || null;
  }

  function validateExpressionSyntax(expr) {
    if (!expr || !String(expr).trim()) {
      return { valid: true, error: null };
    }
    try {
      const parser = new Survey.ConditionsParser();
      parser.parseExpression(String(expr));
      if (parser.error) {
        return {
          valid: false,
          error: parser.error.code || "Invalid expression syntax",
          at: parser.error.at
        };
      }
      return { valid: true, error: null };
    } catch (e) {
      return { valid: false, error: e.message || "Parse error", at: 0 };
    }
  }

  function validateAllExpressions(survey) {
    if (!survey || typeof survey.validateExpressions !== "function") return [];
    try {
      return survey.validateExpressions({
        variables: true,
        functions: true,
        semantics: true
      }) || [];
    } catch (e) {
      return [];
    }
  }

  function getAllQuestionDescriptors(survey) {
    const out = [];
    if (!survey) return out;
    (survey.pages || []).forEach(function (page) {
      walkElements(page.elements || [], function (el) {
        if (el.isPanel) return;
        const type = el.getType ? el.getType() : "text";
        out.push({
          name: el.name,
          title: el.title || el.name,
          type: type,
          pageName: page.name,
          choices: Array.isArray(el.choices)
            ? el.choices.map(function (c) {
                return { value: c.value, text: c.text || String(c.value) };
              })
            : null,
          items: Array.isArray(el.items)
            ? el.items.map(function (it) {
                return { name: it.name, title: it.title || it.name };
              })
            : null,
          rows: Array.isArray(el.rows)
            ? el.rows.map(function (r) {
                return { value: r.value, text: r.text || String(r.value) };
              })
            : null,
          columns: Array.isArray(el.columns)
            ? el.columns.map(function (c, cIdx) {
                return {
                  name: c.name || c.value,
                  title: c.title || c.text || c.name || String(cIdx + 1)
                };
              })
            : null
        });
      });
    });
    (survey.calculatedValues || []).forEach(function (cv) {
      if (cv.name) {
        out.push({
          name: cv.name,
          title: "[Calculated] " + cv.name,
          type: "calculatedvalue",
          pageName: "Global",
          choices: null
        });
      }
    });
    return out;
  }

  function collectLocalizableEntries(survey) {
    const entries = [];
    if (!survey) return entries;

    function scanObject(obj, pathLabel, groupLabel, pageName) {
      if (!obj) return;
      const props = Survey.Serializer.getPropertiesByObj(obj) || [];
      props.forEach(function (prop) {
        if (!prop.isLocalizable || prop.isSerializable === false) return;
        const locStr = getLocalizableString(obj, prop);
        if (!locStr) return;
        entries.push({
          id: pathLabel + "." + prop.name,
          pathLabel: pathLabel,
          propName: prop.name,
          groupLabel: groupLabel,
          pageName: pageName || "Survey",
          locStr: locStr
        });
      });
    }

    scanObject(survey, "Survey", "Survey Root", "Survey");

    (survey.pages || []).forEach(function (page) {
      const pTitle = page.name;
      scanObject(page, "Page: " + page.name, "Page", pTitle);

      function scanElement(el, prefix) {
        const elType = el.getType ? el.getType() : "element";
        const label = prefix ? prefix + " > " + el.name : el.name;
        scanObject(el, label, elType, pTitle);

        // ItemValue arrays
        ["choices", "rows", "columns", "rateValues", "customLabels"].forEach(function (arrProp) {
          const arr = el[arrProp];
          if (!Array.isArray(arr)) return;
          arr.forEach(function (item, idx) {
            if (!item) return;
            if (typeof item.getType === "function" && item.getType() === "matrixdropdowncolumn") {
              scanObject(item, label + "." + item.name, "Column", pTitle);
              if (Array.isArray(item.choices)) {
                item.choices.forEach(function (ch, cIdx) {
                  scanObject(ch, label + "." + item.name + "[" + (ch.value !== undefined ? ch.value : cIdx) + "]", "Column Choice", pTitle);
                });
              }
            } else {
              const itemKey = item.value !== undefined ? item.value : idx;
              scanObject(item, label + "." + arrProp + "[" + itemKey + "]", "Item", pTitle);
            }
          });
        });

        // MultipleText items
        if (Array.isArray(el.items)) {
          el.items.forEach(function (mtItem) {
            scanObject(mtItem, label + "." + mtItem.name, "Text Item", pTitle);
          });
        }

        // Validators
        if (Array.isArray(el.validators)) {
          el.validators.forEach(function (val, vIdx) {
            scanObject(val, label + ".validator[" + (vIdx + 1) + "]", "Validator", pTitle);
          });
        }

        // Nested panel / dynamic panel
        if (el.isPanel && Array.isArray(el.elements)) {
          el.elements.forEach(function (child) {
            scanElement(child, label);
          });
        } else if (elType === "paneldynamic" && Array.isArray(el.templateElements)) {
          el.templateElements.forEach(function (child) {
            scanElement(child, label + " (Template)");
          });
        }
      }

      (page.elements || []).forEach(function (el) {
        scanElement(el, "");
      });
    });

    return entries;
  }

  SurveyEditor.Schema = {
    escapeHtml: escapeHtml,
    makePlaceholderImageDataUri: makePlaceholderImageDataUri,
    TOOLBOX_CATALOG: TOOLBOX_CATALOG,
    TYPE_META: TYPE_META,
    CONVERTIBLE_TYPES: CONVERTIBLE_TYPES,
    XRTOOLKIT_CONFIG: XRTOOLKIT_CONFIG,
    CATEGORY_ORDER: CATEGORY_ORDER,
    isElementSupportedInMode: isElementSupportedInMode,
    isElementPhase4InXr: isElementPhase4InXr,
    getXrMappedType: getXrMappedType,
    getXrElementNote: getXrElementNote,
    getXrPageNote: getXrPageNote,
    getXrPanelNote: getXrPanelNote,
    getXrNestedPanelWarning: getXrNestedPanelWarning,
    isPanelNested: isPanelNested,
    isTabSupportedInMode: isTabSupportedInMode,
    getConvertibleTypesForMode: getConvertibleTypesForMode,
    findUnsupportedXrElements: findUnsupportedXrElements,
    resolveKind: resolveKind,
    getElementKind: getElementKind,
    getTypeLabel: function (type) {
      return (TYPE_META[type] && TYPE_META[type].label) || type;
    },
    getTypeShortLabel: function (type) {
      return (TYPE_META[type] && TYPE_META[type].shortLabel) || type;
    },
    createElement: createElement,
    createItemValue: createItemValue,
    getNextDefaultItemValue: getNextDefaultItemValue,
    getItemExplicitText: getItemExplicitText,
    setItemExplicitText: setItemExplicitText,
    getNextRatingValue: getNextRatingValue,
    getFallbackRatingValue: getFallbackRatingValue,
    isCanonicalNumberString: isCanonicalNumberString,
    normalizeRateValues: normalizeRateValues,
    normalizeSurveyJSON: normalizeSurveyJSON,
    getParentContainer: getParentContainer,
    findElementByName: findElementByName,
    getPageForElement: getPageForElement,
    walkElements: walkElements,
    generateUniqueName: generateUniqueName,
    collectAllNames: collectAllNames,
    convertElementType: convertElementType,
    getEditableProperties: getEditableProperties,
    getXrIgnoredProperties: getXrIgnoredProperties,
    getPropertyHelp: getPropertyHelp,
    getPropertyChoices: getPropertyChoices,
    getLocalizableString: getLocalizableString,
    validateExpressionSyntax: validateExpressionSyntax,
    validateAllExpressions: validateAllExpressions,
    getAllQuestionDescriptors: getAllQuestionDescriptors,
    collectLocalizableEntries: collectLocalizableEntries
  };
})(window);
