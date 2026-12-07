/*
 * Copyright 2026 Robert Bienert
 * SPDX-License-Identifier: Apache-2.0
 */
(function (global) {
  "use strict";

  const SurveyEditor = (global.SurveyEditor = global.SurveyEditor || {});
  const Schema = SurveyEditor.Schema;
  const Icons = SurveyEditor.Icons;

  let activeBackdrop = null;
  let activePopover = null;
  let activePopoverAnchor = null;
  let popoverDocHandlers = null;

  function closePopover() {
    if (popoverDocHandlers) {
      document.removeEventListener("mousedown", popoverDocHandlers.onDocMouseDown, true);
      document.removeEventListener("keydown", popoverDocHandlers.onKeyDown);
      window.removeEventListener("resize", popoverDocHandlers.onResize);
      popoverDocHandlers = null;
    }
    if (activePopover && activePopover.parentNode) {
      activePopover.parentNode.removeChild(activePopover);
    }
    activePopover = null;
    activePopoverAnchor = null;
  }

  function openXrLayoutInfoPopover(anchorEl) {
    if (!anchorEl) return;
    if (activePopover && activePopoverAnchor === anchorEl) {
      closePopover();
      return;
    }
    closePopover();

    const pop = document.createElement("div");
    pop.className = "sjs-ed-xr-popover";
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", "XRQT Unity Interpretation: Pages and Panels");
    pop.innerHTML =
      '<div class="sjs-ed-xr-popover-head">' +
      '<span class="sjs-ed-xr-popover-title">XRQT Unity Interpretation</span>' +
      '<button type="button" class="sjs-ed-icon-btn sjs-ed-xr-popover-close" title="Close">' +
      Icons.ui("close") +
      "</button></div>" +
      '<ul class="sjs-ed-xr-popover-list">' +
      "<li><strong>Pages</strong> are interpreted as logical groups; the page title can optionally be displayed in Unity. Elements placed directly on a page appear one at a time.</li>" +
      "<li><strong>Panels</strong> are interpreted as a single screen — use a Panel to display multiple elements together on one screen in Unity.</li>" +
      "<li><strong>Nesting limit:</strong> Only <strong>1 panel level deep</strong> is supported; nested panels are flattened into the outer panel in Unity.</li>" +
      "</ul>";

    pop.style.visibility = "hidden";
    document.body.appendChild(pop);

    const anchorRect = anchorEl.getBoundingClientRect();
    const popRect = pop.getBoundingClientRect();
    const margin = 12;
    let top = anchorRect.bottom + 6;
    if (top + popRect.height > window.innerHeight - margin && anchorRect.top - popRect.height - 6 >= margin) {
      top = anchorRect.top - popRect.height - 6;
    }
    let left = anchorRect.left;
    if (left + popRect.width > window.innerWidth - margin) {
      left = window.innerWidth - popRect.width - margin;
    }
    if (left < margin) left = margin;

    pop.style.top = Math.round(top) + "px";
    pop.style.left = Math.round(left) + "px";
    pop.style.visibility = "";

    activePopover = pop;
    activePopoverAnchor = anchorEl;

    pop.querySelector(".sjs-ed-xr-popover-close").addEventListener("click", closePopover);

    const onDocMouseDown = function (ev) {
      if (pop.contains(ev.target) || anchorEl.contains(ev.target)) return;
      closePopover();
    };
    const onKeyDown = function (ev) {
      if (ev.key === "Escape") closePopover();
    };
    const onResize = function () {
      closePopover();
    };
    document.addEventListener("mousedown", onDocMouseDown, true);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onResize);
    popoverDocHandlers = {
      onDocMouseDown: onDocMouseDown,
      onKeyDown: onKeyDown,
      onResize: onResize
    };
  }

  function closeModal() {
    if (activeBackdrop && activeBackdrop.parentNode) {
      activeBackdrop.parentNode.removeChild(activeBackdrop);
    }
    activeBackdrop = null;
  }

  function openModal(opts) {
    closeModal();
    const backdrop = document.createElement("div");
    backdrop.className = "sjs-ed-modal-backdrop";
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");

    const dialog = document.createElement("div");
    dialog.className = "sjs-ed-modal " + (opts.sizeClass || "");

    const header = document.createElement("div");
    header.className = "sjs-ed-modal-header";
    header.innerHTML =
      '<div class="sjs-ed-modal-title">' +
      Schema.escapeHtml(opts.title || "Dialog") +
      '</div><button type="button" class="sjs-ed-icon-btn sjs-ed-modal-close" title="Close">' +
      Icons.ui("close") +
      "</button>";

    const body = document.createElement("div");
    body.className = "sjs-ed-modal-body";
    if (typeof opts.bodyHtml === "string") {
      body.innerHTML = opts.bodyHtml;
    } else if (opts.bodyEl) {
      body.appendChild(opts.bodyEl);
    }

    const footer = document.createElement("div");
    footer.className = "sjs-ed-modal-footer";

    (opts.buttons || []).forEach(function (btnCfg) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sjs-ed-btn " + (btnCfg.cls || "sjs-ed-btn-secondary");
      btn.textContent = btnCfg.label;
      btn.addEventListener("click", function () {
        if (btnCfg.onClick) {
          const res = btnCfg.onClick(dialog, closeModal);
          if (res !== false && btnCfg.closeOnClick !== false) closeModal();
        } else {
          closeModal();
        }
      });
      footer.appendChild(btn);
    });

    dialog.appendChild(header);
    dialog.appendChild(body);
    if ((opts.buttons || []).length > 0) {
      dialog.appendChild(footer);
    }
    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);
    activeBackdrop = backdrop;

    header.querySelector(".sjs-ed-modal-close").addEventListener("click", closeModal);
    backdrop.addEventListener("click", function (ev) {
      if (ev.target === backdrop && !opts.preventBackdropClose) closeModal();
    });

    if (typeof opts.onMount === "function") {
      opts.onMount(dialog, closeModal);
    }
    return dialog;
  }

  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape" && activeBackdrop) {
      closeModal();
    }
  });

  // Expression Builder Helpers
  const EXPR_OPERATORS = [
    { op: "=", label: "equals (=)", needsValue: true },
    { op: "!=", label: "not equals (!=)", needsValue: true },
    { op: "empty", label: "is empty", needsValue: false },
    { op: "notempty", label: "is not empty", needsValue: false },
    { op: ">", label: "greater than (>)", needsValue: true },
    { op: ">=", label: "greater or equal (>=)", needsValue: true },
    { op: "<", label: "less than (<)", needsValue: true },
    { op: "<=", label: "less or equal (<=)", needsValue: true },
    { op: "contains", label: "contains", needsValue: true },
    { op: "notcontains", label: "does not contain", needsValue: true },
    { op: "anyof", label: "any of (array)", needsValue: true },
    { op: "allof", label: "all of (array)", needsValue: true }
  ];

  const BUILTIN_FUNCTIONS = [
    { sig: "iif({q1} = 'yes', 10, 0)", label: "iif(cond, a, b)" },
    { sig: "age({birthDate})", label: "age(date)" },
    { sig: "today()", label: "today()" },
    { sig: "currentDate()", label: "currentDate()" },
    { sig: "sumInArray({matrix}, 'col')", label: "sumInArray()" },
    { sig: "countInArray({matrix}, 'col')", label: "countInArray()" },
    { sig: "avgInArray({matrix}, 'col')", label: "avgInArray()" },
    { sig: "minInArray({matrix}, 'col')", label: "minInArray()" },
    { sig: "maxInArray({matrix}, 'col')", label: "maxInArray()" },
    { sig: "round({score}, 2)", label: "round(val, dec)" }
  ];

  function formatExpressionValue(val, op) {
    const trimmed = String(val || "").trim();
    if (op === "anyof" || op === "allof") {
      if (trimmed.startsWith("[") && trimmed.endsWith("]")) return trimmed;
      const parts = trimmed.split(",").map(function (s) {
        const t = s.trim();
        if (!t) return null;
        if (/^-?\d+(\.\d+)?$/.test(t) || t === "true" || t === "false") return t;
        return "'" + t.replace(/'/g, "\\'") + "'";
      }).filter(Boolean);
      return "[" + parts.join(", ") + "]";
    }
    if (!trimmed) return "''";
    if (trimmed.startsWith("{") && trimmed.endsWith("}")) return trimmed;
    if (/^-?\d+(\.\d+)?$/.test(trimmed)) return trimmed;
    if (trimmed === "true" || trimmed === "false") return trimmed;
    if ((trimmed.startsWith("'") && trimmed.endsWith("'")) || (trimmed.startsWith('"') && trimmed.endsWith('"'))) {
      return trimmed;
    }
    return "'" + trimmed.replace(/'/g, "\\'") + "'";
  }

  function buildExpressionFromClauses(clauses, joiner) {
    const parts = clauses
      .filter(function (c) { return c.question; })
      .map(function (c) {
        const opDef = EXPR_OPERATORS.find(function (o) { return o.op === c.operator; }) || EXPR_OPERATORS[0];
        if (!opDef.needsValue) {
          return "{" + c.question + "} " + c.operator;
        }
        return "{" + c.question + "} " + c.operator + " " + formatExpressionValue(c.value, c.operator);
      });
    return parts.join(" " + (joiner || "and") + " ");
  }

  function tryParseSimpleClauses(expr) {
    if (!expr || !String(expr).trim()) {
      return { joiner: "and", clauses: [{ question: "", operator: "=", value: "" }] };
    }
    const text = String(expr).trim();
    const joiner = /\s+or\s+/i.test(text) && !/\s+and\s+/i.test(text) ? "or" : "and";
    if (/\s+and\s+/i.test(text) && /\s+or\s+/i.test(text)) {
      return null; // Mixed logical precedence -> keep raw editor primary
    }
    const splitRe = joiner === "or" ? /\s+or\s+/i : /\s+and\s+/i;
    const rawParts = text.split(splitRe);
    const clauses = [];
    for (let i = 0; i < rawParts.length; i++) {
      const part = rawParts[i].trim();
      const unary = part.match(/^\{([a-zA-Z0-9_.\-]+)\}\s+(empty|notempty)$/i);
      if (unary) {
        clauses.push({ question: unary[1], operator: unary[2].toLowerCase(), value: "" });
        continue;
      }
      const binary = part.match(/^\{([a-zA-Z0-9_.\-]+)\}\s*(=|!=|>=|<=|>|<|contains|notcontains|anyof|allof)\s*(.+)$/i);
      if (binary) {
        let val = binary[3].trim();
        if ((val.startsWith("'") && val.endsWith("'")) || (val.startsWith('"') && val.endsWith('"'))) {
          val = val.slice(1, -1);
        }
        clauses.push({ question: binary[1], operator: binary[2].toLowerCase(), value: val });
        continue;
      }
      return null;
    }
    return { joiner: joiner, clauses: clauses };
  }

  function openExpressionBuilder(opts) {
    const survey = SurveyEditor.State.getSurvey();
    const questions = Schema.getAllQuestionDescriptors(survey);
    const initialExpr = opts.value || "";
    const parsed = tryParseSimpleClauses(initialExpr);

    const state = {
      joiner: parsed ? parsed.joiner : "and",
      clauses: parsed ? parsed.clauses : [{ question: questions[0] ? questions[0].name : "", operator: "=", value: "" }],
      rawExpr: initialExpr,
      mode: parsed ? "visual" : "raw"
    };

    const wrap = document.createElement("div");
    wrap.className = "sjs-ed-expr-builder";

    function renderBuilder() {
      const check = Schema.validateExpressionSyntax(state.rawExpr);
      let html = '<div class="sjs-ed-expr-tabs">';
      html += '<button type="button" class="sjs-ed-pill-btn ' + (state.mode === "visual" ? "active" : "") + '" data-mode="visual">Visual Builder</button>';
      html += '<button type="button" class="sjs-ed-pill-btn ' + (state.mode === "raw" ? "active" : "") + '" data-mode="raw">Raw Expression</button>';
      html += "</div>";

      if (state.mode === "visual") {
        html += '<div class="sjs-ed-expr-joiner">';
        html += '<span>Match</span>';
        html += '<select class="sjs-ed-select sjs-ed-expr-joiner-sel">';
        html += '<option value="and"' + (state.joiner === "and" ? " selected" : "") + ">ALL conditions (AND)</option>";
        html += '<option value="or"' + (state.joiner === "or" ? " selected" : "") + ">ANY condition (OR)</option>";
        html += "</select>";
        html += "</div>";

        html += '<div class="sjs-ed-expr-clauses">';
        state.clauses.forEach(function (clause, idx) {
          const qDesc = questions.find(function (q) { return q.name === clause.question; });
          const opDef = EXPR_OPERATORS.find(function (o) { return o.op === clause.operator; }) || EXPR_OPERATORS[0];
          html += '<div class="sjs-ed-expr-clause" data-idx="' + idx + '">';
          html += '<select class="sjs-ed-select sjs-ed-clause-q">';
          html += '<option value="">-- Select Question / Variable --</option>';
          questions.forEach(function (q) {
            const sel = q.name === clause.question ? " selected" : "";
            html += '<option value="' + Schema.escapeHtml(q.name) + '"' + sel + ">" + Schema.escapeHtml(q.name + " (" + q.title + ")") + "</option>";
          });
          if (clause.question && !qDesc) {
            html += '<option value="' + Schema.escapeHtml(clause.question) + '" selected>' + Schema.escapeHtml(clause.question) + " (custom)</option>";
          }
          html += "</select>";

          html += '<select class="sjs-ed-select sjs-ed-clause-op">';
          EXPR_OPERATORS.forEach(function (o) {
            html += '<option value="' + o.op + '"' + (o.op === clause.operator ? " selected" : "") + ">" + Schema.escapeHtml(o.label) + "</option>";
          });
          html += "</select>";

          if (opDef.needsValue) {
            if (qDesc && qDesc.choices && qDesc.choices.length > 0 && clause.operator !== "anyof" && clause.operator !== "allof") {
              html += '<select class="sjs-ed-select sjs-ed-clause-val-preset">';
              html += '<option value="">-- Pick Choice or Type --</option>';
              qDesc.choices.forEach(function (c) {
                const cVal = String(c.value);
                html += '<option value="' + Schema.escapeHtml(cVal) + '"' + (String(clause.value) === cVal ? " selected" : "") + ">" + Schema.escapeHtml(c.text + " [" + cVal + "]") + "</option>";
              });
              html += "</select>";
            }
            html += '<textarea rows="1" class="sjs-ed-input sjs-ed-autogrow sjs-ed-clause-val" placeholder="Value or {question}">' + Schema.escapeHtml(clause.value) + "</textarea>";
          }

          html += '<button type="button" class="sjs-ed-icon-btn sjs-ed-clause-del" title="Remove condition">' + Icons.ui("trash") + "</button>";
          html += "</div>";
        });
        html += "</div>";
        html += '<button type="button" class="sjs-ed-btn sjs-ed-btn-secondary sjs-ed-btn-sm sjs-ed-add-clause">' + Icons.ui("plus") + " Add Condition</button>";
      } else {
        html += '<div class="sjs-ed-expr-chips">';
        html += '<div class="sjs-ed-chip-group"><span class="sjs-ed-chip-lbl">Insert Question:</span>';
        questions.slice(0, 12).forEach(function (q) {
          html += '<button type="button" class="sjs-ed-chip" data-insert="{' + Schema.escapeHtml(q.name) + '}">{' + Schema.escapeHtml(q.name) + "}</button>";
        });
        html += "</div>";
        html += '<div class="sjs-ed-chip-group"><span class="sjs-ed-chip-lbl">Functions:</span>';
        BUILTIN_FUNCTIONS.forEach(function (fn) {
          html += '<button type="button" class="sjs-ed-chip" data-insert="' + Schema.escapeHtml(fn.sig) + '">' + Schema.escapeHtml(fn.label) + "</button>";
        });
        html += "</div></div>";
      }

      html += '<div class="sjs-ed-field-block">';
      html += '<label class="sjs-ed-label">Generated / Raw Expression</label>';
      html += '<textarea class="sjs-ed-textarea sjs-ed-mono sjs-ed-autogrow sjs-ed-expr-raw" data-multiline spellcheck="false" rows="3" placeholder="e.g. {age} >= 18 and {country} = \'DE\'">' + Schema.escapeHtml(state.rawExpr) + "</textarea>";
      if (check.valid) {
        html += '<div class="sjs-ed-status-ok">' + Icons.ui("check") + " Valid SurveyJS expression syntax</div>";
      } else {
        html += '<div class="sjs-ed-status-err">' + Icons.ui("warning") + " Syntax error: " + Schema.escapeHtml(check.error) + "</div>";
      }
      html += "</div>";

      wrap.innerHTML = html;

      wrap.querySelectorAll("[data-mode]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          const nextMode = btn.getAttribute("data-mode");
          if (nextMode === "visual") {
            const reparsed = tryParseSimpleClauses(state.rawExpr);
            if (reparsed) {
              state.joiner = reparsed.joiner;
              state.clauses = reparsed.clauses;
            }
          }
          state.mode = nextMode;
          renderBuilder();
        });
      });

      const joinerSel = wrap.querySelector(".sjs-ed-expr-joiner-sel");
      if (joinerSel) {
        joinerSel.addEventListener("change", function () {
          state.joiner = joinerSel.value;
          state.rawExpr = buildExpressionFromClauses(state.clauses, state.joiner);
          renderBuilder();
        });
      }

      wrap.querySelectorAll(".sjs-ed-expr-clause").forEach(function (row) {
        const idx = Number(row.getAttribute("data-idx"));
        const qSel = row.querySelector(".sjs-ed-clause-q");
        const opSel = row.querySelector(".sjs-ed-clause-op");
        const valPreset = row.querySelector(".sjs-ed-clause-val-preset");
        const valInput = row.querySelector(".sjs-ed-clause-val");
        const delBtn = row.querySelector(".sjs-ed-clause-del");

        qSel.addEventListener("change", function () {
          state.clauses[idx].question = qSel.value;
          state.rawExpr = buildExpressionFromClauses(state.clauses, state.joiner);
          renderBuilder();
        });
        opSel.addEventListener("change", function () {
          state.clauses[idx].operator = opSel.value;
          state.rawExpr = buildExpressionFromClauses(state.clauses, state.joiner);
          renderBuilder();
        });
        if (valPreset) {
          valPreset.addEventListener("change", function () {
            if (valPreset.value !== "") {
              state.clauses[idx].value = valPreset.value;
              state.rawExpr = buildExpressionFromClauses(state.clauses, state.joiner);
              renderBuilder();
            }
          });
        }
        if (valInput) {
          valInput.addEventListener("input", function () {
            state.clauses[idx].value = valInput.value;
            state.rawExpr = buildExpressionFromClauses(state.clauses, state.joiner);
            const rawEl = wrap.querySelector(".sjs-ed-expr-raw");
            if (rawEl) {
              rawEl.value = state.rawExpr;
              SurveyEditor.Autogrow.fit(rawEl);
            }
            updateValidationOnly();
          });
        }
        delBtn.addEventListener("click", function () {
          if (state.clauses.length <= 1) {
            state.clauses[0] = { question: "", operator: "=", value: "" };
          } else {
            state.clauses.splice(idx, 1);
          }
          state.rawExpr = buildExpressionFromClauses(state.clauses, state.joiner);
          renderBuilder();
        });
      });

      const addBtn = wrap.querySelector(".sjs-ed-add-clause");
      if (addBtn) {
        addBtn.addEventListener("click", function () {
          state.clauses.push({ question: questions[0] ? questions[0].name : "", operator: "=", value: "" });
          state.rawExpr = buildExpressionFromClauses(state.clauses, state.joiner);
          renderBuilder();
        });
      }

      wrap.querySelectorAll(".sjs-ed-chip").forEach(function (chip) {
        chip.addEventListener("click", function () {
          const ins = chip.getAttribute("data-insert");
          const rawEl = wrap.querySelector(".sjs-ed-expr-raw");
          if (!rawEl) return;
          const start = rawEl.selectionStart || rawEl.value.length;
          const end = rawEl.selectionEnd || rawEl.value.length;
          rawEl.value = rawEl.value.slice(0, start) + ins + rawEl.value.slice(end);
          state.rawExpr = rawEl.value;
          SurveyEditor.Autogrow.fit(rawEl);
          rawEl.focus();
          updateValidationOnly();
        });
      });

      const rawBox = wrap.querySelector(".sjs-ed-expr-raw");
      if (rawBox) {
        rawBox.addEventListener("input", function () {
          state.rawExpr = rawBox.value;
          updateValidationOnly();
        });
      }
    }

    function updateValidationOnly() {
      const check = Schema.validateExpressionSyntax(state.rawExpr);
      const okEl = wrap.querySelector(".sjs-ed-status-ok, .sjs-ed-status-err");
      if (!okEl) return;
      if (check.valid) {
        okEl.className = "sjs-ed-status-ok";
        okEl.innerHTML = Icons.ui("check") + " Valid SurveyJS expression syntax";
      } else {
        okEl.className = "sjs-ed-status-err";
        okEl.innerHTML = Icons.ui("warning") + " Syntax error: " + Schema.escapeHtml(check.error);
      }
    }

    renderBuilder();

    openModal({
      title: opts.title || "Expression Builder",
      sizeClass: "sjs-ed-modal-lg",
      bodyEl: wrap,
      buttons: [
        {
          label: "Clear",
          cls: "sjs-ed-btn-danger",
          onClick: function () {
            if (opts.onApply) opts.onApply("");
          }
        },
        { label: "Cancel", cls: "sjs-ed-btn-secondary" },
        {
          label: "Apply Expression",
          cls: "sjs-ed-btn-primary",
          onClick: function () {
            if (opts.onApply) opts.onApply(state.rawExpr.trim());
          }
        }
      ]
    });
  }

  function openFastEntryModal(items, onApply, opts) {
    opts = opts || {};
    const isRatingItem = Boolean(opts.isRatingItem);

    const lines = (items || []).map(function (it) {
      const val = it.value !== undefined ? String(it.value) : "";
      const locTxt = Schema.getLocalizableString(it, "text");
      const rawTxt = locTxt ? (locTxt.getLocaleText("") || "") : (it.text !== undefined ? String(it.text) : "");
      if (isRatingItem) {
        const cleanTxt = rawTxt.trim();
        return cleanTxt && cleanTxt !== val ? val + "|" + cleanTxt : val;
      }
      const txt = rawTxt && rawTxt !== val ? rawTxt : "";
      return txt ? val + "|" + txt : val;
    });

    const helpHtml = isRatingItem
      ? '<p class="sjs-ed-help-text">Enter one rating item per line. Use <code>value|Display Label</code> (e.g. <code>1|Min+</code>), or enter a plain <code>value</code> (e.g. <code>2</code>) for an unlabeled step.</p>'
      : '<p class="sjs-ed-help-text">Enter one choice per line. Use <code>value|Display Text</code> to separate the stored value from the display label, or enter plain text for both.</p>';
    const placeholderAttr = isRatingItem
      ? "1|Min+&#10;2&#10;3&#10;4&#10;5|Max"
      : "choice1|First Choice&#10;choice2|Second Choice";

    const wrap = document.createElement("div");
    wrap.innerHTML =
      helpHtml +
      '<textarea class="sjs-ed-textarea sjs-ed-mono sjs-ed-autogrow sjs-ed-fast-entry" data-multiline spellcheck="false" rows="10" placeholder="' + placeholderAttr + '">' +
      Schema.escapeHtml(lines.join("\n")) +
      "</textarea>";

    openModal({
      title: isRatingItem ? "Fast Entry — Bulk Edit Rate Values" : "Fast Entry — Bulk Edit Choices",
      sizeClass: "sjs-ed-modal-md",
      bodyEl: wrap,
      buttons: [
        { label: "Cancel", cls: "sjs-ed-btn-secondary" },
        {
          label: "Apply Choices",
          cls: "sjs-ed-btn-primary",
          onClick: function (dialog) {
            const raw = dialog.querySelector(".sjs-ed-fast-entry").value;
            const parsed = raw
              .split(/\r?\n/)
              .map(function (line) { return line.trim(); })
              .filter(Boolean)
              .map(function (line, lineIdx) {
                const pipeIdx = line.indexOf("|");
                if (pipeIdx === -1) {
                  if (isRatingItem) {
                    return Schema.isCanonicalNumberString(line) ? Number(line) : line;
                  }
                  return { value: line };
                }
                const vRaw = line.slice(0, pipeIdx).trim();
                const tTrim = line.slice(pipeIdx + 1).trim();
                const hasVal = vRaw !== "";
                const vParsed = Schema.isCanonicalNumberString(vRaw) ? Number(vRaw) : vRaw;
                if (isRatingItem) {
                  const finalVal = hasVal ? vParsed : (lineIdx + 1);
                  const rawLabel = line.slice(pipeIdx + 1);
                  if (tTrim === "" || rawLabel === String(finalVal)) {
                    return finalVal;
                  }
                  return { value: finalVal, text: rawLabel };
                }
                if (tTrim === "") {
                  return { value: hasVal ? vParsed : "" };
                }
                if (!hasVal) return { value: tTrim };
                return String(vParsed) === tTrim ? { value: vParsed } : { value: vParsed, text: tTrim };
              });
            onApply(isRatingItem ? Schema.normalizeRateValues(parsed) : parsed);
          }
        }
      ]
    });
  }

  function openNewSurveyModal() {
    const State = SurveyEditor.State;
    const editorMode = State.getEditorMode ? State.getEditorMode() : "xrtoolkit";
    const templates = State.TEMPLATES;
    const wrap = document.createElement("div");
    wrap.className = "sjs-ed-template-grid";
    Object.keys(templates).forEach(function (key) {
      const tpl = templates[key];
      if (editorMode === "xrtoolkit" && !tpl.xrCompatible) return;
      const card = document.createElement("button");
      card.type = "button";
      card.className = "sjs-ed-template-card";
      card.innerHTML =
        '<div class="sjs-ed-template-title">' + Schema.escapeHtml(tpl.name) + "</div>" +
        '<div class="sjs-ed-template-desc">' + Schema.escapeHtml(tpl.description) + "</div>";
      card.addEventListener("click", function () {
        State.loadSurveyJSON(tpl.json, "New: " + tpl.name);
        closeModal();
      });
      wrap.appendChild(card);
    });

    openModal({
      title: editorMode === "xrtoolkit" ? "Create New Survey (XRToolkit Support)" : "Create New Survey",
      sizeClass: "sjs-ed-modal-md",
      bodyEl: wrap,
      buttons: [{ label: "Cancel", cls: "sjs-ed-btn-secondary" }]
    });
  }

  function openXrExportWarningModal(unsupportedList, onConfirmExport) {
    const wrap = document.createElement("div");
    let listHtml = '<ul class="sjs-ed-xr-warn-list">';
    unsupportedList.forEach(function (item) {
      const phase4Note = Schema.isElementPhase4InXr && Schema.isElementPhase4InXr(item.type) ? " — <em>Phase 4 / no VR-UI prefab yet</em>" : "";
      listHtml +=
        "<li><code>" +
        Schema.escapeHtml(item.name) +
        "</code> — <strong>" +
        Schema.escapeHtml(Schema.getTypeLabel(item.type)) +
        "</strong> (<code>" +
        Schema.escapeHtml(item.type) +
        "</code> on " +
        Schema.escapeHtml(item.pageName) +
        ")" +
        phase4Note +
        "</li>";
    });
    listHtml += "</ul>";

    const supportedNames = Schema.XRTOOLKIT_CONFIG.supportedElementTypes
      .concat(["page"])
      .map(function (t) { return "<code>" + Schema.escapeHtml(t) + "</code>"; })
      .join(", ");

    wrap.innerHTML =
      '<div class="sjs-ed-xr-modal-note">' +
      Icons.ui("warning") +
      "<span>This survey contains <strong>" +
      unsupportedList.length +
      "</strong> element(s) without VR-UI support in <strong>XRToolkit Support</strong> mode (supported: " +
      supportedNames +
      "):</span></div>" +
      listHtml +
      '<p class="sjs-ed-help-text">Exporting keeps your JSON unchanged. You can export as-is or cancel to convert/remove unsupported questions first.</p>';

    openModal({
      title: "XRToolkit Compatibility Warning",
      sizeClass: "sjs-ed-modal-md",
      bodyEl: wrap,
      buttons: [
        { label: "Cancel", cls: "sjs-ed-btn-secondary" },
        {
          label: "Export Anyway",
          cls: "sjs-ed-btn-primary",
          onClick: function () {
            if (onConfirmExport) onConfirmExport();
          }
        }
      ]
    });
  }

  SurveyEditor.Modals = {
    openModal: openModal,
    closeModal: closeModal,
    openXrLayoutInfoPopover: openXrLayoutInfoPopover,
    closePopover: closePopover,
    openExpressionBuilder: openExpressionBuilder,
    openFastEntryModal: openFastEntryModal,
    openNewSurveyModal: openNewSurveyModal,
    openXrExportWarningModal: openXrExportWarningModal,
    buildExpressionFromClauses: buildExpressionFromClauses,
    tryParseSimpleClauses: tryParseSimpleClauses,
    EXPR_OPERATORS: EXPR_OPERATORS
  };
})(window);
