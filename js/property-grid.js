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
  const Modals = SurveyEditor.Modals;

  let rootEl = null;
  let propSearch = "";
  const collapsedCategoriesAll = new Set(["Navigation & Quiz", "Timer & Progress", "Completion", "Advanced"]);
  // XRToolkit mode shows only supported properties, so every category starts expanded.
  const collapsedCategoriesXr = new Set();
  let ignoredSectionOpen = false;

  function getPropertyValue(obj, prop) {
    if (prop.isLocalizable) {
      const locStr = Schema.getLocalizableString(obj, prop);
      if (locStr) return locStr.getLocaleText("") || "";
    }
    try {
      return prop.getPropertyValue(obj);
    } catch (e) {
      return obj[prop.name];
    }
  }

  function setPropertyValue(obj, prop, val, commitMode) {
    if (prop.isLocalizable) {
      const locStr = Schema.getLocalizableString(obj, prop);
      if (locStr) {
        locStr.setLocaleText("", val);
      } else {
        obj[prop.name] = val;
      }
    } else if (typeof prop.setValue === "function") {
      prop.setValue(obj, val, null);
    } else {
      obj[prop.name] = val;
    }

    if (commitMode === "debounced") {
      State.scheduleDebouncedCommit("Edit " + prop.name);
    } else {
      State.commitChange("Set " + prop.name);
    }
  }

  // Restores the SurveyJS default without committing (callers commit once).
  function clearPropertyValue(obj, prop) {
    if (prop.name === "name") return;
    if (prop.isLocalizable) {
      const locStr = Schema.getLocalizableString(obj, prop);
      if (locStr) locStr.clear();
    } else if (typeof obj.resetPropertyValue === "function") {
      obj.resetPropertyValue(prop.name);
    } else {
      obj[prop.name] = typeof prop.getDefaultValue === "function" ? prop.getDefaultValue(obj) : prop.defaultValue;
    }
  }

  function resetProperty(obj, prop) {
    if (prop.name === "name") return;
    clearPropertyValue(obj, prop);
    State.commitChange("Reset " + prop.name);
  }

  function buildBreadcrumb(survey, desc, target) {
    const crumbs = [{ label: "Survey", descriptor: { kind: "survey" } }];
    if (!desc || desc.kind === "survey") return crumbs;

    if (desc.kind === "page") {
      crumbs.push({ label: target.name, descriptor: desc });
      return crumbs;
    }
    const ownerName = desc.kind === "element" ? desc.name : desc.ownerName;
    const ownerEl = Schema.findElementByName(survey, ownerName);
    const pg = Schema.getPageForElement(survey, ownerEl);
    if (pg) crumbs.push({ label: pg.name, descriptor: { kind: "page", name: pg.name } });
    if (ownerEl) crumbs.push({ label: ownerEl.name, descriptor: { kind: "element", name: ownerEl.name } });
    if (desc.kind === "matrixcolumn") crumbs.push({ label: "Col: " + desc.colName, descriptor: desc });
    if (desc.kind === "multipletextitem") crumbs.push({ label: "Item: " + desc.itemName, descriptor: desc });
    return crumbs;
  }

  function openMatrixCellsModal(matrixEl) {
    const rows = matrixEl.rows || [];
    const cols = matrixEl.columns || [];
    const wrap = document.createElement("div");
    let html = '<p class="sjs-ed-help-text">Override displayed text for individual matrix cells (optional).</p>';
    html += '<div class="sjs-ed-matrix-scroll"><table class="sjs-ed-matrix-table"><thead><tr><th>Row \\ Col</th>';
    cols.forEach(function (c, cIdx) {
      html += "<th>" + Schema.escapeHtml(c.text || String(cIdx + 1)) + "</th>";
    });
    html += "</tr></thead><tbody>";
    rows.forEach(function (r, rIdx) {
      html += "<tr><td><strong>" + Schema.escapeHtml(r.text || r.value) + "</strong></td>";
      cols.forEach(function (c, cIdx) {
        const cur = matrixEl.cells.getCellText(rIdx, cIdx) || "";
        html +=
          '<td><textarea rows="1" class="sjs-ed-input sjs-ed-autogrow sjs-ed-cell-ovr" data-r="' +
          rIdx +
          '" data-c="' +
          cIdx +
          '" placeholder="Default">' +
          Schema.escapeHtml(cur) +
          "</textarea></td>";
      });
      html += "</tr>";
    });
    html += "</tbody></table></div>";
    wrap.innerHTML = html;

    Modals.openModal({
      title: "Matrix Cell Text Overrides — " + matrixEl.name,
      sizeClass: "sjs-ed-modal-lg",
      bodyEl: wrap,
      buttons: [
        { label: "Cancel", cls: "sjs-ed-btn-secondary" },
        {
          label: "Apply Cell Texts",
          cls: "sjs-ed-btn-primary",
          onClick: function (dialog) {
            dialog.querySelectorAll(".sjs-ed-cell-ovr").forEach(function (inp) {
              const r = Number(inp.getAttribute("data-r"));
              const c = Number(inp.getAttribute("data-c"));
              matrixEl.cells.setCellText(r, c, inp.value.trim());
            });
            State.commitChange("Update Matrix Cells");
          }
        }
      ]
    });
  }

  function renderSubObjectFields(subObj, parentCommitLabel) {
    const props = (Survey.Serializer.getPropertiesByObj(subObj) || []).filter(function (p) {
      return p.isSerializable !== false && p.visible !== false;
    });
    const box = document.createElement("div");
    box.className = "sjs-ed-subobj-box";
    props.forEach(function (p) {
      box.appendChild(createPropertyFieldRow(subObj, p, true));
    });
    return box;
  }

  function createItemArrayEditor(obj, prop) {
    const wrap = document.createElement("div");
    wrap.className = "sjs-ed-col-editor";
    const items = obj[prop.name] || [];
    const isImage = prop.type === "imageitemvalue[]";
    const isMatrixCol =
      prop.type === "matrixcolumn[]" ||
      (obj && obj.getType && obj.getType() === "matrix" && prop.name === "columns");
    const isRatingItem =
      prop.type === "ratingitem[]" ||
      (obj && obj.getType && obj.getType() === "rating" && prop.name === "rateValues");
    const isNumericItem = isMatrixCol || isRatingItem;

    if (items.length > 0) {
      const head = document.createElement("div");
      head.className = "sjs-ed-pg-item-row sjs-ed-pg-item-head";
      head.setAttribute("aria-hidden", "true");
      head.innerHTML =
        '<span class="sjs-ed-pg-item-head-col">Value</span>' +
        '<span class="sjs-ed-pg-item-head-col">Display text</span>' +
        (isImage ? '<span class="sjs-ed-pg-item-head-col">Image</span>' : "") +
        '<span class="sjs-ed-pg-item-head-btn"></span><span class="sjs-ed-pg-item-head-btn"></span>';
      wrap.appendChild(head);
    }

    items.forEach(function (it, idx) {
      const row = document.createElement("div");
      row.className = "sjs-ed-pg-item-row";
      const val = it.value !== undefined ? String(it.value) : "";
      const rawTxt = Schema.getItemExplicitText(it);
      const txt = isRatingItem && rawTxt.trim() === "" ? "" : rawTxt;
      const valPlaceholder = isRatingItem ? "value (e.g. 1)" : "value";
      const valTitle = isRatingItem ? ' title="Stored value (e.g. 1, 2, 3)"' : "";
      // SurveyJS shows the value when no text is set, so the value is the placeholder.
      const txtPlaceholder = isRatingItem ? "label (optional)" : (val || "text");
      const txtTitle = ' title="Optional display text (leave blank to show value)"';

      row.innerHTML =
        '<textarea rows="1" class="sjs-ed-input sjs-ed-autogrow sjs-ed-pg-it-val" placeholder="' + Schema.escapeHtml(valPlaceholder) + '"' + valTitle + ">" + Schema.escapeHtml(val) + "</textarea>" +
        '<textarea rows="1" class="sjs-ed-input sjs-ed-autogrow sjs-ed-pg-it-txt" placeholder="' + Schema.escapeHtml(txtPlaceholder) + '"' + txtTitle + ">" + Schema.escapeHtml(txt) + "</textarea>" +
        (isImage ? '<textarea rows="1" spellcheck="false" data-collapse-data-uri class="sjs-ed-input sjs-ed-autogrow sjs-ed-pg-it-img" placeholder="imageLink">' + Schema.escapeHtml(it.imageLink || "") + "</textarea>" : "") +
        '<button type="button" class="sjs-ed-icon-btn sjs-ed-pg-it-vis ' + (it.visibleIf ? "active" : "") + '" title="Item visibleIf">' + Icons.ui("wand") + "</button>" +
        '<button type="button" class="sjs-ed-icon-btn sjs-ed-pg-it-del" title="Remove">' + Icons.ui("trash") + "</button>";

      const valIn = row.querySelector(".sjs-ed-pg-it-val");
      const txtIn = row.querySelector(".sjs-ed-pg-it-txt");
      const imgIn = row.querySelector(".sjs-ed-pg-it-img");

      valIn.addEventListener("input", function () {
        const rawV = valIn.value;
        const trimmed = rawV.trim();
        if (isRatingItem) {
          if (trimmed === "") return;
          it.value = Schema.isCanonicalNumberString(trimmed) ? Number(trimmed) : trimmed;
        } else {
          it.value = isNumericItem && /^-?\d+(\.\d+)?$/.test(trimmed) ? Number(trimmed) : rawV;
          txtIn.placeholder = rawV || "text";
        }
        State.scheduleDebouncedCommit("Edit " + prop.name + " value");
      });
      valIn.addEventListener("blur", function () {
        if (isRatingItem) {
          if (valIn.value.trim() === "") {
            const fallback = Schema.getFallbackRatingValue(obj[prop.name], idx, it);
            it.value = fallback;
            valIn.value = String(fallback);
            State.commitChange("Edit " + prop.name + " value");
            return;
          }
          if (valIn.value !== valIn.value.trim()) {
            valIn.value = String(it.value);
          }
        }
        State.flushDebouncedCommit();
      });

      txtIn.addEventListener("input", function () {
        Schema.setItemExplicitText(it, txtIn.value);
        State.scheduleDebouncedCommit("Edit " + prop.name + " text");
      });
      txtIn.addEventListener("blur", function () {
        if (isRatingItem && txtIn.value.trim() === "" && txtIn.value !== "") {
          txtIn.value = "";
        }
        State.flushDebouncedCommit();
      });

      if (imgIn) {
        imgIn.addEventListener("change", function () {
          it.imageLink = imgIn.value.trim();
          State.commitChange("Edit Choice Image");
        });
      }

      row.querySelector(".sjs-ed-pg-it-vis").addEventListener("click", function () {
        Modals.openExpressionBuilder({
          title: "Item Visibility (visibleIf) for '" + (txt || val) + "'",
          value: it.visibleIf || "",
          onApply: function (expr) {
            it.visibleIf = expr;
            State.commitChange("Update Item visibleIf");
          }
        });
      });

      row.querySelector(".sjs-ed-pg-it-del").addEventListener("click", function () {
        obj[prop.name].splice(idx, 1);
        State.commitChange("Remove Item");
      });

      wrap.appendChild(row);
    });

    const actRow = document.createElement("div");
    actRow.className = "sjs-ed-inline-actions";
    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "sjs-ed-btn-xs";
    addBtn.innerHTML = Icons.ui("plus") + " Add Item";
    addBtn.addEventListener("click", function () {
      const clsName = prop.className || "itemvalue";
      // Same default values as SurveyJS Creator ("Column 1", "Row 1", "Item 1"); no explicit text.
      const defaultPrefix = isImage ? "Option" : isMatrixCol ? "Column" : prop.name === "rows" ? "Row" : "Item";
      const initProps = isRatingItem
        ? { value: Schema.getNextRatingValue(obj[prop.name]) }
        : { value: Schema.getNextDefaultItemValue(obj[prop.name], defaultPrefix) };
      if (isImage) {
        initProps.imageLink = Schema.makePlaceholderImageDataUri(initProps.value, "#0ea5e9");
      }
      const newIt = Schema.createItemValue(clsName, initProps);
      obj[prop.name].push(newIt);
      State.commitChange("Add " + prop.name + " item");
    });
    actRow.appendChild(addBtn);

    if (!isImage) {
      const fastBtn = document.createElement("button");
      fastBtn.type = "button";
      fastBtn.className = "sjs-ed-btn-xs";
      fastBtn.textContent = "Fast Entry";
      fastBtn.addEventListener("click", function () {
        Modals.openFastEntryModal(obj[prop.name] || [], function (parsed) {
          obj[prop.name] = parsed;
          State.commitChange("Bulk Edit " + prop.name);
        }, { isRatingItem: isRatingItem });
      });
      actRow.appendChild(fastBtn);
    }

    wrap.appendChild(actRow);
    return wrap;
  }

  function createValidatorsEditor(obj) {
    const wrap = document.createElement("div");
    wrap.className = "sjs-ed-col-editor";
    const list = obj.validators || [];
    const validatorClasses = Survey.Serializer.getChildrenClasses("surveyvalidator", true) || [];

    list.forEach(function (valObj, idx) {
      const vType = valObj.getType();
      const card = document.createElement("div");
      card.className = "sjs-ed-subcard";
      card.innerHTML =
        '<div class="sjs-ed-subcard-head"><strong>' +
        Schema.escapeHtml(vType) +
        '</strong><button type="button" class="sjs-ed-icon-btn sjs-ed-val-del">' +
        Icons.ui("trash") +
        "</button></div>";
      card.querySelector(".sjs-ed-val-del").addEventListener("click", function () {
        obj.validators.splice(idx, 1);
        State.commitChange("Remove Validator");
      });
      card.appendChild(renderSubObjectFields(valObj, "validator"));
      wrap.appendChild(card);
    });

    const addBar = document.createElement("div");
    addBar.className = "sjs-ed-inline-actions";
    const sel = document.createElement("select");
    sel.className = "sjs-ed-select";
    validatorClasses.forEach(function (vc) {
      const opt = document.createElement("option");
      opt.value = vc.name;
      opt.textContent = vc.name.replace(/validator$/, "") + " (" + vc.name + ")";
      sel.appendChild(opt);
    });
    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "sjs-ed-btn-xs";
    addBtn.innerHTML = Icons.ui("plus") + " Add";
    addBtn.addEventListener("click", function () {
      const created = Survey.Serializer.createClass(sel.value);
      if (created) {
        obj.validators.push(created);
        State.commitChange("Add Validator");
      }
    });
    addBar.appendChild(sel);
    addBar.appendChild(addBtn);
    wrap.appendChild(addBar);
    return wrap;
  }

  function createMatrixColumnsEditor(obj) {
    const wrap = document.createElement("div");
    wrap.className = "sjs-ed-col-editor";
    const cols = obj.columns || [];
    const cellProp = Survey.Serializer.findProperty("matrixdropdowncolumn", "cellType");
    const cellTypes = cellProp ? cellProp.getChoices(cols[0] || Survey.Serializer.createClass("matrixdropdowncolumn")) : ["default", "dropdown", "checkbox", "radiogroup", "text", "boolean"];

    cols.forEach(function (col, idx) {
      const card = document.createElement("div");
      card.className = "sjs-ed-subcard";
      let html = '<div class="sjs-ed-pg-col-row">';
      html += '<textarea rows="1" spellcheck="false" class="sjs-ed-input sjs-ed-autogrow sjs-ed-col-name" placeholder="name">' + Schema.escapeHtml(col.name) + "</textarea>";
      html += '<select class="sjs-ed-select sjs-ed-col-ctype">';
      cellTypes.forEach(function (ct) {
        const val = typeof ct === "object" ? ct.value : ct;
        html += '<option value="' + Schema.escapeHtml(val) + '"' + (col.cellType === val ? " selected" : "") + ">" + Schema.escapeHtml(val) + "</option>";
      });
      html += "</select>";
      html += '<button type="button" class="sjs-ed-btn-xs sjs-ed-col-drill" title="Configure all column properties">Edit →</button>';
      html += '<button type="button" class="sjs-ed-icon-btn sjs-ed-col-del" title="Remove column">' + Icons.ui("trash") + "</button>";
      html += "</div>";
      card.innerHTML = html;

      const nameIn = card.querySelector(".sjs-ed-col-name");
      nameIn.addEventListener("change", function () {
        const v = nameIn.value.trim();
        if (v) {
          col.name = v;
          State.commitChange("Rename Column");
        }
      });
      const ctSel = card.querySelector(".sjs-ed-col-ctype");
      ctSel.addEventListener("change", function () {
        col.cellType = ctSel.value;
        State.commitChange("Change Column cellType");
      });
      card.querySelector(".sjs-ed-col-drill").addEventListener("click", function () {
        State.selectTarget({ kind: "matrixcolumn", ownerName: obj.name, colName: col.name });
      });
      card.querySelector(".sjs-ed-col-del").addEventListener("click", function () {
        obj.columns.splice(idx, 1);
        State.commitChange("Remove Matrix Column");
      });
      wrap.appendChild(card);
    });

    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "sjs-ed-btn-xs";
    addBtn.innerHTML = Icons.ui("plus") + " Add Column";
    addBtn.addEventListener("click", function () {
      obj.addColumn("Column " + (cols.length + 1));
      State.commitChange("Add Matrix Column");
    });
    wrap.appendChild(addBtn);
    return wrap;
  }

  function createMultipleTextItemsEditor(obj) {
    const wrap = document.createElement("div");
    wrap.className = "sjs-ed-col-editor";
    const items = obj.items || [];
    items.forEach(function (it, idx) {
      const card = document.createElement("div");
      card.className = "sjs-ed-subcard sjs-ed-pg-col-row";
      const tLoc = Schema.getLocalizableString(it, "title");
      const tVal = tLoc ? tLoc.getLocaleText("") : "";
      card.innerHTML =
        '<textarea rows="1" spellcheck="false" class="sjs-ed-input sjs-ed-autogrow sjs-ed-mti-name" placeholder="name">' + Schema.escapeHtml(it.name) + "</textarea>" +
        '<textarea rows="1" class="sjs-ed-input sjs-ed-autogrow sjs-ed-mti-title" placeholder="' + Schema.escapeHtml(it.name) + '">' + Schema.escapeHtml(tVal) + "</textarea>" +
        '<button type="button" class="sjs-ed-btn-xs sjs-ed-mti-drill">Edit →</button>' +
        '<button type="button" class="sjs-ed-icon-btn sjs-ed-mti-del">' + Icons.ui("trash") + "</button>";
      card.querySelector(".sjs-ed-mti-name").addEventListener("change", function (ev) {
        if (ev.target.value.trim()) {
          it.name = ev.target.value.trim();
          State.commitChange("Rename Text Item");
        }
      });
      card.querySelector(".sjs-ed-mti-title").addEventListener("input", function (ev) {
        if (tLoc) tLoc.setLocaleText("", ev.target.value);
        else it.title = ev.target.value;
        State.scheduleDebouncedCommit("Edit Text Item Title");
      });
      card.querySelector(".sjs-ed-mti-title").addEventListener("blur", function () { State.flushDebouncedCommit(); });
      card.querySelector(".sjs-ed-mti-drill").addEventListener("click", function () {
        State.selectTarget({ kind: "multipletextitem", ownerName: obj.name, itemName: it.name });
      });
      card.querySelector(".sjs-ed-mti-del").addEventListener("click", function () {
        obj.items.splice(idx, 1);
        State.commitChange("Remove Text Item");
      });
      wrap.appendChild(card);
    });
    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "sjs-ed-btn-xs";
    addBtn.innerHTML = Icons.ui("plus") + " Add Text Item";
    addBtn.addEventListener("click", function () {
      obj.addItem("text" + (items.length + 1), "Item " + (items.length + 1));
      State.commitChange("Add Text Item");
    });
    wrap.appendChild(addBtn);
    return wrap;
  }

  function createPropertyControl(obj, prop) {
    const pType = prop.type;
    const val = getPropertyValue(obj, prop);

    // 1. Triggers / CalculatedValues shortcut + count
    if (pType === "triggers" || pType === "calculatedvalues") {
      const box = document.createElement("div");
      box.className = "sjs-ed-inline-actions";
      const arr = obj[prop.name] || [];
      box.innerHTML = '<span class="sjs-ed-badge">' + arr.length + " configured</span>";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sjs-ed-btn-xs";
      btn.textContent = "Manage in Logic Tab →";
      btn.addEventListener("click", function () {
        State.setActiveTab("logic");
      });
      box.appendChild(btn);
      return box;
    }

    // 2. Boolean / Switch
    if (pType === "boolean" || pType === "switch") {
      const label = document.createElement("label");
      label.className = "sjs-ed-switch";
      const inp = document.createElement("input");
      inp.type = "checkbox";
      inp.checked = Boolean(val);
      inp.addEventListener("change", function () {
        setPropertyValue(obj, prop, inp.checked, "immediate");
      });
      const slider = document.createElement("span");
      slider.className = "sjs-ed-switch-slider";
      label.appendChild(inp);
      label.appendChild(slider);
      return label;
    }

    // 3. Question pickers (carryforward, filtersource, gotoName, questionvalue)
    if (
      pType === "question" ||
      pType === "question_carryforward" ||
      pType === "question_filtersource" ||
      pType === "questionvalue"
    ) {
      const sel = document.createElement("select");
      sel.className = "sjs-ed-select";
      const emptyOpt = document.createElement("option");
      emptyOpt.value = "";
      emptyOpt.textContent = "(None)";
      sel.appendChild(emptyOpt);
      Schema.getAllQuestionDescriptors(State.getSurvey()).forEach(function (q) {
        if (q.name === obj.name) return;
        const opt = document.createElement("option");
        opt.value = q.name;
        opt.textContent = q.name + " — " + q.title;
        if (val === q.name) opt.selected = true;
        sel.appendChild(opt);
      });
      sel.addEventListener("change", function () {
        setPropertyValue(obj, prop, sel.value, "immediate");
      });
      return sel;
    }

    // 4. Dropdown / Enum choices
    const choices = Schema.getPropertyChoices(obj, prop);
    if (choices && pType !== "string[]" && pType !== "set") {
      const sel = document.createElement("select");
      sel.className = "sjs-ed-select";
      choices.forEach(function (c) {
        const opt = document.createElement("option");
        opt.value = String(c.value);
        opt.textContent = c.text;
        if (String(val === undefined || val === null ? "" : val) === String(c.value)) opt.selected = true;
        sel.appendChild(opt);
      });
      sel.addEventListener("change", function () {
        const matched = choices.find(function (c) { return String(c.value) === sel.value; });
        setPropertyValue(obj, prop, matched ? matched.value : sel.value, "immediate");
      });
      return sel;
    }

    // 5. Condition / Expression
    if (pType === "condition" || pType === "expression") {
      const box = document.createElement("div");
      box.className = "sjs-ed-expr-field";
      const inp = document.createElement("textarea");
      inp.rows = 1;
      inp.spellcheck = false;
      inp.className = "sjs-ed-input sjs-ed-mono sjs-ed-autogrow";
      inp.value = val || "";
      inp.placeholder = "{question} = 'value'";
      const wand = document.createElement("button");
      wand.type = "button";
      wand.className = "sjs-ed-icon-btn";
      wand.title = "Open Visual Expression Builder";
      wand.innerHTML = Icons.ui("wand");
      const status = document.createElement("div");
      status.className = "sjs-ed-expr-mini-status";

      function updateStatus(txt) {
        const chk = Schema.validateExpressionSyntax(txt);
        status.textContent = chk.valid ? "" : "Syntax: " + chk.error;
        status.style.display = chk.valid ? "none" : "block";
      }
      updateStatus(inp.value);

      inp.addEventListener("input", function () {
        updateStatus(inp.value);
        setPropertyValue(obj, prop, inp.value, "debounced");
      });
      inp.addEventListener("blur", function () { State.flushDebouncedCommit(); });
      wand.addEventListener("click", function () {
        Modals.openExpressionBuilder({
          title: prop.name + (obj.name ? " (" + obj.name + ")" : ""),
          value: inp.value,
          onApply: function (expr) {
            inp.value = expr;
            SurveyEditor.Autogrow.fit(inp);
            updateStatus(expr);
            setPropertyValue(obj, prop, expr, "immediate");
          }
        });
      });

      const row = document.createElement("div");
      row.className = "sjs-ed-input-group";
      row.appendChild(inp);
      row.appendChild(wand);
      box.appendChild(row);
      box.appendChild(status);
      return box;
    }

    // 6. Item arrays
    if (
      pType === "choiceitem[]" ||
      pType === "checkboxitem[]" ||
      pType === "imageitemvalue[]" ||
      pType === "buttongroupitemvalue[]" ||
      pType === "itemvalue[]" ||
      pType === "matrixcolumn[]" ||
      pType === "ratingitem[]" ||
      pType === "sliderlabel[]"
    ) {
      return createItemArrayEditor(obj, prop);
    }

    // 7. Matrixdropdown columns
    if (pType === "matrixdropdowncolumns") {
      return createMatrixColumnsEditor(obj);
    }

    // 8. Matrix cells
    if (pType === "cells") {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sjs-ed-btn-xs";
      btn.textContent = "Edit Matrix Cell Texts...";
      btn.addEventListener("click", function () {
        openMatrixCellsModal(obj);
      });
      return btn;
    }

    // 9. MultipleText items
    if (pType === "textitem[]") {
      return createMultipleTextItemsEditor(obj);
    }

    // 10. Validators
    if (pType === "validators") {
      return createValidatorsEditor(obj);
    }

    // 11. Nested single object (maskSettings, choicesByUrl, regionalFormat, bindings)
    if (pType === "masksettings" || pType === "restfull" || pType === "regionalformat" || pType === "bindings") {
      const subObj = obj[prop.name];
      if (subObj) return renderSubObjectFields(subObj, prop.name);
    }

    // 12. File / Image URL + Base64 upload
    if (pType === "file") {
      const box = document.createElement("div");
      box.className = "sjs-ed-file-field";
      const inp = document.createElement("textarea");
      inp.rows = 1;
      inp.spellcheck = false;
      inp.setAttribute("data-collapse-data-uri", "");
      inp.className = "sjs-ed-input sjs-ed-autogrow";
      inp.value = val || "";
      inp.placeholder = "https://... or upload image";
      inp.addEventListener("change", function () {
        setPropertyValue(obj, prop, inp.value.trim(), "immediate");
      });
      const upBtn = document.createElement("button");
      upBtn.type = "button";
      upBtn.className = "sjs-ed-btn-xs";
      upBtn.title = "Embed local image as Base64 Data URL";
      upBtn.textContent = "Upload";
      upBtn.addEventListener("click", function () {
        const fIn = document.createElement("input");
        fIn.type = "file";
        fIn.accept = "image/*";
        fIn.addEventListener("change", function () {
          const f = fIn.files && fIn.files[0];
          if (!f) return;
          const reader = new FileReader();
          reader.onload = function (ev) {
            inp.value = ev.target.result;
            SurveyEditor.Autogrow.fit(inp);
            setPropertyValue(obj, prop, ev.target.result, "immediate");
          };
          reader.readAsDataURL(f);
        });
        fIn.click();
      });
      box.appendChild(inp);
      box.appendChild(upBtn);
      return box;
    }

    // 13. Color
    if (pType === "color") {
      const box = document.createElement("div");
      box.className = "sjs-ed-input-group";
      const colIn = document.createElement("input");
      colIn.type = "color";
      colIn.className = "sjs-ed-color-picker";
      colIn.value = /^#[0-9a-f]{6}$/i.test(val || "") ? val : "#19b394";
      const txtIn = document.createElement("textarea");
      txtIn.rows = 1;
      txtIn.spellcheck = false;
      txtIn.className = "sjs-ed-input sjs-ed-mono sjs-ed-autogrow";
      txtIn.value = val || "";
      colIn.addEventListener("input", function () {
        txtIn.value = colIn.value;
        SurveyEditor.Autogrow.fit(txtIn);
        setPropertyValue(obj, prop, colIn.value, "debounced");
      });
      txtIn.addEventListener("change", function () {
        setPropertyValue(obj, prop, txtIn.value, "immediate");
      });
      box.appendChild(colIn);
      box.appendChild(txtIn);
      return box;
    }

    // 14. Number
    if (pType === "number") {
      const inp = document.createElement("input");
      inp.type = "number";
      inp.className = "sjs-ed-input";
      if (prop.minValue !== undefined) inp.min = prop.minValue;
      if (prop.maxValue !== undefined) inp.max = prop.maxValue;
      inp.value = val !== undefined && val !== null ? val : "";
      inp.addEventListener("change", function () {
        if (inp.value === "") {
          resetProperty(obj, prop);
        } else {
          setPropertyValue(obj, prop, Number(inp.value), "immediate");
        }
      });
      return inp;
    }

    // 15. Text / HTML
    if (pType === "text" || pType === "html") {
      const ta = document.createElement("textarea");
      ta.className = "sjs-ed-textarea sjs-ed-autogrow" + (pType === "html" ? " sjs-ed-mono" : "");
      ta.setAttribute("data-multiline", "");
      ta.rows = pType === "html" ? 4 : 2;
      ta.value = val !== undefined && val !== null ? String(val) : "";
      ta.addEventListener("input", function () {
        setPropertyValue(obj, prop, ta.value, "debounced");
      });
      ta.addEventListener("blur", function () { State.flushDebouncedCommit(); });
      return ta;
    }

    // 16. Set / string[]
    if (pType === "set" || pType === "string[]") {
      const curArr = Array.isArray(val) ? val : [];
      if (choices && choices.length > 0) {
        const box = document.createElement("div");
        box.className = "sjs-ed-set-chips";
        choices.forEach(function (c) {
          const lbl = document.createElement("label");
          lbl.className = "sjs-ed-mini-chk";
          const chk = document.createElement("input");
          chk.type = "checkbox";
          chk.checked = curArr.indexOf(c.value) !== -1;
          chk.addEventListener("change", function () {
            const next = curArr.slice();
            if (chk.checked && next.indexOf(c.value) === -1) next.push(c.value);
            else if (!chk.checked) {
              const i = next.indexOf(c.value);
              if (i !== -1) next.splice(i, 1);
            }
            setPropertyValue(obj, prop, next, "immediate");
          });
          lbl.appendChild(chk);
          lbl.appendChild(document.createTextNode(" " + c.text));
          box.appendChild(lbl);
        });
        return box;
      }
      const ta = document.createElement("textarea");
      ta.className = "sjs-ed-textarea sjs-ed-autogrow";
      ta.setAttribute("data-multiline", "");
      ta.rows = 2;
      ta.placeholder = "One item per line";
      ta.value = curArr.join("\n");
      ta.addEventListener("change", function () {
        const next = ta.value.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
        setPropertyValue(obj, prop, next, "immediate");
      });
      return ta;
    }

    // 17. JSON / Value / Complex array fallback (defaultValue, correctAnswer, htmlconditions, urlconditions, etc.)
    if (pType === "value" || pType === "rowvalue" || pType === "panelvalue" || prop.isArray) {
      const inp = document.createElement("textarea");
      inp.rows = 1;
      inp.spellcheck = false;
      inp.className = "sjs-ed-input sjs-ed-mono sjs-ed-autogrow";
      if (val === undefined || val === null) inp.value = "";
      else if (typeof val === "object") inp.value = JSON.stringify(val);
      else inp.value = String(val);
      inp.placeholder = prop.isArray ? "JSON array [...]" : "Value or JSON";
      inp.addEventListener("change", function () {
        const raw = inp.value.trim();
        if (raw === "") {
          resetProperty(obj, prop);
          return;
        }
        let parsed = raw;
        if (raw === "true") parsed = true;
        else if (raw === "false") parsed = false;
        else if (/^-?\d+(\.\d+)?$/.test(raw) && pType !== "string") parsed = Number(raw);
        else if ((raw.startsWith("{") && raw.endsWith("}")) || (raw.startsWith("[") && raw.endsWith("]"))) {
          try {
            parsed = JSON.parse(raw);
          } catch (e) {
            inp.classList.add("invalid");
            return;
          }
        }
        inp.classList.remove("invalid");
        setPropertyValue(obj, prop, parsed, "immediate");
      });
      return inp;
    }

    // 18. Standard string / responsiveImageSize / datetime
    let inp;
    if (pType === "datetime") {
      inp = document.createElement("input");
      inp.type = "datetime-local";
      inp.className = "sjs-ed-input";
    } else {
      inp = document.createElement("textarea");
      inp.rows = 1;
      inp.className = "sjs-ed-input sjs-ed-autogrow" + (prop.name === "name" ? " sjs-ed-mono" : "");
      if (prop.name === "name") inp.spellcheck = false;
    }
    inp.value = val !== undefined && val !== null ? String(val) : "";
    if (prop.name === "name") {
      inp.addEventListener("change", function () {
        const next = inp.value.trim();
        if (!next || next === obj.name) {
          inp.value = obj.name;
          SurveyEditor.Autogrow.fit(inp);
          return;
        }
        const survey = State.getSurvey();
        const desc = State.getSelectedDescriptor();
        if ((desc.kind === "element" || desc.kind === "page") && Schema.collectAllNames(survey).has(next)) {
          inp.value = obj.name;
          SurveyEditor.Autogrow.fit(inp);
          inp.classList.add("invalid");
          setTimeout(function () { inp.classList.remove("invalid"); }, 1200);
          return;
        }
        obj.name = next;
        if (desc.kind === "element") State.selectTarget({ kind: "element", name: next });
        else if (desc.kind === "page") State.selectTarget({ kind: "page", name: next });
        else if (desc.kind === "matrixcolumn") State.selectTarget({ kind: "matrixcolumn", ownerName: desc.ownerName, colName: next });
        else if (desc.kind === "multipletextitem") State.selectTarget({ kind: "multipletextitem", ownerName: desc.ownerName, itemName: next });
        State.commitChange("Rename to " + next);
      });
    } else {
      inp.addEventListener("input", function () {
        setPropertyValue(obj, prop, inp.value, "debounced");
      });
      inp.addEventListener("blur", function () { State.flushDebouncedCommit(); });
    }
    return inp;
  }

  function createPropertyFieldRow(obj, prop, compact) {
    const row = document.createElement("div");
    row.className = "sjs-ed-prop-row" + (compact ? " compact" : "");
    row.setAttribute("data-prop-name", prop.name);

    let isDefault = true;
    try {
      isDefault = prop.isDefaultValueByObj(obj);
    } catch (e) {}

    const head = document.createElement("div");
    head.className = "sjs-ed-prop-head";
    const labelText = Schema.escapeHtml(prop.name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/^./, function (c) { return c.toUpperCase(); }));
    const help = Schema.getPropertyHelp ? Schema.getPropertyHelp(obj, prop.name) : "";
    const helpAttr = help ? ' title="' + Schema.escapeHtml(help) + '"' : "";
    head.innerHTML =
      '<div class="sjs-ed-prop-labels"><span class="sjs-ed-prop-title"' +
      helpAttr +
      ">" +
      labelText +
      '</span><code class="sjs-ed-prop-key">' +
      Schema.escapeHtml(prop.name) +
      "</code>" +
      (help ? '<span class="sjs-ed-prop-info" tabindex="0" role="img" aria-label="' + Schema.escapeHtml(help) + '"' + helpAttr + ">i</span>" : "") +
      "</div>";

    if (!isDefault && prop.name !== "name") {
      const rst = document.createElement("button");
      rst.type = "button";
      rst.className = "sjs-ed-icon-btn sjs-ed-prop-reset";
      rst.title = "Reset '" + prop.name + "' to default";
      rst.innerHTML = Icons.ui("reset");
      rst.addEventListener("click", function () {
        resetProperty(obj, prop);
      });
      head.appendChild(rst);
    }

    row.appendChild(head);
    row.appendChild(createPropertyControl(obj, prop));
    return row;
  }

  function render() {
    if (!rootEl) return;
    const survey = State.getSurvey();
    const target = State.getSelectedObject() || survey;
    const desc = State.getSelectedDescriptor();
    const showAdv = State.getShowAdvancedProps();
    const typeName = target.getType ? target.getType() : "survey";
    const crumbs = buildBreadcrumb(survey, desc, target);
    const isXrMode = State.getEditorMode() === "xrtoolkit";
    const collapsedCategories = isXrMode ? collapsedCategoriesXr : collapsedCategoriesAll;

    const prevScroll = rootEl.querySelector(".sjs-ed-pg-scroll")?.scrollTop || 0;
    rootEl.innerHTML = "";

    // Header
    const top = document.createElement("div");
    top.className = "sjs-ed-pg-top";
    top.innerHTML =
      '<div class="sjs-ed-pg-title-row"><div class="sjs-ed-sidebar-title">' +
      Icons.forType(typeName) +
      "<span>Properties: " +
      Schema.escapeHtml(target.name || Schema.getTypeLabel(typeName)) +
      "</span></div>" +
      (isXrMode
        ? ""
        : '<label class="sjs-ed-mini-chk" title="Include hidden/internal SurveyJS properties"><input type="checkbox" class="sjs-ed-adv-toggle"' +
          (showAdv ? " checked" : "") +
          "> All</label>") +
      "</div>";

    const crumbBar = document.createElement("div");
    crumbBar.className = "sjs-ed-breadcrumbs";
    crumbs.forEach(function (c, i) {
      if (i > 0) crumbBar.appendChild(document.createTextNode(" › "));
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sjs-ed-crumb-btn" + (i === crumbs.length - 1 ? " active" : "");
      btn.textContent = c.label;
      btn.addEventListener("click", function () {
        State.selectTarget(c.descriptor);
      });
      crumbBar.appendChild(btn);
    });
    top.appendChild(crumbBar);

    const searchWrap = document.createElement("div");
    searchWrap.className = "sjs-ed-search-wrap";
    searchWrap.innerHTML =
      Icons.ui("search") +
      '<input type="search" class="sjs-ed-search-input sjs-ed-pg-search" placeholder="Search label or JSON key..." value="' +
      Schema.escapeHtml(propSearch) +
      '">';
    top.appendChild(searchWrap);
    rootEl.appendChild(top);

    const advToggle = top.querySelector(".sjs-ed-adv-toggle");
    if (advToggle) {
      advToggle.addEventListener("change", function (ev) {
        State.setShowAdvancedProps(ev.target.checked);
      });
    }
    const searchIn = top.querySelector(".sjs-ed-pg-search");
    searchIn.addEventListener("input", function () {
      propSearch = searchIn.value;
      const pos = searchIn.selectionStart;
      render();
      const nextIn = rootEl.querySelector(".sjs-ed-pg-search");
      if (nextIn) {
        nextIn.focus();
        nextIn.setSelectionRange(pos, pos);
      }
    });

    // Categories
    const scrollBox = document.createElement("div");
    scrollBox.className = "sjs-ed-pg-scroll";
    if (State.getEditorMode() === "xrtoolkit") {
      if (typeName === "page" && Schema.getXrPageNote) {
        const pgNote = Schema.getXrPageNote();
        if (pgNote) {
          const noteEl = document.createElement("div");
          noteEl.className = "sjs-ed-pg-xr-note";
          noteEl.textContent = "ℹ " + pgNote;
          scrollBox.appendChild(noteEl);
        }
      } else if (target.isPanel) {
        const nested = Schema.isPanelNested && Schema.isPanelNested(survey, target);
        const noteText = nested
          ? Schema.getXrNestedPanelWarning && Schema.getXrNestedPanelWarning()
          : Schema.getXrPanelNote && Schema.getXrPanelNote();
        if (noteText) {
          const noteEl = document.createElement("div");
          noteEl.className = "sjs-ed-pg-xr-note" + (nested ? " is-warn" : "");
          noteEl.textContent = (nested ? "⚠ " : "ℹ ") + noteText;
          scrollBox.appendChild(noteEl);
        }
      }
    }
    const groups = Schema.getEditableProperties(target, showAdv, State.getEditorMode());
    const q = propSearch.trim().toLowerCase();

    groups.forEach(function (grp) {
      const matched = grp.properties.filter(function (item) {
        if (!q) return true;
        return item.name.toLowerCase().indexOf(q) !== -1 || item.label.toLowerCase().indexOf(q) !== -1;
      });
      if (matched.length === 0) return;

      const isCollapsed = !q && collapsedCategories.has(grp.category);
      const sec = document.createElement("div");
      sec.className = "sjs-ed-pg-cat";

      const catBtn = document.createElement("button");
      catBtn.type = "button";
      catBtn.className = "sjs-ed-pg-cat-btn";
      catBtn.innerHTML =
        Icons.ui(isCollapsed ? "chevronRight" : "chevronDown") +
        "<span>" +
        Schema.escapeHtml(grp.category) +
        '</span><span class="sjs-ed-cat-count">' +
        matched.length +
        "</span>";
      catBtn.addEventListener("click", function () {
        if (collapsedCategories.has(grp.category)) collapsedCategories.delete(grp.category);
        else collapsedCategories.add(grp.category);
        render();
      });
      sec.appendChild(catBtn);

      if (!isCollapsed) {
        const body = document.createElement("div");
        body.className = "sjs-ed-pg-cat-body";
        matched.forEach(function (item) {
          body.appendChild(createPropertyFieldRow(target, item.prop, false));
        });
        sec.appendChild(body);
      }
      scrollBox.appendChild(sec);
    });

    if (isXrMode) {
      const ignoredSection = createXrIgnoredSection(target);
      if (ignoredSection) scrollBox.appendChild(ignoredSection);
    }

    rootEl.appendChild(scrollBox);
    scrollBox.scrollTop = prevScroll;
  }

  // "⚠ Ignored in XRToolkit (N)": properties set away from their default that the Unity runtime does not evaluate.
  function createXrIgnoredSection(target) {
    const ignored = Schema.getXrIgnoredProperties ? Schema.getXrIgnoredProperties(target) : [];
    if (ignored.length === 0) return null;

    const sec = document.createElement("div");
    sec.className = "sjs-ed-pg-cat sjs-ed-pg-xr-ignored";

    const head = document.createElement("div");
    head.className = "sjs-ed-pg-xr-ignored-head";
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "sjs-ed-pg-cat-btn";
    toggle.title = "Set in the JSON, but not evaluated by the XRQT Unity runtime";
    toggle.innerHTML =
      Icons.ui(ignoredSectionOpen ? "chevronDown" : "chevronRight") +
      "<span>⚠ Ignored in XRToolkit</span>" +
      '<span class="sjs-ed-cat-count">' + ignored.length + "</span>";
    toggle.addEventListener("click", function () {
      ignoredSectionOpen = !ignoredSectionOpen;
      render();
    });
    head.appendChild(toggle);

    const resetAll = document.createElement("button");
    resetAll.type = "button";
    resetAll.className = "sjs-ed-btn-xs sjs-ed-pg-xr-reset-all";
    resetAll.title = "Reset all ignored properties to their SurveyJS defaults";
    resetAll.innerHTML = Icons.ui("reset") + " Reset all";
    resetAll.addEventListener("click", function () {
      ignored.forEach(function (item) {
        clearPropertyValue(target, item.prop);
      });
      State.commitChange("Reset " + ignored.length + " ignored properties");
    });
    head.appendChild(resetAll);
    sec.appendChild(head);

    if (ignoredSectionOpen) {
      const list = document.createElement("div");
      list.className = "sjs-ed-pg-xr-ignored-list";
      ignored.forEach(function (item) {
        const row = document.createElement("div");
        row.className = "sjs-ed-pg-xr-ignored-row";
        row.innerHTML =
          '<code class="sjs-ed-prop-key" title="' +
          Schema.escapeHtml((Schema.getPropertyHelp(target, item.name) || item.label) + " (not evaluated by XRQT)") + '">' +
          Schema.escapeHtml(item.name) + "</code>" +
          '<span class="sjs-ed-pg-xr-ignored-val" title="' + Schema.escapeHtml(item.valueText) + '">' +
          Schema.escapeHtml(item.valueText) + "</span>";
        const rst = document.createElement("button");
        rst.type = "button";
        rst.className = "sjs-ed-icon-btn sjs-ed-prop-reset";
        rst.title = "Reset '" + item.name + "' to default";
        rst.innerHTML = Icons.ui("reset");
        rst.addEventListener("click", function () {
          resetProperty(target, item.prop);
        });
        row.appendChild(rst);
        list.appendChild(row);
      });
      sec.appendChild(list);
    }
    return sec;
  }

  function mount(el) {
    rootEl = el;
    State.on("selection:changed", render);
    State.on("survey:reloaded", render);
    State.on("mode:changed", render);
    State.on("survey:changed", function (info) {
      if (info && info.source === "typing") return;
      if (info && info.source === "debounced" && rootEl && rootEl.contains(document.activeElement)) return;
      render();
    });
    render();
  }

  SurveyEditor.PropertyGrid = {
    mount: mount,
    render: render
  };
})(window);
