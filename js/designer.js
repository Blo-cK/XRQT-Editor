(function (global) {
  "use strict";

  const SurveyEditor = (global.SurveyEditor = global.SurveyEditor || {});
  const Survey = global.Survey;
  const State = SurveyEditor.State;
  const Schema = SurveyEditor.Schema;
  const Icons = SurveyEditor.Icons;
  const Modals = SurveyEditor.Modals;

  let rootEl = null;
  let pageViewMode = "all"; // "all" or "single"
  let dragElementName = null;
  let docMouseUpBound = false;

  function getActiveLocaleKey(survey) {
    return ""; // Always edit default locale string directly on the Designer canvas
  }

  function getLocText(obj, propName) {
    const locStr = Schema.getLocalizableString(obj, propName);
    if (!locStr) return obj[propName] || "";
    const txt = locStr.getLocaleText("");
    return txt !== undefined && txt !== null ? txt : "";
  }

  function setLocText(obj, propName, value) {
    const locStr = Schema.getLocalizableString(obj, propName);
    if (locStr) {
      locStr.setLocaleText("", value);
    } else {
      obj[propName] = value;
    }
  }

  function ensureNumericRateValues(el) {
    if (!el) return;
    if (el.autoGenerate !== false || !Array.isArray(el.rateValues) || el.rateValues.length === 0) {
      el.autoGenerate = false;
      if (!Array.isArray(el.rateValues) || el.rateValues.length === 0) {
        const min = el.rateMin !== undefined ? el.rateMin : 1;
        const max = el.rateMax !== undefined ? el.rateMax : 5;
        const step = el.rateStep && el.rateStep > 0 ? el.rateStep : 1;
        const generated = [];
        for (let v = min; v <= max && generated.length < 51; v += step) {
          generated.push(Schema.createItemValue("ratingitem", { value: v }));
        }
        el.rateValues = generated;
      }
    }
  }

  function maybeRevertAutoGenerate(el) {
    if (!el || el.autoGenerate !== false || !Array.isArray(el.rateValues) || el.rateValues.length === 0) {
      return false;
    }
    const min = el.rateMin !== undefined ? el.rateMin : 1;
    const max = el.rateMax !== undefined ? el.rateMax : 5;
    const step = el.rateStep && el.rateStep > 0 ? el.rateStep : 1;
    const expected = [];
    for (let v = min; v <= max && expected.length < 51; v += step) {
      expected.push(v);
    }
    if (expected.length !== el.rateValues.length) return false;

    for (let i = 0; i < el.rateValues.length; i++) {
      const it = el.rateValues[i];
      if (!it || it.value !== expected[i]) return false;
      if (it.visibleIf || it.enableIf || it.randomize === false || it.randomizeCategory) return false;
      const locStr = Schema.getLocalizableString(it, "text");
      if (locStr && typeof locStr.getJson === "function") {
        const j = locStr.getJson();
        if (typeof j === "string") {
          if (j.trim() !== "" && j !== String(it.value)) return false;
        } else if (j && typeof j === "object") {
          const keys = Object.keys(j);
          for (let k = 0; k < keys.length; k++) {
            const valStr = j[keys[k]];
            if (valStr !== undefined && valStr !== null && String(valStr).trim() !== "" && String(valStr) !== String(it.value)) {
              return false;
            }
          }
        }
      } else {
        const rawTxt = getLocText(it, "text");
        if (rawTxt && rawTxt.trim() !== "" && rawTxt !== String(it.value)) return false;
      }
    }

    el.autoGenerate = true;
    return true;
  }

  // ---------- Rating label modes (External = min/neutral/max above, Internal = labels on buttons) ----------
  // Both modes are plain standard SurveyJS "rating" JSON; the mode is derived from the JSON content.
  // Only when the JSON is ambiguous (no labels at all) the last explicit choice of this session is used.
  const ratingModeMemory = new Map(); // question name -> "external" | "internal"

  function getRateMidIdx(count) {
    return count >= 3 && count % 2 === 1 ? Math.floor(count / 2) : -1;
  }

  function cleanLocJson(j, itemValue) {
    if (j === undefined || j === null) return null;
    if (typeof j === "string") {
      return j.trim() !== "" && (itemValue === undefined || j !== String(itemValue)) ? j : null;
    }
    if (typeof j === "object") {
      const res = {};
      Object.keys(j).forEach(function (k) {
        const v = j[k];
        if (v !== undefined && v !== null && String(v).trim() !== "" && (itemValue === undefined || String(v) !== String(itemValue))) {
          res[k] = v;
        }
      });
      return Object.keys(res).length > 0 ? res : null;
    }
    return null;
  }

  function getLocJson(obj, propName, itemValue) {
    const locStr = Schema.getLocalizableString(obj, propName);
    const raw = locStr && typeof locStr.getJson === "function" ? locStr.getJson() : obj[propName];
    return cleanLocJson(raw, itemValue);
  }

  function setLocJson(obj, propName, json) {
    const locStr = Schema.getLocalizableString(obj, propName);
    if (locStr && typeof locStr.setJson === "function") {
      locStr.setJson(json === null ? undefined : json);
    } else {
      obj[propName] = json === null ? undefined : json;
    }
  }

  function getRateItemLabelJson(item) {
    return item ? getLocJson(item, "text", item.value) : null;
  }

  function getRatingLabelMode(el) {
    const hasDesc = Boolean(getLocJson(el, "minRateDescription") || getLocJson(el, "maxRateDescription"));
    if (hasDesc) return "external";
    const items = Array.isArray(el.rateValues) ? el.rateValues : [];
    const midIdx = getRateMidIdx(items.length);
    for (let i = 0; i < items.length; i++) {
      if (i !== midIdx && getRateItemLabelJson(items[i])) return "internal";
    }
    // Nothing labelled, or only the neutral (middle) label: layout cannot be told from JSON alone.
    return ratingModeMemory.get(el.name) || "external";
  }

  function switchRatingLabelMode(el, target) {
    if (getRatingLabelMode(el) === target) return false;
    ratingModeMemory.set(el.name, target);
    if (target === "internal") {
      const minJ = getLocJson(el, "minRateDescription");
      const maxJ = getLocJson(el, "maxRateDescription");
      if (minJ || maxJ) {
        ensureNumericRateValues(el);
        const items = el.rateValues || [];
        if (minJ && items.length > 0) setLocJson(items[0], "text", minJ);
        if (maxJ && items.length > 1) setLocJson(items[items.length - 1], "text", maxJ);
      }
      setLocJson(el, "minRateDescription", null);
      setLocJson(el, "maxRateDescription", null);
      el.rateDescriptionLocation = "leftRight";
      el.displayRateDescriptionsAsExtremeItems = false;
    } else {
      const items = Array.isArray(el.rateValues) ? el.rateValues : [];
      if (items.length > 0) {
        const firstJ = getRateItemLabelJson(items[0]);
        if (firstJ) {
          setLocJson(el, "minRateDescription", firstJ);
          setLocJson(items[0], "text", null);
        }
      }
      if (items.length > 1) {
        const last = items[items.length - 1];
        const lastJ = getRateItemLabelJson(last);
        if (lastJ) {
          setLocJson(el, "maxRateDescription", lastJ);
          setLocJson(last, "text", null);
        }
      }
      el.rateDescriptionLocation = "leftRight";
      el.displayRateDescriptionsAsExtremeItems = false;
    }
    maybeRevertAutoGenerate(el);
    return true;
  }

  let rateMeasureCtx = null;
  function autosizeRateButton(inp) {
    if (!rateMeasureCtx) rateMeasureCtx = document.createElement("canvas").getContext("2d");
    const cs = getComputedStyle(inp);
    rateMeasureCtx.font = cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily;
    const textW = Math.max(rateMeasureCtx.measureText(inp.value).width, rateMeasureCtx.measureText(inp.placeholder).width);
    const extra = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth);
    inp.style.width = Math.ceil(textW + extra + 2) + "px";
  }

  // Matrix row/column labels: wrap at word boundaries and grow in height,
  // so the complete text stays visible. The longest word sets the minimum
  // width, so the table column widens instead of cutting words apart.
  const MATRIX_LABEL_MAX_WORD_PX = 240;
  function setMatrixLabelMinWidth(ta) {
    if (!rateMeasureCtx) rateMeasureCtx = document.createElement("canvas").getContext("2d");
    const cs = getComputedStyle(ta);
    rateMeasureCtx.font = cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily;
    let longest = 0;
    (ta.value + " " + ta.placeholder).split(/\s+/).forEach(function (word) {
      if (word) longest = Math.max(longest, rateMeasureCtx.measureText(word).width);
    });
    const extra = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth);
    ta.style.minWidth = "max(64px, " + Math.ceil(Math.min(longest, MATRIX_LABEL_MAX_WORD_PX) + extra + 2) + "px)";
  }

  function setMatrixLabelHeight(ta) {
    ta.style.height = "auto";
    const h = ta.scrollHeight;
    if (h > 0) {
      const cs = getComputedStyle(ta);
      ta.style.height = Math.ceil(h + parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth)) + "px";
    } else {
      ta.style.height = "";
    }
  }

  function autogrowMatrixLabels(bodyEl, changedTa) {
    const all = bodyEl.querySelectorAll(".sjs-ed-autogrow");
    if (changedTa) setMatrixLabelMinWidth(changedTa);
    else all.forEach(setMatrixLabelMinWidth);
    // Widths may shift for every column, so re-measure all heights afterwards.
    all.forEach(setMatrixLabelHeight);
  }

  function initMatrixLabelAutogrow(bodyEl) {
    const all = bodyEl.querySelectorAll(".sjs-ed-autogrow");
    if (all.length === 0) return;
    all.forEach(function (ta) {
      // SurveyJS item texts are single-line: Enter leaves the field.
      ta.addEventListener("keydown", function (ev) {
        if (ev.key === "Enter") {
          ev.preventDefault();
          ta.blur();
        }
      });
    });
    autogrowMatrixLabels(bodyEl);
    const table = bodyEl.querySelector(".sjs-ed-matrix-table");
    if (table && typeof ResizeObserver === "function") {
      let lastWidth = -1;
      new ResizeObserver(function (entries) {
        const w = Math.round(entries[0].contentRect.width);
        if (w === lastWidth) return;
        lastWidth = w;
        bodyEl.querySelectorAll(".sjs-ed-autogrow").forEach(setMatrixLabelHeight);
      }).observe(table);
    }
  }

  function isDescendantOrSelf(containerObj, candidateName) {
    if (!containerObj) return false;
    if (containerObj.name === candidateName) return true;
    const owner = Schema.findElementByName(State.getSurvey(), candidateName);
    if (!owner) return false;
    let found = false;
    Schema.walkElements([owner], function (child) {
      if (child === containerObj || (containerObj.parentQuestion && child === containerObj.parentQuestion)) {
        found = true;
      }
    });
    return found;
  }

  function resolveContainerByDescriptor(survey, containerKind, containerName) {
    if (containerKind === "page") {
      return survey.getPageByName(containerName);
    }
    const el = Schema.findElementByName(survey, containerName);
    if (!el) return null;
    if (containerKind === "panel" && el.isPanel) return el;
    if (containerKind === "paneldynamic" && el.getType() === "paneldynamic") return el.template;
    return null;
  }

  function handleDropOnContainer(ev, containerKind, containerName, targetIndex) {
    ev.preventDefault();
    ev.stopPropagation();
    const survey = State.getSurvey();
    const targetContainer = resolveContainerByDescriptor(survey, containerKind, containerName);
    if (!targetContainer) return;

    let payload = "";
    if (ev.dataTransfer) {
      try {
        payload = ev.dataTransfer.getData("text/plain") || "";
      } catch (e) {}
    }
    const tbType = payload.indexOf("toolbox:") === 0 ? payload.slice(8) : SurveyEditor.Toolbox.getDraggingType();
    const moveName = payload.indexOf("move:") === 0 ? payload.slice(5) : dragElementName;

    if (tbType) {
      const newEl = Schema.createElement(tbType, survey);
      if (!newEl) return;
      if (typeof targetIndex === "number" && targetIndex >= 0) {
        targetContainer.addElement(newEl, targetIndex);
      } else {
        targetContainer.addElement(newEl);
      }
      SurveyEditor.Toolbox.clearDraggingType();
      State.selectTarget({ kind: "element", name: newEl.name });
      State.commitChange("Add " + Schema.getTypeLabel(tbType));
      return;
    }

    if (moveName) {
      dragElementName = null;
      const el = Schema.findElementByName(survey, moveName);
      if (!el || el.getType() === "page") return;
      if (isDescendantOrSelf(targetContainer, moveName) || containerName === moveName) return;

      const parentInfo = Schema.getParentContainer(survey, el);
      if (!parentInfo) return;

      let adjustedIndex = typeof targetIndex === "number" ? targetIndex : (targetContainer.elements || []).length;
      if (parentInfo.container === targetContainer && parentInfo.index < adjustedIndex) {
        adjustedIndex--;
      }
      parentInfo.container.removeElement(el);
      targetContainer.addElement(el, Math.max(0, adjustedIndex));
      State.selectTarget({ kind: "element", name: el.name });
      State.commitChange("Move " + el.name);
    }
  }

  function renderChoiceBody(el) {
    const type = el.getType();
    const choices = el.choices || [];
    let html = '<div class="sjs-ed-q-body sjs-ed-choices-body">';

    if (type === "imagepicker") {
      html += '<div class="sjs-ed-imgpicker-grid">';
      choices.forEach(function (ch, idx) {
        const val = ch.value !== undefined ? String(ch.value) : "";
        const txt = Schema.getItemExplicitText(ch);
        const imgUrl = ch.imageLink || "";
        html += '<div class="sjs-ed-imgpicker-card" data-choice-idx="' + idx + '">';
        html += '<div class="sjs-ed-imgpicker-thumb">';
        if (imgUrl) {
          html += '<img src="' + Schema.escapeHtml(imgUrl) + '" alt="' + Schema.escapeHtml(txt || val) + '">';
        } else {
          html += '<span>No Image</span>';
        }
        html += "</div>";
        html += '<input type="text" class="sjs-ed-inline-field sjs-ed-choice-text" placeholder="' + Schema.escapeHtml(val) + '" value="' + Schema.escapeHtml(txt) + '" title="Display text (empty: value is shown)">';
        html += '<input type="text" class="sjs-ed-inline-field sjs-ed-mono-sm sjs-ed-choice-val" placeholder="value" value="' + Schema.escapeHtml(val) + '">';
        html += '<div class="sjs-ed-imgpicker-actions">';
        html += '<input type="text" class="sjs-ed-inline-field sjs-ed-choice-img" placeholder="Image URL or Base64..." value="' + Schema.escapeHtml(imgUrl) + '">';
        html += '<button type="button" class="sjs-ed-icon-btn sjs-ed-choice-del" title="Remove">' + Icons.ui("trash") + "</button>";
        html += "</div>";
        html += "</div>";
      });
      html += "</div>";
    } else {
      function getChoiceIndicator(idx) {
        if (type === "checkbox") return '<span class="sjs-ed-ind-check"></span>';
        if (type === "dropdown" || type === "tagbox") return '<span class="sjs-ed-ind-num">' + (idx + 1) + ".</span>";
        if (type === "ranking") return '<span class="sjs-ed-ind-rank">::</span>';
        if (type === "buttongroup") return '<span class="sjs-ed-ind-btn">[ ]</span>';
        return '<span class="sjs-ed-ind-radio"></span>';
      }
      if (choices.length > 0) {
        html += '<div class="sjs-ed-choice-row sjs-ed-item-head" aria-hidden="true">';
        html += '<span class="sjs-ed-item-head-ind">' + getChoiceIndicator(0) + "</span>";
        html += '<span class="sjs-ed-item-head-txt">Display text</span>';
        html += '<span class="sjs-ed-item-head-val">Value</span>';
        html += '<span class="sjs-ed-item-head-btn"></span>';
        html += "</div>";
      }
      choices.forEach(function (ch, idx) {
        const val = ch.value !== undefined ? String(ch.value) : "";
        const txt = Schema.getItemExplicitText(ch);
        const indicator = getChoiceIndicator(idx);

        html += '<div class="sjs-ed-choice-row" data-choice-idx="' + idx + '">';
        html += indicator;
        html += '<input type="text" class="sjs-ed-inline-field sjs-ed-choice-text" value="' + Schema.escapeHtml(txt) + '" placeholder="' + Schema.escapeHtml(val) + '" title="Display text (empty: value is shown)">';
        html += '<input type="text" class="sjs-ed-inline-field sjs-ed-mono-sm sjs-ed-choice-val" value="' + Schema.escapeHtml(val) + '" placeholder="value" title="Stored JSON value">';
        html += '<button type="button" class="sjs-ed-icon-btn sjs-ed-choice-del" title="Delete choice">' + Icons.ui("trash") + "</button>";
        html += "</div>";
      });
    }

    html += '<div class="sjs-ed-inline-actions">';
    html += '<button type="button" class="sjs-ed-btn-xs sjs-ed-add-choice">' + Icons.ui("plus") + " Add Choice</button>";
    html += '<button type="button" class="sjs-ed-btn-xs sjs-ed-fast-choices">Fast Entry</button>';
    if (type === "radiogroup" || type === "checkbox" || type === "dropdown" || type === "tagbox") {
      html +=
        '<label class="sjs-ed-mini-chk"><input type="checkbox" class="sjs-ed-quick-prop" data-qprop="showOtherItem"' +
        (el.showOtherItem ? " checked" : "") +
        "> Other</label>";
      html +=
        '<label class="sjs-ed-mini-chk"><input type="checkbox" class="sjs-ed-quick-prop" data-qprop="showNoneItem"' +
        (el.showNoneItem ? " checked" : "") +
        "> None</label>";
    }
    if (type === "checkbox") {
      html +=
        '<label class="sjs-ed-mini-chk"><input type="checkbox" class="sjs-ed-quick-prop" data-qprop="showSelectAllItem"' +
        (el.showSelectAllItem ? " checked" : "") +
        "> Select All</label>";
    }
    html += "</div></div>";
    return html;
  }

  function renderMatrixBody(el) {
    const type = el.getType();
    const cols = el.columns || [];
    const rows = el.rows || [];
    let html = '<div class="sjs-ed-q-body sjs-ed-matrix-body">';
    html += '<div class="sjs-ed-matrix-frame"><div class="sjs-ed-matrix-scroll"><table class="sjs-ed-matrix-table"><thead><tr><th class="sjs-ed-matrix-corner">';
    if (type !== "matrixdynamic") html += "Rows \\ Columns";
    else html += "Dynamic Rows";
    html += "</th>";

    cols.forEach(function (col, cIdx) {
      if (type === "matrix") {
        const colNum = String(cIdx + 1);
        const colVal = col.value !== undefined && col.value !== null ? String(col.value) : "";
        const txt = Schema.getItemExplicitText(col);
        html += '<th class="sjs-ed-mcol-th" data-mcol-idx="' + cIdx + '">';
        html += '<div class="sjs-ed-mhead-cell">';
        html +=
          '<textarea rows="1" spellcheck="false" class="sjs-ed-inline-field sjs-ed-autogrow sjs-ed-mcol-text" placeholder="' +
          Schema.escapeHtml(colVal) +
          '" title="Column ' +
          colNum +
          ' text (empty: value &quot;' +
          Schema.escapeHtml(colVal) +
          '&quot; is shown)" aria-label="Column ' +
          colNum +
          ' text">' +
          Schema.escapeHtml(txt) +
          "</textarea>";
        html += '<button type="button" class="sjs-ed-icon-btn sjs-ed-mcol-del" title="Remove column">' + Icons.ui("close") + "</button>";
        html += "</div></th>";
      } else {
        const cTitle = getLocText(col, "title") || col.name;
        html += '<th data-mcol-name="' + Schema.escapeHtml(col.name) + '">';
        html += '<div class="sjs-ed-mhead-cell">';
        html +=
          '<button type="button" class="sjs-ed-mcol-select" data-col-name="' +
          Schema.escapeHtml(col.name) +
          '" title="Click to configure column properties">' +
          Schema.escapeHtml(cTitle) +
          ' <span class="sjs-ed-mcol-type">(' +
          Schema.escapeHtml(col.cellType || "default") +
          ")</span></button>";
        html += '<button type="button" class="sjs-ed-icon-btn sjs-ed-mdcol-del" data-col-name="' + Schema.escapeHtml(col.name) + '" title="Remove column">' + Icons.ui("close") + "</button>";
        html += "</div></th>";
      }
    });
    html += "</tr></thead><tbody>";

    if (type === "matrixdynamic") {
      html += "<tr><td class=\"sjs-ed-m-dyn-label\">Row 1 (template)</td>";
      cols.forEach(function (col) {
        html += '<td><span class="sjs-ed-cell-mock">' + Schema.escapeHtml(col.cellType === "default" ? el.cellType || "dropdown" : col.cellType) + "</span></td>";
      });
      html += "</tr>";
    } else {
      rows.forEach(function (r, rIdx) {
        const rVal = r.value !== undefined && r.value !== null ? String(r.value) : "";
        const rTxt = Schema.getItemExplicitText(r);
        html += '<tr data-mrow-idx="' + rIdx + '"><td class="sjs-ed-mrow-td"><div class="sjs-ed-mrow-cell">';
        html +=
          '<textarea rows="1" spellcheck="false" class="sjs-ed-inline-field sjs-ed-autogrow sjs-ed-mrow-text" placeholder="' +
          Schema.escapeHtml(rVal) +
          '" title="Row ' +
          (rIdx + 1) +
          ' text (empty: value &quot;' +
          Schema.escapeHtml(rVal) +
          '&quot; is shown)" aria-label="Row ' +
          (rIdx + 1) +
          ' text">' +
          Schema.escapeHtml(rTxt) +
          "</textarea>";
        html += '<button type="button" class="sjs-ed-icon-btn sjs-ed-mrow-del" title="Remove row">' + Icons.ui("close") + "</button>";
        html += "</div></td>";
        cols.forEach(function (col) {
          if (type === "matrix") {
            const indCls = el.cellType === "checkbox" ? "sjs-ed-ind-check" : "sjs-ed-ind-radio";
            html += '<td class="sjs-ed-mcell-td"><span class="' + indCls + '"></span></td>';
          } else {
            html += '<td><span class="sjs-ed-cell-mock">' + Schema.escapeHtml(col.cellType === "default" ? el.cellType || "dropdown" : col.cellType) + "</span></td>";
          }
        });
        html += "</tr>";
      });
    }

    html += "</tbody></table></div></div>";
    html += '<div class="sjs-ed-inline-actions">';
    html += '<button type="button" class="sjs-ed-btn-xs sjs-ed-add-mcol">' + Icons.ui("plus") + " Add Column</button>";
    if (type !== "matrixdynamic") {
      html += '<button type="button" class="sjs-ed-btn-xs sjs-ed-add-mrow">' + Icons.ui("plus") + " Add Row</button>";
    }
    html +=
      '<span class="sjs-ed-matrix-meta">' +
      cols.length +
      (cols.length === 1 ? " column" : " columns") +
      (type !== "matrixdynamic" ? " · " + rows.length + (rows.length === 1 ? " row" : " rows") : "") +
      "</span>";
    html += "</div></div>";
    return html;
  }

  function renderMultipleTextBody(el) {
    const items = el.items || [];
    let html = '<div class="sjs-ed-q-body sjs-ed-mt-body">';
    items.forEach(function (it, idx) {
      const lbl = Schema.getItemExplicitText(it, "title");
      html += '<div class="sjs-ed-mt-row" data-mt-idx="' + idx + '">';
      html += '<input type="text" class="sjs-ed-inline-field sjs-ed-mt-title" value="' + Schema.escapeHtml(lbl) + '" placeholder="' + Schema.escapeHtml(it.name) + '" title="Title (empty: name is shown)">';
      html += '<span class="sjs-ed-mock-input sjs-ed-mt-mock">' + Schema.escapeHtml(it.placeholder || it.inputType || "text") + "</span>";
      html += '<button type="button" class="sjs-ed-btn-xs sjs-ed-mt-config" data-mt-name="' + Schema.escapeHtml(it.name) + '">Props</button>';
      html += '<button type="button" class="sjs-ed-icon-btn sjs-ed-mt-del" title="Remove item">' + Icons.ui("trash") + "</button>";
      html += "</div>";
    });
    html += '<div class="sjs-ed-inline-actions"><button type="button" class="sjs-ed-btn-xs sjs-ed-add-mt">' + Icons.ui("plus") + " Add Text Item</button></div>";
    html += "</div>";
    return html;
  }

  function renderSimpleQuestionBody(el) {
    const type = el.getType();
    if (["radiogroup", "checkbox", "dropdown", "tagbox", "buttongroup", "ranking", "imagepicker"].indexOf(type) !== -1) {
      return renderChoiceBody(el);
    }
    if (type === "matrix" || type === "matrixdropdown" || type === "matrixdynamic") {
      return renderMatrixBody(el);
    }
    if (type === "multipletext") {
      return renderMultipleTextBody(el);
    }

    let html = '<div class="sjs-ed-q-body">';
    if (type === "text") {
      html +=
        '<div class="sjs-ed-mock-input">' +
        Schema.escapeHtml(el.placeholder || "Single-line text (" + (el.inputType || "text") + (el.maskType && el.maskType !== "none" ? ", mask: " + el.maskType : "") + ")") +
        "</div>";
    } else if (type === "comment") {
      html += '<div class="sjs-ed-mock-textarea">' + Schema.escapeHtml(el.placeholder || "Multi-line comment input (" + (el.rows || 4) + " rows)") + "</div>";
    } else if (type === "boolean") {
      html +=
        '<div class="sjs-ed-mock-boolean"><span class="sjs-ed-bool-pill">' +
        Schema.escapeHtml(getLocText(el, "labelFalse") || "No") +
        '</span><span class="sjs-ed-bool-track"><span></span></span><span class="sjs-ed-bool-pill">' +
        Schema.escapeHtml(getLocText(el, "labelTrue") || "Yes") +
        "</span></div>";
    } else if (type === "rating") {
      const min = el.rateMin !== undefined ? el.rateMin : 1;
      const max = el.rateMax !== undefined ? el.rateMax : 5;
      const step = el.rateStep && el.rateStep > 0 ? el.rateStep : 1;
      const rateType = el.rateType || "labels";
      const mode = getRatingLabelMode(el);

      const rateItems = el.rateValues && el.rateValues.length > 0
        ? el.rateValues.map(function (v) {
            const rawTxt = getLocText(v, "text");
            const label = rawTxt && rawTxt.trim() !== "" && rawTxt !== String(v.value) ? rawTxt : "";
            return { value: v.value, label: label };
          })
        : [];
      if (rateItems.length === 0) {
        for (let v = min; v <= max && rateItems.length < 51; v += step) {
          rateItems.push({ value: v, label: "" });
        }
      }
      const midIdx = getRateMidIdx(rateItems.length);

      function getChipGlyph(v) {
        return rateType === "stars" ? "★" : rateType === "smileys" ? "☺" : String(v);
      }

      if (mode === "external") {
        const minDesc = getLocText(el, "minRateDescription");
        const maxDesc = getLocText(el, "maxRateDescription");
        html += '<div class="sjs-ed-rating-widget is-external">';
        if (midIdx !== -1) {
          const mid = rateItems[midIdx];
          html +=
            '<input type="text" size="1" class="sjs-ed-inline-field sjs-ed-rate-desc-input sjs-ed-rate-neutral-input sjs-ed-rate-item-input" data-rate-idx="' +
            midIdx +
            '" value="' +
            Schema.escapeHtml(mid.label) +
            '" placeholder="Neutral..." aria-label="Neutral label" title="Neutral label (rateValues[' + midIdx + '].text, stored value: ' + Schema.escapeHtml(mid.value) + ')">';
        }
        html +=
          '<input type="text" size="1" class="sjs-ed-inline-field sjs-ed-rate-desc-input sjs-ed-rate-min-input" value="' +
          Schema.escapeHtml(minDesc) +
          '" placeholder="Min label..." aria-label="Minimum label" title="minRateDescription">';
        html += '<div class="sjs-ed-rating-scale">';
        rateItems.forEach(function (item, i) {
          const hidden = item.label !== "" && i !== midIdx;
          html +=
            '<span class="sjs-ed-rate-chip' + (i === midIdx ? " is-middle" : "") + (hidden ? " has-hidden-label" : "") + '" title="' +
            Schema.escapeHtml(
              "Stored value: " + item.value + (hidden ? ' — has a button label ("' + item.label + '") that only shows in Internal mode' : "")
            ) +
            '">' +
            Schema.escapeHtml(getChipGlyph(item.value)) +
            "</span>";
        });
        html += "</div>";
        html +=
          '<input type="text" size="1" class="sjs-ed-inline-field sjs-ed-rate-desc-input sjs-ed-rate-max-input" value="' +
          Schema.escapeHtml(maxDesc) +
          '" placeholder="Max label..." aria-label="Maximum label" title="maxRateDescription">';
        html += "</div>";
      } else {
        html += '<div class="sjs-ed-rating-widget is-internal"><div class="sjs-ed-rating-scale">';
        rateItems.forEach(function (item, i) {
          const glyph = getChipGlyph(item.value);
          html +=
            '<input type="text" class="sjs-ed-rate-btn-input sjs-ed-rate-item-input' + (item.label !== "" ? " has-label" : "") +
            '" data-rate-idx="' + i + '" value="' + Schema.escapeHtml(item.label) +
            '" placeholder="' + Schema.escapeHtml(glyph) + '"' +
            ' aria-label="Button label for value ' + Schema.escapeHtml(item.value) + '" title="Button label (stored value: ' + Schema.escapeHtml(item.value) + ')">';
        });
        html += "</div></div>";
      }
    } else if (type === "slider") {
      html +=
        '<div class="sjs-ed-mock-slider"><span>' +
        Schema.escapeHtml(el.min !== undefined ? el.min : 0) +
        '</span><div class="sjs-ed-slider-track"><div class="sjs-ed-slider-thumb"></div></div><span>' +
        Schema.escapeHtml(el.max !== undefined ? el.max : 100) +
        "</span></div>";
    } else if (type === "html") {
      html += '<div class="sjs-ed-mock-html">' + (getLocText(el, "html") || "<em>Empty HTML block</em>") + "</div>";
    } else if (type === "image") {
      if (el.imageLink) {
        html += '<div class="sjs-ed-mock-img"><img src="' + Schema.escapeHtml(el.imageLink) + '" alt="' + Schema.escapeHtml(el.altText || "") + '"></div>';
      } else {
        html += '<div class="sjs-ed-mock-placeholder">Set <code>imageLink</code> URL or upload Base64 image in Property Grid</div>';
      }
    } else if (type === "expression") {
      html +=
        '<div class="sjs-ed-mock-expr"><code>' +
        Schema.escapeHtml(el.expression || "Click Magic Wand or enter formula expression...") +
        "</code></div>";
    } else if (type === "file") {
      html +=
        '<div class="sjs-ed-mock-file">' +
        Icons.forType("file") +
        " Drop or choose file" +
        (el.allowMultiple ? " (multiple)" : "") +
        (el.acceptedTypes ? " · " + Schema.escapeHtml(el.acceptedTypes) : "") +
        "</div>";
    } else if (type === "signaturepad") {
      html += '<div class="sjs-ed-mock-sig"><span>Sign here (Canvas ' + (el.signatureWidth || 300) + "×" + (el.signatureHeight || 200) + ")</span></div>";
    } else if (type === "filter") {
      html += '<div class="sjs-ed-mock-placeholder">Filter builder (source: ' + Schema.escapeHtml(el.source || "unset") + ")</div>";
    } else {
      html += '<div class="sjs-ed-mock-placeholder">Element type: ' + Schema.escapeHtml(type) + "</div>";
    }
    html += "</div>";
    return html;
  }

  function renderStatusBadges(el) {
    const badges = [];
    const type = el.getType ? el.getType() : "text";
    const editorMode = State.getEditorMode();
    const mappedXrTarget = editorMode === "xrtoolkit" && Schema.getXrMappedType ? Schema.getXrMappedType(type) : null;
    if (mappedXrTarget) {
      badges.push('<span class="sjs-ed-badge xr-info">ℹ XRQT: interpreted as ' + Schema.escapeHtml(mappedXrTarget) + "</span>");
    } else if (!Schema.isElementSupportedInMode(type, editorMode)) {
      const xrMsg = Schema.isElementPhase4InXr && Schema.isElementPhase4InXr(type)
        ? "⚠ Phase 4 / No VR-UI yet (" + Schema.escapeHtml(type) + ")"
        : "⚠ Unsupported in XRToolkit (" + Schema.escapeHtml(type) + ")";
      badges.push('<span class="sjs-ed-badge xr-warn">' + xrMsg + "</span>");
    } else if (editorMode === "xrtoolkit" && Schema.getXrElementNote) {
      const xrNote = Schema.getXrElementNote(type);
      if (xrNote) {
        badges.push('<span class="sjs-ed-badge xr-note">ℹ ' + Schema.escapeHtml(xrNote) + "</span>");
      }
    }
    if (el.visible === false) badges.push('<span class="sjs-ed-badge warn">Hidden</span>');
    if (el.readOnly) badges.push('<span class="sjs-ed-badge">Read-Only</span>');
    if (el.visibleIf) badges.push('<span class="sjs-ed-badge logic">visibleIf</span>');
    if (el.enableIf) badges.push('<span class="sjs-ed-badge logic">enableIf</span>');
    if (el.requiredIf) badges.push('<span class="sjs-ed-badge logic">requiredIf</span>');
    if (el.validators && el.validators.length > 0) badges.push('<span class="sjs-ed-badge">Validators: ' + el.validators.length + "</span>");
    if (el.maskType && el.maskType !== "none") badges.push('<span class="sjs-ed-badge">Mask: ' + Schema.escapeHtml(el.maskType) + "</span>");
    return badges.length ? '<div class="sjs-ed-el-badges">' + badges.join("") + "</div>" : "";
  }

  function renderElementCard(el, index, totalCount, containerKind, containerName) {
    const type = el.getType ? el.getType() : "text";
    const editorMode = State.getEditorMode();
    const mappedXrTarget = editorMode === "xrtoolkit" && Schema.getXrMappedType ? Schema.getXrMappedType(type) : null;
    const isMappedXr = Boolean(mappedXrTarget);
    const isUnsupportedXr = !Schema.isElementSupportedInMode(type, editorMode) && !isMappedXr;
    const selectedDesc = State.getSelectedDescriptor();
    const isSelected =
      selectedDesc &&
      ((selectedDesc.kind === "element" && selectedDesc.name === el.name) ||
        ((selectedDesc.kind === "matrixcolumn" || selectedDesc.kind === "multipletextitem") && selectedDesc.ownerName === el.name));
    const isContainer = el.isPanel || type === "paneldynamic";
    const isConvertible = !isContainer && Schema.CONVERTIBLE_TYPES.indexOf(type) !== -1;

    let html =
      '<div class="sjs-ed-el-card ' +
      (isSelected ? "selected " : "") +
      (isContainer ? "is-container " : "") +
      (isUnsupportedXr ? "xr-unsupported " : "") +
      (isMappedXr ? "xr-mapped " : "") +
      '" data-el-name="' +
      Schema.escapeHtml(el.name) +
      '" data-parent-kind="' +
      Schema.escapeHtml(containerKind) +
      '" data-parent-name="' +
      Schema.escapeHtml(containerName) +
      '" data-el-index="' +
      index +
      '">';

    html += '<div class="sjs-ed-el-top">';
    html += '<div class="sjs-ed-el-identity">';
    html += '<span class="sjs-ed-drag-handle" title="Drag to reorder">' + Icons.ui("drag") + "</span>";
    html += '<span class="sjs-ed-type-pill">' + Icons.forType(type) + "<span>" + Schema.escapeHtml(Schema.getTypeShortLabel(type)) + "</span></span>";
    html +=
      '<input type="text" class="sjs-ed-el-name-input" value="' +
      Schema.escapeHtml(el.name) +
      '" title="JSON question name (unique identifier)" aria-label="Question JSON name">';
    html += "</div>";

    html += '<div class="sjs-ed-adorners">';
    if (type === "rating") {
      const rateMode = getRatingLabelMode(el);
      html +=
        '<div class="sjs-ed-rate-mode-toggle" role="group" aria-label="Rating label layout" title="Rating label layout">' +
        '<button type="button" class="sjs-ed-rate-mode-btn' + (rateMode === "external" ? " active" : "") + '" data-rate-mode="external" title="External Labels: Min / Max left and right of the scale, Neutral above the middle (minRateDescription, rateValues[mid].text, maxRateDescription)">External Labels</button>' +
        '<button type="button" class="sjs-ed-rate-mode-btn' + (rateMode === "internal" ? " active" : "") + '" data-rate-mode="internal" title="Internal Labels: labels directly on the buttons (rateValues[].text)">Internal Labels</button>' +
        "</div>";
    }
    if (isConvertible) {
      const convTypes = Schema.getConvertibleTypesForMode(type, editorMode);
      html += '<select class="sjs-ed-adorner-select sjs-ed-convert-sel" title="Convert question type">';
      convTypes.forEach(function (t) {
        const tMapped = editorMode === "xrtoolkit" && Schema.getXrMappedType ? Schema.getXrMappedType(t) : null;
        const suffix = tMapped
          ? " (→ " + tMapped + ")"
          : editorMode === "xrtoolkit" && !Schema.isElementSupportedInMode(t, editorMode)
          ? " (unsupported)"
          : "";
        html += '<option value="' + t + '"' + (t === type ? " selected" : "") + ">" + Schema.escapeHtml(Schema.getTypeShortLabel(t) + suffix) + "</option>";
      });
      html += "</select>";
    }
    if (!el.isPanel && type !== "html" && type !== "image" && type !== "expression" && type !== "filter") {
      html +=
        '<button type="button" class="sjs-ed-adorner-btn sjs-ed-req-btn ' +
        (el.isRequired ? "active" : "") +
        '" title="Toggle Required">*</button>';
    }
    html += '<button type="button" class="sjs-ed-adorner-btn sjs-ed-logic-btn" title="Edit visibility condition (visibleIf)">' + Icons.ui("wand") + "</button>";
    html += '<button type="button" class="sjs-ed-adorner-btn sjs-ed-move-up"' + (index === 0 ? " disabled" : "") + ' title="Move Up">' + Icons.ui("up") + "</button>";
    html += '<button type="button" class="sjs-ed-adorner-btn sjs-ed-move-down"' + (index >= totalCount - 1 ? " disabled" : "") + ' title="Move Down">' + Icons.ui("down") + "</button>";
    html += '<button type="button" class="sjs-ed-adorner-btn sjs-ed-dup-btn" title="Duplicate">' + Icons.ui("copy") + "</button>";
    html += '<button type="button" class="sjs-ed-adorner-btn danger sjs-ed-del-btn" title="Delete">' + Icons.ui("trash") + "</button>";
    html += "</div></div>";

    if (type !== "html" && type !== "image") {
      const titleVal = getLocText(el, "title");
      const descVal = getLocText(el, "description");
      html += '<div class="sjs-ed-el-titles">';
      html +=
        '<input type="text" class="sjs-ed-el-title-input" value="' +
        Schema.escapeHtml(titleVal) +
        '" placeholder="' +
        Schema.escapeHtml(el.name + " title...") +
        '">';
      html +=
        '<input type="text" class="sjs-ed-el-desc-input" value="' +
        Schema.escapeHtml(descVal) +
        '" placeholder="Optional description...">';
      html += "</div>";
    }

    html += renderStatusBadges(el);

    if (el.isPanel) {
      html += '<div class="sjs-ed-nested-zone">';
      html += renderElementsDropzone(el.elements || [], "panel", el.name, "Drop elements into Panel or click Add");
      html += '<button type="button" class="sjs-ed-btn-xs sjs-ed-add-inner" data-inner-kind="panel" data-inner-name="' + Schema.escapeHtml(el.name) + '">' + Icons.ui("plus") + " Add Question to Panel</button>";
      html += "</div>";
    } else if (type === "paneldynamic") {
      html += '<div class="sjs-ed-nested-zone is-dynamic">';
      html += '<div class="sjs-ed-nested-lbl">Dynamic Panel Template Elements (repeated per entry)</div>';
      html += renderElementsDropzone(el.templateElements || [], "paneldynamic", el.name, "Drop template questions here");
      html += '<button type="button" class="sjs-ed-btn-xs sjs-ed-add-inner" data-inner-kind="paneldynamic" data-inner-name="' + Schema.escapeHtml(el.name) + '">' + Icons.ui("plus") + " Add Question to Template</button>";
      html += "</div>";
    } else {
      html += renderSimpleQuestionBody(el);
    }

    html += "</div>";
    return html;
  }

  function renderElementsDropzone(elements, containerKind, containerName, emptyText) {
    let html =
      '<div class="sjs-ed-dropzone" data-dz-kind="' +
      Schema.escapeHtml(containerKind) +
      '" data-dz-name="' +
      Schema.escapeHtml(containerName) +
      '">';
    if (!elements || elements.length === 0) {
      if (containerKind === "page") {
        const editorMode = State.getEditorMode();
        const quickPairs =
          editorMode === "xrtoolkit"
            ? [
                ["radiogroup", "Radio Group"],
                ["checkbox", "Checkboxes"],
                ["dropdown", "Dropdown"],
                ["rating", "Rating Scale"],
                ["matrix", "Matrix"],
                ["imagepicker", "Image Picker"],
                ["boolean", "Yes/No"],
                ["panel", "Panel"]
              ]
            : [
                ["text", "Single-Line Input"],
                ["radiogroup", "Radio Group"],
                ["checkbox", "Checkboxes"],
                ["dropdown", "Dropdown"],
                ["rating", "Rating Scale"],
                ["matrix", "Matrix"]
              ];
        html += '<div class="sjs-ed-empty-dz sjs-ed-empty-welcome" data-dz-index="0">';
        html += '<div class="sjs-ed-empty-title">' + Schema.escapeHtml(emptyText || "This page is empty — drag from the Toolbox or add a question:") + "</div>";
        html += '<div class="sjs-ed-empty-quick">';
        quickPairs.forEach(function (pair) {
          html +=
            '<button type="button" class="sjs-ed-btn-xs sjs-ed-quick-add-el" data-qa-kind="' +
            Schema.escapeHtml(containerKind) +
            '" data-qa-name="' +
            Schema.escapeHtml(containerName) +
            '" data-qa-type="' +
            pair[0] +
            '">' +
            Icons.ui("plus") +
            " " +
            pair[1] +
            "</button>";
        });
        html += '<button type="button" class="sjs-ed-btn-xs sjs-ed-quick-template">Load Sample Survey</button>';
        html += "</div></div>";
      } else {
        html +=
          '<div class="sjs-ed-empty-dz" data-dz-index="0">' +
          Schema.escapeHtml(emptyText || "Drag question from Toolbox or click a Toolbox item to add") +
          "</div>";
      }
    } else {
      elements.forEach(function (el, idx) {
        html += renderElementCard(el, idx, elements.length, containerKind, containerName);
      });
    }
    html += "</div>";
    return html;
  }

  function render() {
    if (!rootEl) return;
    const survey = State.getSurvey();
    const pages = survey.pages || [];
    const currentPageName = State.getCurrentPageName();
    const selectedDesc = State.getSelectedDescriptor();

    let html = '<div class="sjs-ed-designer-toolbar">';
    html += '<div class="sjs-ed-page-pills">';
    pages.forEach(function (pg, idx) {
      const isCur = pg.name === currentPageName;
      html +=
        '<button type="button" class="sjs-ed-page-pill ' +
        (isCur ? "active" : "") +
        '" data-page-nav="' +
        Schema.escapeHtml(pg.name) +
        '">' +
        Schema.escapeHtml(pg.title || pg.name || "Page " + (idx + 1)) +
        "</button>";
    });
    html += '<button type="button" class="sjs-ed-page-pill add-page" title="Add New Page">' + Icons.ui("plus") + " Add Page</button>";
    html += "</div>";

    html += '<div class="sjs-ed-view-mode">';
    html += '<button type="button" class="sjs-ed-btn-xs ' + (pageViewMode === "all" ? "active" : "") + '" data-pvm="all">All Pages</button>';
    html += '<button type="button" class="sjs-ed-btn-xs ' + (pageViewMode === "single" ? "active" : "") + '" data-pvm="single">Active Page</button>';
    html += "</div>";
    html += "</div>";

    html += '<div class="sjs-ed-canvas-scroll">';

    const editorMode = State.getEditorMode();
    if (editorMode === "xrtoolkit") {
      const unsupported = Schema.findUnsupportedXrElements(survey);
      if (unsupported.length > 0) {
        html += '<div class="sjs-ed-xr-banner">';
        html += Icons.ui("warning");
        html +=
          '<div class="sjs-ed-xr-banner-text"><strong>XRToolkit Support Mode:</strong> ' +
          unsupported.length +
          " existing element(s) are not implemented in XRToolkit (<code>" +
          unsupported.slice(0, 4).map(function (u) { return Schema.escapeHtml(u.name + ": " + u.type); }).join(", ") +
          (unsupported.length > 4 ? ", ..." : "") +
          "</code>). Your JSON is untouched — convert them to an XRToolkit-supported type or switch to All Features.</div>";
        html += '<button type="button" class="sjs-ed-btn-xs sjs-ed-xr-switch-all">Show All Features</button>';
        html += "</div>";
      }
    }

    // Survey Header Card
    const surveySel = !selectedDesc || selectedDesc.kind === "survey";
    html += '<div class="sjs-ed-survey-card ' + (surveySel ? "selected" : "") + '" data-select-survey="1">';
    html += '<div class="sjs-ed-survey-card-row">';
    if (survey.logo) {
      html += '<img class="sjs-ed-survey-logo" src="' + Schema.escapeHtml(survey.logo) + '" alt="Survey Logo">';
    }
    html += '<div class="sjs-ed-survey-titles">';
    html +=
      '<input type="text" class="sjs-ed-survey-title-input" value="' +
      Schema.escapeHtml(getLocText(survey, "title")) +
      '" placeholder="Survey Title">';
    html +=
      '<input type="text" class="sjs-ed-survey-desc-input" value="' +
      Schema.escapeHtml(getLocText(survey, "description")) +
      '" placeholder="Optional survey description...">';
    html += "</div>";
    html += '<button type="button" class="sjs-ed-btn-xs sjs-ed-select-survey-props">' + Icons.ui("settings") + " Survey Settings</button>";
    html += "</div></div>";

    // Pages
    const visiblePages = pageViewMode === "single" ? pages.filter(function (p) { return p.name === currentPageName; }) : pages;
    visiblePages.forEach(function (page) {
      const pIdx = pages.indexOf(page);
      const isPgSel = selectedDesc && selectedDesc.kind === "page" && selectedDesc.name === page.name;
      html += '<div class="sjs-ed-page-card ' + (isPgSel ? "selected" : "") + '" data-page-card="' + Schema.escapeHtml(page.name) + '">';
      html += '<div class="sjs-ed-page-header">';
      html += '<div class="sjs-ed-page-title-wrap">';
      html += '<span class="sjs-ed-page-badge">' + Schema.escapeHtml(page.name) + "</span>";
      html +=
        '<input type="text" class="sjs-ed-page-title-input" value="' +
        Schema.escapeHtml(getLocText(page, "title")) +
        '" placeholder="Page ' +
        (pIdx + 1) +
        ' Title">';
      html += "</div>";
      html += '<div class="sjs-ed-adorners">';
      if (page.visibleIf) html += '<span class="sjs-ed-badge logic">visibleIf</span>';
      html += '<button type="button" class="sjs-ed-adorner-btn sjs-ed-pg-up"' + (pIdx === 0 ? " disabled" : "") + ' title="Move Page Up">' + Icons.ui("up") + "</button>";
      html += '<button type="button" class="sjs-ed-adorner-btn sjs-ed-pg-down"' + (pIdx >= pages.length - 1 ? " disabled" : "") + ' title="Move Page Down">' + Icons.ui("down") + "</button>";
      html += '<button type="button" class="sjs-ed-adorner-btn sjs-ed-pg-dup" title="Duplicate Page">' + Icons.ui("copy") + "</button>";
      html += '<button type="button" class="sjs-ed-adorner-btn danger sjs-ed-pg-del"' + (pages.length <= 1 ? " disabled" : "") + ' title="Delete Page">' + Icons.ui("trash") + "</button>";
      html += "</div></div>";

      html +=
        '<input type="text" class="sjs-ed-page-desc-input" value="' +
        Schema.escapeHtml(getLocText(page, "description")) +
        '" placeholder="Optional page description...">';

      html += renderElementsDropzone(page.elements || [], "page", page.name, "Drag a question here or click any item in the Toolbox");

      html += '<div class="sjs-ed-page-footer">';
      if (editorMode === "xrtoolkit") {
        html += '<button type="button" class="sjs-ed-btn sjs-ed-btn-secondary sjs-ed-btn-sm sjs-ed-pg-add-q" data-page-name="' + Schema.escapeHtml(page.name) + '">' + Icons.ui("plus") + " Add Rating Scale</button>";
        html += '<button type="button" class="sjs-ed-btn sjs-ed-btn-secondary sjs-ed-btn-sm sjs-ed-pg-add-matrix" data-page-name="' + Schema.escapeHtml(page.name) + '">' + Icons.ui("plus") + " Add Matrix</button>";
      } else {
        html += '<button type="button" class="sjs-ed-btn sjs-ed-btn-secondary sjs-ed-btn-sm sjs-ed-pg-add-q" data-page-name="' + Schema.escapeHtml(page.name) + '">' + Icons.ui("plus") + " Add Question</button>";
      }
      html += '<button type="button" class="sjs-ed-btn sjs-ed-btn-secondary sjs-ed-btn-sm sjs-ed-pg-add-panel" data-page-name="' + Schema.escapeHtml(page.name) + '">' + Icons.ui("plus") + " Add Panel</button>";
      html += "</div>";
      html += "</div>";
    });

    html += "</div>";

    const prevScroll = rootEl.querySelector(".sjs-ed-canvas-scroll")?.scrollTop || 0;
    rootEl.innerHTML = html;
    const scrollEl = rootEl.querySelector(".sjs-ed-canvas-scroll");
    if (scrollEl) scrollEl.scrollTop = prevScroll;

    bindEvents();
  }

  function bindEvents() {
    const survey = State.getSurvey();

    // Page navigation bar
    rootEl.querySelectorAll("[data-page-nav]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const name = btn.getAttribute("data-page-nav");
        State.setCurrentPageName(name);
        State.selectTarget({ kind: "page", name: name });
        const card = rootEl.querySelector('.sjs-ed-page-card[data-page-card="' + CSS.escape(name) + '"]');
        if (card && card.scrollIntoView) card.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });

    rootEl.querySelector(".add-page").addEventListener("click", function () {
      const name = Schema.generateUniqueName(survey, "page");
      const pg = survey.addNewPage(name);
      pg.title = "Page " + survey.pages.length;
      State.setCurrentPageName(pg.name);
      State.selectTarget({ kind: "page", name: pg.name });
      State.commitChange("Add Page");
    });

    rootEl.querySelectorAll("[data-pvm]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        pageViewMode = btn.getAttribute("data-pvm");
        render();
      });
    });

    // Survey Card
    const surveyCard = rootEl.querySelector("[data-select-survey]");
    surveyCard.addEventListener("click", function (ev) {
      if (ev.target.closest("input,textarea,select,button,label")) return;
      State.selectTarget({ kind: "survey" });
    });
    surveyCard.addEventListener("focusin", function (ev) {
      if (ev.target.closest(".sjs-ed-page-card,.sjs-ed-el-card")) return;
      updateSelectionClassesInPlace({ kind: "survey" });
      State.selectTarget({ kind: "survey" }, { fromDesignerFocus: true });
    });
    rootEl.querySelector(".sjs-ed-select-survey-props").addEventListener("click", function () {
      State.selectTarget({ kind: "survey" });
    });
    const surveyTitleIn = rootEl.querySelector(".sjs-ed-survey-title-input");
    surveyTitleIn.addEventListener("input", function () {
      setLocText(survey, "title", surveyTitleIn.value);
      State.scheduleDebouncedCommit("Edit Survey Title");
    });
    surveyTitleIn.addEventListener("blur", function () {
      State.flushDebouncedCommit();
    });
    const surveyDescIn = rootEl.querySelector(".sjs-ed-survey-desc-input");
    surveyDescIn.addEventListener("input", function () {
      setLocText(survey, "description", surveyDescIn.value);
      State.scheduleDebouncedCommit("Edit Survey Description");
    });
    surveyDescIn.addEventListener("blur", function () {
      State.flushDebouncedCommit();
    });

    rootEl.querySelectorAll(".sjs-ed-xr-switch-all").forEach(function (btn) {
      btn.addEventListener("click", function () {
        State.setEditorMode("all");
      });
    });

    // Empty page quick-add buttons
    rootEl.querySelectorAll(".sjs-ed-quick-add-el").forEach(function (btn) {
      btn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        const kind = btn.getAttribute("data-qa-kind");
        const name = btn.getAttribute("data-qa-name");
        const type = btn.getAttribute("data-qa-type");
        const container = resolveContainerByDescriptor(survey, kind, name);
        if (!container) return;
        const el = Schema.createElement(type, survey);
        if (!el) return;
        container.addElement(el);
        State.selectTarget({ kind: "element", name: el.name });
        State.commitChange("Add " + Schema.getTypeLabel(type));
      });
    });
    rootEl.querySelectorAll(".sjs-ed-quick-template").forEach(function (btn) {
      btn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        Modals.openNewSurveyModal();
      });
    });

    // Page Cards
    rootEl.querySelectorAll(".sjs-ed-page-card").forEach(function (pgCard) {
      const pgName = pgCard.getAttribute("data-page-card");
      const page = survey.getPageByName(pgName);
      if (!page) return;

      pgCard.addEventListener("click", function (ev) {
        if (ev.target.closest(".sjs-ed-el-card,input,textarea,button,select,label")) return;
        State.setCurrentPageName(pgName);
        State.selectTarget({ kind: "page", name: pgName });
      });
      pgCard.addEventListener("focusin", function (ev) {
        if (ev.target.closest(".sjs-ed-el-card")) return;
        updateSelectionClassesInPlace({ kind: "page", name: pgName });
        State.selectTarget({ kind: "page", name: pgName }, { fromDesignerFocus: true });
      });

      const pgTitle = pgCard.querySelector(".sjs-ed-page-title-input");
      pgTitle.addEventListener("input", function () {
        setLocText(page, "title", pgTitle.value);
        State.scheduleDebouncedCommit("Edit Page Title");
      });
      pgTitle.addEventListener("blur", function () { State.flushDebouncedCommit(); });

      const pgDesc = pgCard.querySelector(".sjs-ed-page-desc-input");
      pgDesc.addEventListener("input", function () {
        setLocText(page, "description", pgDesc.value);
        State.scheduleDebouncedCommit("Edit Page Description");
      });
      pgDesc.addEventListener("blur", function () { State.flushDebouncedCommit(); });

      pgCard.querySelector(".sjs-ed-pg-up").addEventListener("click", function () {
        const idx = survey.pages.indexOf(page);
        if (idx > 0) {
          const arr = survey.pages;
          arr.splice(idx, 1);
          arr.splice(idx - 1, 0, page);
          State.commitChange("Move Page Up");
        }
      });
      pgCard.querySelector(".sjs-ed-pg-down").addEventListener("click", function () {
        const idx = survey.pages.indexOf(page);
        if (idx >= 0 && idx < survey.pages.length - 1) {
          const arr = survey.pages;
          arr.splice(idx, 1);
          arr.splice(idx + 1, 0, page);
          State.commitChange("Move Page Down");
        }
      });
      pgCard.querySelector(".sjs-ed-pg-dup").addEventListener("click", function () {
        const json = page.toJSON();
        const newPgName = Schema.generateUniqueName(survey, "page");
        json.name = newPgName;
        // Rename inner elements uniquely
        function renameJsonElements(arr) {
          (arr || []).forEach(function (item) {
            item.name = Schema.generateUniqueName(survey, item.type === "panel" ? "panel" : "question");
            if (item.elements) renameJsonElements(item.elements);
            if (item.templateElements) renameJsonElements(item.templateElements);
          });
        }
        renameJsonElements(json.elements);
        const idx = survey.pages.indexOf(page);
        const created = survey.addNewPage(newPgName, idx + 1);
        new Survey.JsonObject().toObject(json, created);
        State.setCurrentPageName(created.name);
        State.selectTarget({ kind: "page", name: created.name });
        State.commitChange("Duplicate Page");
      });
      pgCard.querySelector(".sjs-ed-pg-del").addEventListener("click", function () {
        if (survey.pages.length <= 1) return;
        survey.removePage(page);
        State.setCurrentPageName(survey.pages[0].name);
        State.selectTarget({ kind: "page", name: survey.pages[0].name });
        State.commitChange("Delete Page");
      });
      pgCard.querySelector(".sjs-ed-pg-add-q").addEventListener("click", function () {
        const defaultType = State.getEditorMode() === "xrtoolkit" ? Schema.XRTOOLKIT_CONFIG.defaultQuestionType : "text";
        const q = Schema.createElement(defaultType, survey);
        page.addElement(q);
        State.setCurrentPageName(page.name);
        State.selectTarget({ kind: "element", name: q.name });
        State.commitChange("Add " + Schema.getTypeLabel(defaultType));
      });
      const addMatBtn = pgCard.querySelector(".sjs-ed-pg-add-matrix");
      if (addMatBtn) {
        addMatBtn.addEventListener("click", function () {
          const q = Schema.createElement("matrix", survey);
          page.addElement(q);
          State.setCurrentPageName(page.name);
          State.selectTarget({ kind: "element", name: q.name });
          State.commitChange("Add Single-Select Matrix");
        });
      }
      pgCard.querySelector(".sjs-ed-pg-add-panel").addEventListener("click", function () {
        const p = Schema.createElement("panel", survey);
        page.addElement(p);
        State.setCurrentPageName(page.name);
        State.selectTarget({ kind: "element", name: p.name });
        State.commitChange("Add Panel");
      });
    });

    // Inner Container quick-add buttons (Panel & Dynamic Panel)
    rootEl.querySelectorAll(".sjs-ed-add-inner").forEach(function (btn) {
      btn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        const kind = btn.getAttribute("data-inner-kind");
        const name = btn.getAttribute("data-inner-name");
        const container = resolveContainerByDescriptor(survey, kind, name);
        if (!container) return;
        const defaultType = State.getEditorMode() === "xrtoolkit" ? Schema.XRTOOLKIT_CONFIG.defaultQuestionType : "text";
        const q = Schema.createElement(defaultType, survey);
        container.addElement(q);
        State.selectTarget({ kind: "element", name: q.name });
        State.commitChange("Add " + Schema.getTypeLabel(defaultType) + " to " + name);
      });
    });

    // Dropzones (empty & populated)
    rootEl.querySelectorAll(".sjs-ed-dropzone").forEach(function (dz) {
      const dzKind = dz.getAttribute("data-dz-kind");
      const dzName = dz.getAttribute("data-dz-name");
      dz.addEventListener("dragover", function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        dz.classList.add("drag-over");
      });
      dz.addEventListener("dragleave", function (ev) {
        if (!dz.contains(ev.relatedTarget)) dz.classList.remove("drag-over");
      });
      dz.addEventListener("drop", function (ev) {
        dz.classList.remove("drag-over");
        handleDropOnContainer(ev, dzKind, dzName, undefined);
      });
    });

    // Element Cards
    rootEl.querySelectorAll(".sjs-ed-el-card").forEach(function (card) {
      const elName = card.getAttribute("data-el-name");
      const el = Schema.findElementByName(survey, elName);
      if (!el) return;
      const parentKind = card.getAttribute("data-parent-kind");
      const parentName = card.getAttribute("data-parent-name");
      const elIndex = Number(card.getAttribute("data-el-index"));

      card.addEventListener("click", function (ev) {
        if (ev.target.closest(".sjs-ed-el-card") !== card) return;
        if (ev.target.closest("input,textarea,button,select,label,.sjs-ed-mcol-select,.sjs-ed-mt-config")) return;
        State.selectTarget({ kind: "element", name: el.name });
      });
      card.addEventListener("focusin", function (ev) {
        if (ev.target.closest(".sjs-ed-el-card") !== card) return;
        updateSelectionClassesInPlace({ kind: "element", name: el.name });
        State.selectTarget({ kind: "element", name: el.name }, { fromDesignerFocus: true });
      });

      // Direct child selectors only (avoid stealing events from nested panel elements!)
      const directTop = card.firstElementChild;
      const dragHandle = directTop.querySelector(".sjs-ed-drag-handle");
      if (dragHandle) {
        dragHandle.addEventListener("mousedown", function (ev) {
          ev.stopPropagation();
          card.setAttribute("draggable", "true");
        });
        dragHandle.addEventListener("mouseup", function () {
          card.removeAttribute("draggable");
        });
      }

      card.addEventListener("dragstart", function (ev) {
        if (ev.target.closest(".sjs-ed-el-card") !== card) return;
        if (!card.hasAttribute("draggable") || ev.target.closest("input,select,textarea,button")) {
          ev.preventDefault();
          return;
        }
        ev.stopPropagation();
        dragElementName = el.name;
        if (ev.dataTransfer) {
          ev.dataTransfer.effectAllowed = "move";
          try {
            ev.dataTransfer.setData("text/plain", "move:" + el.name);
          } catch (e) {}
        }
        card.classList.add("dragging");
      });
      card.addEventListener("dragend", function () {
        dragElementName = null;
        card.removeAttribute("draggable");
        card.classList.remove("dragging");
        rootEl.querySelectorAll(".drop-before,.drop-after,.drag-over").forEach(function (n) {
          n.classList.remove("drop-before", "drop-after", "drag-over");
        });
      });
      card.addEventListener("dragover", function (ev) {
        if (ev.target.closest(".sjs-ed-dropzone") && ev.target.closest(".sjs-ed-dropzone").getAttribute("data-dz-name") === el.name) {
          return; // Inside nested panel dropzone
        }
        ev.preventDefault();
        ev.stopPropagation();
        const rect = card.getBoundingClientRect();
        const isTop = ev.clientY - rect.top < rect.height / 2;
        card.classList.toggle("drop-before", isTop);
        card.classList.toggle("drop-after", !isTop);
      });
      card.addEventListener("dragleave", function () {
        card.classList.remove("drop-before", "drop-after");
      });
      card.addEventListener("drop", function (ev) {
        if (ev.target.closest(".sjs-ed-dropzone") && ev.target.closest(".sjs-ed-dropzone").getAttribute("data-dz-name") === el.name) {
          return;
        }
        const rect = card.getBoundingClientRect();
        const isTop = ev.clientY - rect.top < rect.height / 2;
        card.classList.remove("drop-before", "drop-after");
        handleDropOnContainer(ev, parentKind, parentName, isTop ? elIndex : elIndex + 1);
      });

      const nameIn = directTop.querySelector(".sjs-ed-el-name-input");
      nameIn.addEventListener("change", function () {
        const nextName = nameIn.value.trim();
        if (!nextName || nextName === el.name) {
          nameIn.value = el.name;
          return;
        }
        const used = Schema.collectAllNames(survey);
        if (used.has(nextName)) {
          nameIn.value = el.name;
          nameIn.classList.add("invalid");
          setTimeout(function () { nameIn.classList.remove("invalid"); }, 1200);
          return;
        }
        if (ratingModeMemory.has(el.name)) {
          ratingModeMemory.set(nextName, ratingModeMemory.get(el.name));
          ratingModeMemory.delete(el.name);
        }
        el.name = nextName;
        State.selectTarget({ kind: "element", name: nextName });
        State.commitChange("Rename Element to " + nextName);
      });

      directTop.querySelectorAll("[data-rate-mode]").forEach(function (btn) {
        btn.addEventListener("click", function (ev) {
          ev.stopPropagation();
          State.flushDebouncedCommit();
          const target = btn.getAttribute("data-rate-mode");
          if (switchRatingLabelMode(el, target)) {
            State.commitChange(target === "external" ? "Rating: External Labels" : "Rating: Internal Labels");
          }
        });
      });

      const convertSel = directTop.querySelector(".sjs-ed-convert-sel");
      if (convertSel) {
        convertSel.addEventListener("change", function () {
          const converted = Schema.convertElementType(survey, el, convertSel.value);
          if (converted) {
            State.selectTarget({ kind: "element", name: converted.name });
            State.commitChange("Convert to " + Schema.getTypeLabel(convertSel.value));
          }
        });
      }

      const reqBtn = directTop.querySelector(".sjs-ed-req-btn");
      if (reqBtn) {
        reqBtn.addEventListener("click", function (ev) {
          ev.stopPropagation();
          el.isRequired = !el.isRequired;
          State.commitChange("Toggle Required");
        });
      }

      directTop.querySelector(".sjs-ed-logic-btn").addEventListener("click", function (ev) {
        ev.stopPropagation();
        Modals.openExpressionBuilder({
          title: "Visibility Condition (visibleIf) for " + el.name,
          value: el.visibleIf || "",
          onApply: function (expr) {
            el.visibleIf = expr;
            State.commitChange("Update visibleIf");
          }
        });
      });

      directTop.querySelector(".sjs-ed-move-up").addEventListener("click", function (ev) {
        ev.stopPropagation();
        const pInfo = Schema.getParentContainer(survey, el);
        if (pInfo && pInfo.index > 0) {
          pInfo.container.removeElement(el);
          pInfo.container.addElement(el, pInfo.index - 1);
          State.commitChange("Move Element Up");
        }
      });

      directTop.querySelector(".sjs-ed-move-down").addEventListener("click", function (ev) {
        ev.stopPropagation();
        const pInfo = Schema.getParentContainer(survey, el);
        if (pInfo && pInfo.index < pInfo.container.elements.length - 1) {
          pInfo.container.removeElement(el);
          pInfo.container.addElement(el, pInfo.index + 1);
          State.commitChange("Move Element Down");
        }
      });

      directTop.querySelector(".sjs-ed-dup-btn").addEventListener("click", function (ev) {
        ev.stopPropagation();
        const pInfo = Schema.getParentContainer(survey, el);
        if (!pInfo) return;
        const json = el.toJSON();
        const type = el.getType();
        delete json.type;
        const newName = Schema.generateUniqueName(survey, type === "panel" ? "panel" : "question");
        const clone = Schema.createElement(type, survey, newName);
        new Survey.JsonObject().toObject(json, clone);
        clone.name = newName;
        pInfo.container.addElement(clone, pInfo.index + 1);
        State.selectTarget({ kind: "element", name: clone.name });
        State.commitChange("Duplicate " + el.name);
      });

      directTop.querySelector(".sjs-ed-del-btn").addEventListener("click", function (ev) {
        ev.stopPropagation();
        const pInfo = Schema.getParentContainer(survey, el);
        if (!pInfo) return;
        pInfo.container.removeElement(el);
        const pg = Schema.getPageForElement(survey, pInfo.owner) || State.getCurrentPage();
        State.selectTarget(pg ? { kind: "page", name: pg.name } : { kind: "survey" });
        State.commitChange("Delete " + el.name);
      });

      const titleWrap = card.querySelector(":scope > .sjs-ed-el-titles");
      if (titleWrap) {
        const tIn = titleWrap.querySelector(".sjs-ed-el-title-input");
        const dIn = titleWrap.querySelector(".sjs-ed-el-desc-input");
        tIn.addEventListener("input", function () {
          setLocText(el, "title", tIn.value);
          State.scheduleDebouncedCommit("Edit Title");
        });
        tIn.addEventListener("blur", function () { State.flushDebouncedCommit(); });
        dIn.addEventListener("input", function () {
          setLocText(el, "description", dIn.value);
          State.scheduleDebouncedCommit("Edit Description");
        });
        dIn.addEventListener("blur", function () { State.flushDebouncedCommit(); });
      }

      // Bind inline body editors only on non-container question cards
      const bodyEl = card.querySelector(":scope > .sjs-ed-q-body");
      if (bodyEl) bindQuestionBodyEvents(bodyEl, el);
    });
  }

  function bindQuestionBodyEvents(bodyEl, el) {
    // Choices
    bodyEl.querySelectorAll("[data-choice-idx]").forEach(function (row) {
      const idx = Number(row.getAttribute("data-choice-idx"));
      const item = el.choices[idx];
      if (!item) return;

      const txtIn = row.querySelector(".sjs-ed-choice-text");
      const valIn = row.querySelector(".sjs-ed-choice-val");
      const imgIn = row.querySelector(".sjs-ed-choice-img");
      const delBtn = row.querySelector(".sjs-ed-choice-del");

      if (txtIn) {
        txtIn.addEventListener("input", function () {
          Schema.setItemExplicitText(item, txtIn.value);
          State.scheduleDebouncedCommit("Edit Choice");
        });
        txtIn.addEventListener("blur", function () { State.flushDebouncedCommit(); });
      }
      if (valIn) {
        valIn.addEventListener("input", function () {
          item.value = valIn.value;
          if (txtIn) txtIn.placeholder = valIn.value;
          State.scheduleDebouncedCommit("Edit Choice Value");
        });
        valIn.addEventListener("blur", function () { State.flushDebouncedCommit(); });
      }
      if (imgIn) {
        imgIn.addEventListener("change", function () {
          item.imageLink = imgIn.value.trim();
          State.commitChange("Update Choice Image");
        });
      }
      if (delBtn) {
        delBtn.addEventListener("click", function () {
          el.choices.splice(idx, 1);
          State.commitChange("Remove Choice");
        });
      }
    });

    const addChoiceBtn = bodyEl.querySelector(".sjs-ed-add-choice");
    if (addChoiceBtn) {
      addChoiceBtn.addEventListener("click", function () {
        if (el.getType() === "imagepicker") {
          const imgVal = Schema.getNextDefaultItemValue(el.choices, "Option");
          el.choices.push(
            Schema.createItemValue("imageitemvalue", {
              value: imgVal,
              imageLink: Schema.makePlaceholderImageDataUri(imgVal, "#6366f1")
            })
          );
        } else {
          el.choices.push(new Survey.ItemValue(Schema.getNextDefaultItemValue(el.choices, "Item")));
        }
        State.commitChange("Add Choice");
      });
    }

    const fastBtn = bodyEl.querySelector(".sjs-ed-fast-choices");
    if (fastBtn) {
      fastBtn.addEventListener("click", function () {
        Modals.openFastEntryModal(el.choices || [], function (parsed) {
          el.choices = parsed;
          State.commitChange("Bulk Edit Choices");
        });
      });
    }

    bodyEl.querySelectorAll(".sjs-ed-quick-prop").forEach(function (chk) {
      chk.addEventListener("change", function () {
        el[chk.getAttribute("data-qprop")] = chk.checked;
        State.commitChange("Update Option");
      });
    });

    // Rating Scale: External min / max labels
    const minRateIn = bodyEl.querySelector(".sjs-ed-rate-min-input");
    if (minRateIn) {
      minRateIn.addEventListener("input", function () {
        setLocText(el, "minRateDescription", minRateIn.value);
        State.scheduleDebouncedCommit("Edit Min Rate Description");
      });
      minRateIn.addEventListener("blur", function () { State.flushDebouncedCommit(); });
    }
    const maxRateIn = bodyEl.querySelector(".sjs-ed-rate-max-input");
    if (maxRateIn) {
      maxRateIn.addEventListener("input", function () {
        setLocText(el, "maxRateDescription", maxRateIn.value);
        State.scheduleDebouncedCommit("Edit Max Rate Description");
      });
      maxRateIn.addEventListener("blur", function () { State.flushDebouncedCommit(); });
    }

    // Rating Scale: per-item labels (External neutral field + Internal button labels) -> rateValues[idx].text
    bodyEl.querySelectorAll(".sjs-ed-rate-item-input").forEach(function (inp) {
      const idx = Number(inp.getAttribute("data-rate-idx"));
      const isButton = inp.classList.contains("sjs-ed-rate-btn-input");
      if (isButton) autosizeRateButton(inp);
      inp.addEventListener("input", function () {
        const raw = inp.value;
        const isBlank = raw.trim() === "";
        if (!isBlank) {
          ensureNumericRateValues(el);
          const item = el.rateValues && el.rateValues[idx];
          if (item) {
            setLocText(item, "text", raw === String(item.value) ? undefined : raw);
          }
        } else if (el.rateValues && el.rateValues[idx]) {
          setLocText(el.rateValues[idx], "text", undefined);
        }
        inp.classList.toggle("has-label", !isBlank);
        if (isButton) autosizeRateButton(inp);
        State.scheduleDebouncedCommit("Edit Rating Label");
      });
      inp.addEventListener("blur", function () {
        if (inp.value.trim() === "" && inp.value !== "") {
          inp.value = "";
        }
        if (maybeRevertAutoGenerate(el)) {
          State.commitChange("Reset Rating Labels");
        } else {
          State.flushDebouncedCommit();
        }
      });
    });

    // Matrix inline
    bodyEl.querySelectorAll("[data-mcol-idx]").forEach(function (th) {
      const idx = Number(th.getAttribute("data-mcol-idx"));
      const col = el.columns[idx];
      if (!col) return;
      const inp = th.querySelector(".sjs-ed-mcol-text");
      inp.addEventListener("input", function () {
        Schema.setItemExplicitText(col, inp.value);
        autogrowMatrixLabels(bodyEl, inp);
        State.scheduleDebouncedCommit("Edit Matrix Column");
      });
      inp.addEventListener("blur", function () { State.flushDebouncedCommit(); });
      th.querySelector(".sjs-ed-mcol-del").addEventListener("click", function () {
        el.columns.splice(idx, 1);
        State.commitChange("Remove Matrix Column");
      });
    });

    bodyEl.querySelectorAll(".sjs-ed-mcol-select").forEach(function (btn) {
      btn.addEventListener("click", function () {
        State.selectTarget({
          kind: "matrixcolumn",
          ownerName: el.name,
          colName: btn.getAttribute("data-col-name")
        });
      });
    });

    bodyEl.querySelectorAll(".sjs-ed-mdcol-del").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const cname = btn.getAttribute("data-col-name");
        const idx = el.columns.findIndex(function (c) { return c.name === cname; });
        if (idx !== -1) {
          el.columns.splice(idx, 1);
          State.commitChange("Remove Matrix Column");
        }
      });
    });

    bodyEl.querySelectorAll("[data-mrow-idx]").forEach(function (tr) {
      const idx = Number(tr.getAttribute("data-mrow-idx"));
      const row = el.rows[idx];
      if (!row) return;
      const inp = tr.querySelector(".sjs-ed-mrow-text");
      inp.addEventListener("input", function () {
        Schema.setItemExplicitText(row, inp.value);
        autogrowMatrixLabels(bodyEl, inp);
        State.scheduleDebouncedCommit("Edit Matrix Row");
      });
      inp.addEventListener("blur", function () { State.flushDebouncedCommit(); });
      tr.querySelector(".sjs-ed-mrow-del").addEventListener("click", function () {
        el.rows.splice(idx, 1);
        State.commitChange("Remove Matrix Row");
      });
    });

    initMatrixLabelAutogrow(bodyEl);

    const addMCol = bodyEl.querySelector(".sjs-ed-add-mcol");
    if (addMCol) {
      addMCol.addEventListener("click", function () {
        if (el.getType() === "matrix") {
          const colProp = Survey.Serializer.findProperty("matrix", "columns");
          const clsName = (colProp && colProp.className) || "itemvalue";
          el.columns.push(
            Schema.createItemValue(clsName, {
              value: Schema.getNextDefaultItemValue(el.columns, "Column")
            })
          );
        } else {
          const n = (el.columns ? el.columns.length : 0) + 1;
          el.addColumn("Column " + n);
        }
        State.commitChange("Add Matrix Column");
      });
    }

    const addMRow = bodyEl.querySelector(".sjs-ed-add-mrow");
    if (addMRow) {
      addMRow.addEventListener("click", function () {
        el.rows.push(new Survey.ItemValue(Schema.getNextDefaultItemValue(el.rows, "Row")));
        State.commitChange("Add Matrix Row");
      });
    }

    // MultipleText inline
    bodyEl.querySelectorAll("[data-mt-idx]").forEach(function (row) {
      const idx = Number(row.getAttribute("data-mt-idx"));
      const item = el.items[idx];
      if (!item) return;
      const inp = row.querySelector(".sjs-ed-mt-title");
      inp.addEventListener("input", function () {
        Schema.setItemExplicitText(item, inp.value, "title");
        State.scheduleDebouncedCommit("Edit Text Item");
      });
      inp.addEventListener("blur", function () { State.flushDebouncedCommit(); });
      row.querySelector(".sjs-ed-mt-config").addEventListener("click", function () {
        State.selectTarget({ kind: "multipletextitem", ownerName: el.name, itemName: item.name });
      });
      row.querySelector(".sjs-ed-mt-del").addEventListener("click", function () {
        el.items.splice(idx, 1);
        State.commitChange("Remove Text Item");
      });
    });

    const addMtBtn = bodyEl.querySelector(".sjs-ed-add-mt");
    if (addMtBtn) {
      addMtBtn.addEventListener("click", function () {
        const n = (el.items ? el.items.length : 0) + 1;
        el.addItem("text" + n);
        State.commitChange("Add Text Item");
      });
    }
  }

  function updateSelectionClassesInPlace(desc) {
    if (!rootEl) return;
    rootEl.querySelectorAll(".sjs-ed-survey-card.selected, .sjs-ed-page-card.selected, .sjs-ed-el-card.selected").forEach(function (n) {
      n.classList.remove("selected");
    });
    if (!desc || desc.kind === "survey") {
      const sc = rootEl.querySelector("[data-select-survey]");
      if (sc) sc.classList.add("selected");
    } else if (desc.kind === "page") {
      const pc = rootEl.querySelector('.sjs-ed-page-card[data-page-card="' + CSS.escape(desc.name) + '"]');
      if (pc) pc.classList.add("selected");
    } else if (desc.kind === "element" || desc.kind === "matrixcolumn" || desc.kind === "multipletextitem") {
      const nm = desc.kind === "element" ? desc.name : desc.ownerName;
      const ec = rootEl.querySelector('.sjs-ed-el-card[data-el-name="' + CSS.escape(nm) + '"]');
      if (ec) ec.classList.add("selected");
    }
  }

  function mount(el) {
    rootEl = el;
    if (!docMouseUpBound) {
      docMouseUpBound = true;
      document.addEventListener("mouseup", function () {
        if (!rootEl) return;
        rootEl.querySelectorAll(".sjs-ed-el-card[draggable]").forEach(function (c) {
          c.removeAttribute("draggable");
        });
      });
    }
    State.on("survey:changed", function (info) {
      if (info && info.source === "typing") return;
      if (info && info.source === "debounced" && rootEl && rootEl.contains(document.activeElement)) return;
      render();
    });
    State.on("survey:reloaded", render);
    State.on("selection:changed", function (info) {
      if (info && info.fromDesignerFocus) {
        updateSelectionClassesInPlace(info.descriptor);
        return;
      }
      render();
    });
    State.on("page:changed", render);
    State.on("mode:changed", render);
    render();
  }

  SurveyEditor.Designer = {
    mount: mount,
    render: render,
    ensureNumericRateValues: ensureNumericRateValues,
    maybeRevertAutoGenerate: maybeRevertAutoGenerate
  };
})(window);
