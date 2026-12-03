(function (global) {
  "use strict";

  const SurveyEditor = (global.SurveyEditor = global.SurveyEditor || {});
  const Survey = global.Survey;
  const State = SurveyEditor.State;
  const Schema = SurveyEditor.Schema;
  const Icons = SurveyEditor.Icons;

  let rootEl = null;
  let activeLocales = [];
  let pageFilter = "all";
  let textFilter = "";
  let untranslatedOnly = false;
  let showEmptyStrings = false;

  function syncActiveLocalesFromSurvey(survey) {
    const used = survey.getUsedLocales ? survey.getUsedLocales() : [];
    const base = survey.locale || "en";
    const set = new Set(activeLocales);
    used.forEach(function (loc) {
      if (loc && loc !== "default" && loc !== base) set.add(loc);
    });
    // Ensure if survey already had translations in "en" while base is different, keep them
    activeLocales = Array.from(set);
  }

  // RFC-4180 CSV escape & parser
  function csvCell(val) {
    const s = val === undefined || val === null ? "" : String(val);
    if (/[",\r\n]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function parseCSV(text) {
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;
    let i = 0;

    while (i < text.length) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i += 2;
            continue;
          } else {
            inQuotes = false;
            i++;
            continue;
          }
        } else {
          field += ch;
          i++;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
          i++;
        } else if (ch === ",") {
          row.push(field);
          field = "";
          i++;
        } else if (ch === "\r") {
          if (text[i + 1] === "\n") i++;
          row.push(field);
          rows.push(row);
          row = [];
          field = "";
          i++;
        } else if (ch === "\n") {
          row.push(field);
          rows.push(row);
          row = [];
          field = "";
          i++;
        } else {
          field += ch;
          i++;
        }
      }
    }
    if (field.length > 0 || row.length > 0) {
      row.push(field);
      rows.push(row);
    }
    return rows;
  }

  function exportCSV() {
    const survey = State.getSurvey();
    syncActiveLocalesFromSurvey(survey);
    const entries = Schema.collectLocalizableEntries(survey);
    const header = ["id", "element", "property", "default"].concat(activeLocales);
    const lines = [header.map(csvCell).join(",")];

    entries.forEach(function (entry) {
      const defText = entry.locStr.getLocaleText("") || "";
      const row = [entry.id, entry.pathLabel, entry.propName, defText];
      activeLocales.forEach(function (loc) {
        row.push(entry.locStr.getLocaleText(loc) || "");
      });
      lines.push(row.map(csvCell).join(","));
    });
    return lines.join("\r\n");
  }

  function importCSV(csvText) {
    const survey = State.getSurvey();
    const rows = parseCSV(csvText);
    if (rows.length < 2) return 0;

    const header = rows[0].map(function (h) { return h.trim(); });
    const idIdx = header.indexOf("id");
    const defIdx = header.indexOf("default");
    if (idIdx === -1) return 0;

    const localeCols = [];
    for (let c = 0; c < header.length; c++) {
      if (["id", "element", "property", "default"].indexOf(header[c]) === -1 && header[c]) {
        localeCols.push({ index: c, locale: header[c] });
        if (activeLocales.indexOf(header[c]) === -1) activeLocales.push(header[c]);
      }
    }

    const entries = Schema.collectLocalizableEntries(survey);
    const entryMap = new Map();
    entries.forEach(function (e) { entryMap.set(e.id, e); });

    let updatedCount = 0;
    for (let r = 1; r < rows.length; r++) {
      const row = rows[r];
      const id = (row[idIdx] || "").trim();
      const entry = entryMap.get(id);
      if (!entry) continue;
      if (defIdx !== -1 && row[defIdx] !== undefined && row[defIdx] !== (entry.locStr.getLocaleText("") || "")) {
        entry.locStr.setLocaleText("", row[defIdx]);
      }
      localeCols.forEach(function (lc) {
        if (row[lc.index] !== undefined && row[lc.index] !== (entry.locStr.getLocaleText(lc.locale) || "")) {
          entry.locStr.setLocaleText(lc.locale, row[lc.index]);
        }
      });
      updatedCount++;
    }
    if (updatedCount > 0) {
      State.commitChange("Import Translations CSV");
      render();
    }
    return updatedCount;
  }

  function render() {
    if (!rootEl) return;
    if (State.getActiveTab() !== "translation") return;

    const survey = State.getSurvey();
    syncActiveLocalesFromSurvey(survey);
    const localeNames = Survey.surveyLocalization.localeNames || {};
    const entries = Schema.collectLocalizableEntries(survey);
    const q = textFilter.trim().toLowerCase();

    const filtered = entries.filter(function (entry) {
      if (pageFilter !== "all" && entry.pageName !== pageFilter) return false;
      const defTxtRaw = entry.locStr.getLocaleText("") || "";
      const isMatrixColText = entry.pathLabel.indexOf(".columns[") !== -1 && entry.propName === "text";
      const defTxt = isMatrixColText && defTxtRaw === Schema.EMPTY_MATRIX_COL_TEXT ? "" : defTxtRaw;
      const hasAnyLoc = activeLocales.some(function (loc) { return !!entry.locStr.getLocaleText(loc); });
      if (!showEmptyStrings && !defTxt && !hasAnyLoc) return false;
      if (untranslatedOnly && activeLocales.length > 0) {
        const missing = activeLocales.some(function (loc) { return !entry.locStr.getLocaleText(loc); });
        if (!missing) return false;
      }
      if (q) {
        const matchMeta = entry.pathLabel.toLowerCase().indexOf(q) !== -1 || entry.propName.toLowerCase().indexOf(q) !== -1 || defTxt.toLowerCase().indexOf(q) !== -1;
        if (!matchMeta) return false;
      }
      return true;
    });

    let html = '<div class="sjs-ed-subtoolbar">';
    html += '<div class="sjs-ed-toolbar-group">';
    html += '<label class="sjs-ed-inline-lbl">Default Locale <select class="sjs-ed-select sjs-ed-tr-def-loc">';
    Object.keys(localeNames).sort().forEach(function (code) {
      const cur = survey.locale || "en";
      html += '<option value="' + Schema.escapeHtml(code) + '"' + (cur === code ? " selected" : "") + ">" + Schema.escapeHtml(code + " - " + localeNames[code]) + "</option>";
    });
    html += "</select></label>";

    html += '<select class="sjs-ed-select sjs-ed-tr-add-sel">';
    html += '<option value="">+ Add Language...</option>';
    Object.keys(localeNames).sort().forEach(function (code) {
      if (activeLocales.indexOf(code) === -1 && code !== (survey.locale || "en")) {
        html += '<option value="' + Schema.escapeHtml(code) + '">' + Schema.escapeHtml(code + " - " + localeNames[code]) + "</option>";
      }
    });
    html += "</select>";

    html += '<input type="text" class="sjs-ed-input sjs-ed-tr-custom-loc" placeholder="Custom code (e.g. es-MX)">';
    html += '<button type="button" class="sjs-ed-btn sjs-ed-btn-secondary sjs-ed-btn-sm sjs-ed-tr-add-custom">Add</button>';
    html += "</div>";

    html += '<div class="sjs-ed-toolbar-group">';
    html += '<button type="button" class="sjs-ed-btn sjs-ed-btn-secondary sjs-ed-btn-sm sjs-ed-tr-exp-csv">' + Icons.ui("download") + " Export CSV</button>";
    html += '<button type="button" class="sjs-ed-btn sjs-ed-btn-secondary sjs-ed-btn-sm sjs-ed-tr-imp-csv">' + Icons.ui("upload") + " Import CSV</button>";
    html += '<button type="button" class="sjs-ed-btn sjs-ed-btn-secondary sjs-ed-btn-sm sjs-ed-tr-exp-json">' + Icons.ui("download") + " Loc JSON</button>";
    html += '<button type="button" class="sjs-ed-btn sjs-ed-btn-secondary sjs-ed-btn-sm sjs-ed-tr-imp-json">' + Icons.ui("upload") + " Merge Loc JSON</button>";
    html += "</div></div>";

    // Filter + active locale chips row
    html += '<div class="sjs-ed-tr-filters">';
    html += '<div class="sjs-ed-toolbar-group">';
    html += '<select class="sjs-ed-select sjs-ed-tr-page-filter"><option value="all">All Pages & Survey</option><option value="Survey"' + (pageFilter === "Survey" ? " selected" : "") + ">Survey Root</option>";
    (survey.pages || []).forEach(function (pg) {
      html += '<option value="' + Schema.escapeHtml(pg.name) + '"' + (pageFilter === pg.name ? " selected" : "") + ">Page: " + Schema.escapeHtml(pg.title || pg.name) + "</option>";
    });
    html += '</select>';
    html += '<div class="sjs-ed-search-wrap inline">' + Icons.ui("search") + '<input type="search" class="sjs-ed-search-input sjs-ed-tr-search" placeholder="Search strings..." value="' + Schema.escapeHtml(textFilter) + '"></div>';
    html += '<label class="sjs-ed-mini-chk"><input type="checkbox" class="sjs-ed-tr-untrans"' + (untranslatedOnly ? " checked" : "") + "> Untranslated Only</label>";
    html += '<label class="sjs-ed-mini-chk"><input type="checkbox" class="sjs-ed-tr-showempty"' + (showEmptyStrings ? " checked" : "") + "> Show Empty</label>";
    html += "</div>";

    html += '<div class="sjs-ed-tr-chips">';
    activeLocales.forEach(function (loc) {
      html += '<span class="sjs-ed-chip active">' + Schema.escapeHtml(loc + (localeNames[loc] ? " (" + localeNames[loc] + ")" : "")) + ' <button type="button" class="sjs-ed-chip-x" data-rm-loc="' + Schema.escapeHtml(loc) + '">×</button></span>';
    });
    html += "</div></div>";

    html += '<div class="sjs-ed-tab-scroll">';
    html += '<table class="sjs-ed-table sjs-ed-tr-table"><thead><tr><th class="sjs-ed-sticky-col">Element & Property</th><th>Default (' + Schema.escapeHtml(survey.locale || "en") + ")</th>";
    activeLocales.forEach(function (loc) {
      html += "<th>" + Schema.escapeHtml(loc + (localeNames[loc] ? " · " + localeNames[loc] : "")) + "</th>";
    });
    html += "</tr></thead><tbody>";

    if (filtered.length === 0) {
      html += '<tr><td colspan="' + (2 + activeLocales.length) + '" class="sjs-ed-empty-cell">No matching localizable strings.</td></tr>';
    } else {
      filtered.forEach(function (entry, idx) {
        const rawDefVal = entry.locStr.getLocaleText("") || "";
        const isMatrixColText = entry.pathLabel.indexOf(".columns[") !== -1 && entry.propName === "text";
        const defVal = isMatrixColText && rawDefVal === Schema.EMPTY_MATRIX_COL_TEXT ? "" : rawDefVal;
        html += '<tr data-tr-idx="' + idx + '">';
        html += '<td class="sjs-ed-sticky-col"><div class="sjs-ed-tr-path">' + Schema.escapeHtml(entry.pathLabel) + '</div><code class="sjs-ed-prop-key">' + Schema.escapeHtml(entry.propName) + "</code></td>";
        html += '<td><input type="text" class="sjs-ed-input sjs-ed-tr-cell" data-loc="" value="' + Schema.escapeHtml(defVal) + '"></td>';
        activeLocales.forEach(function (loc) {
          const val = entry.locStr.getLocaleText(loc) || "";
          html += '<td><input type="text" class="sjs-ed-input sjs-ed-tr-cell' + (!val && defVal ? " missing" : "") + '" data-loc="' + Schema.escapeHtml(loc) + '" value="' + Schema.escapeHtml(val) + '" placeholder="' + Schema.escapeHtml(defVal) + '"></td>';
        });
        html += "</tr>";
      });
    }

    html += "</tbody></table></div>";
    rootEl.innerHTML = html;

    rootEl.querySelector(".sjs-ed-tr-def-loc").addEventListener("change", function (ev) {
      survey.locale = ev.target.value;
      State.commitChange("Change Default Locale");
    });

    rootEl.querySelector(".sjs-ed-tr-add-sel").addEventListener("change", function (ev) {
      const loc = ev.target.value;
      if (loc && activeLocales.indexOf(loc) === -1) {
        activeLocales.push(loc);
        render();
      }
    });

    rootEl.querySelector(".sjs-ed-tr-add-custom").addEventListener("click", function () {
      const inp = rootEl.querySelector(".sjs-ed-tr-custom-loc");
      const code = inp.value.trim();
      if (code && activeLocales.indexOf(code) === -1) {
        activeLocales.push(code);
        render();
      }
    });

    rootEl.querySelectorAll("[data-rm-loc]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const loc = btn.getAttribute("data-rm-loc");
        activeLocales = activeLocales.filter(function (l) { return l !== loc; });
        render();
      });
    });

    rootEl.querySelector(".sjs-ed-tr-page-filter").addEventListener("change", function (ev) {
      pageFilter = ev.target.value;
      render();
    });

    const srch = rootEl.querySelector(".sjs-ed-tr-search");
    srch.addEventListener("input", function () {
      textFilter = srch.value;
      const pos = srch.selectionStart;
      render();
      const next = rootEl.querySelector(".sjs-ed-tr-search");
      if (next) {
        next.focus();
        next.setSelectionRange(pos, pos);
      }
    });

    rootEl.querySelector(".sjs-ed-tr-untrans").addEventListener("change", function (ev) {
      untranslatedOnly = ev.target.checked;
      render();
    });

    rootEl.querySelector(".sjs-ed-tr-showempty").addEventListener("change", function (ev) {
      showEmptyStrings = ev.target.checked;
      render();
    });

    rootEl.querySelectorAll(".sjs-ed-tr-cell").forEach(function (inp) {
      const tr = inp.closest("tr");
      const idx = Number(tr.getAttribute("data-tr-idx"));
      const entry = filtered[idx];
      const loc = inp.getAttribute("data-loc");
      if (!entry) return;
      const isMatrixColText = entry.pathLabel.indexOf(".columns[") !== -1 && entry.propName === "text";
      const isRateValueText = entry.pathLabel.indexOf(".rateValues[") !== -1 && entry.propName === "text";
      inp.addEventListener("input", function () {
        if (isRateValueText && inp.value.trim() === "") {
          entry.locStr.setLocaleText(loc, undefined);
        } else {
          const nextVal = loc === "" && isMatrixColText && inp.value.trim() === "" ? Schema.EMPTY_MATRIX_COL_TEXT : inp.value;
          entry.locStr.setLocaleText(loc, nextVal);
        }
        const effDef = entry.locStr.getLocaleText("") || "";
        const hasDef = effDef !== "" && !(isMatrixColText && effDef === Schema.EMPTY_MATRIX_COL_TEXT);
        inp.classList.toggle("missing", !inp.value && hasDef);
        State.scheduleDebouncedCommit("Edit Translation");
      });
      inp.addEventListener("blur", function () { State.flushDebouncedCommit(); });
    });

    rootEl.querySelector(".sjs-ed-tr-exp-csv").addEventListener("click", function () {
      State.downloadTextFile("survey-translations.csv", exportCSV(), "text/csv;charset=utf-8");
    });

    rootEl.querySelector(".sjs-ed-tr-imp-csv").addEventListener("click", function () {
      State.pickLocalFile(".csv,text/csv", function (err, content) {
        if (!err && content) importCSV(content);
      });
    });

    rootEl.querySelector(".sjs-ed-tr-exp-json").addEventListener("click", function () {
      const locs = ["default"].concat(activeLocales);
      const locJson = survey.getLocalizationJSON(locs);
      State.downloadTextFile("survey-localization.json", JSON.stringify(locJson, null, 2), "application/json;charset=utf-8");
    });

    rootEl.querySelector(".sjs-ed-tr-imp-json").addEventListener("click", function () {
      State.pickLocalFile(".json,application/json", function (err, content) {
        if (err || !content) return;
        try {
          const locJson = JSON.parse(content);
          survey.mergeLocalizationJSON(locJson);
          State.commitChange("Merge Localization JSON");
          render();
        } catch (e) {}
      });
    });
  }

  function mount(el) {
    rootEl = el;
    State.on("tab:changed", function (info) { if (info && info.tab === "translation") render(); });
    State.on("survey:changed", function (info) {
      if (State.getActiveTab() !== "translation") return;
      if (info && info.source === "typing") return;
      if (info && info.source === "debounced" && rootEl && rootEl.contains(document.activeElement)) return;
      render();
    });
    State.on("survey:reloaded", function () { if (State.getActiveTab() === "translation") render(); });
  }

  SurveyEditor.Translation = {
    mount: mount,
    render: render,
    exportCSV: exportCSV,
    importCSV: importCSV,
    parseCSV: parseCSV,
    addLocale: function (code) {
      if (code && activeLocales.indexOf(code) === -1) {
        activeLocales.push(code);
        render();
      }
    }
  };
})(window);
