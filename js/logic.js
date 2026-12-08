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
  let subView = "rules"; // "rules" | "calculated" | "triggers" | "diagnostics"
  let filterText = "";

  function collectAllRules(survey) {
    const rules = [];
    if (!survey) return rules;

    const condProps = [
      { key: "visibleIf", action: "Show element when" },
      { key: "enableIf", action: "Enable element when" },
      { key: "requiredIf", action: "Require element when" },
      { key: "resetValueIf", action: "Reset value when" },
      { key: "setValueIf", action: "Set value when" },
      { key: "choicesVisibleIf", action: "Filter choices when" },
      { key: "choicesEnableIf", action: "Enable choices when" },
      { key: "rowsVisibleIf", action: "Filter rows when" },
      { key: "columnsVisibleIf", action: "Filter columns when" }
    ];

    (survey.pages || []).forEach(function (page) {
      condProps.slice(0, 3).forEach(function (cp) {
        if (page[cp.key]) {
          rules.push({
            sourceType: "page",
            targetObj: page,
            targetName: page.name,
            propName: cp.key,
            actionLabel: cp.action + " (Page: " + page.name + ")",
            expression: page[cp.key],
            extra: ""
          });
        }
      });

      Schema.walkElements(page.elements || [], function (el) {
        condProps.forEach(function (cp) {
          if (el[cp.key]) {
            rules.push({
              sourceType: "element",
              targetObj: el,
              targetName: el.name,
              propName: cp.key,
              actionLabel: cp.action + " (" + el.name + ")",
              expression: el[cp.key],
              extra: cp.key === "setValueIf" && el.setValueExpression ? "→ " + el.setValueExpression : ""
            });
          }
        });
      });
    });

    (survey.triggers || []).forEach(function (tr, idx) {
      const tType = tr.getType();
      let summary = tType;
      if (tType === "setvaluetrigger") summary = "Set " + (tr.setToName || "?") + " = " + JSON.stringify(tr.setValue);
      else if (tType === "copyvaluetrigger") summary = "Copy " + (tr.fromName || "?") + " → " + (tr.setToName || "?");
      else if (tType === "skiptrigger") summary = "Skip to " + (tr.gotoName || "?");
      else if (tType === "completetrigger") summary = "Complete Survey (Next becomes Complete on this page)";
      else if (tType === "runexpressiontrigger") summary = "Run " + (tr.runExpression || "?") + (tr.setToName ? " → " + tr.setToName : "");
      else if (tType === "visibletrigger") summary = "Show pages/questions (hide again when false)";

      rules.push({
        sourceType: "trigger",
        triggerObj: tr,
        triggerIndex: idx,
        targetName: tr.setToName || tr.gotoName || "Survey",
        propName: tType,
        actionLabel: "Trigger: " + summary,
        expression: tr.expression || "",
        extra: ""
      });
    });

    return rules;
  }

  function openNewRuleWizard() {
    const survey = State.getSurvey();
    const questions = Schema.getAllQuestionDescriptors(survey);
    const pages = survey.pages || [];

    const draft = {
      expression: questions[0] ? "{" + questions[0].name + "} notempty" : "",
      actionType: "visibleIf",
      targetName: (questions[1] && questions[1].name) || (questions[0] && questions[0].name) || (pages[0] && pages[0].name) || "",
      fromName: (questions[0] && questions[0].name) || "",
      setValue: "",
      setExpression: ""
    };

    const wrap = document.createElement("div");

    function renderWizard() {
      const allTargets = pages.map(function (p) { return { name: p.name, label: "[Page] " + (p.title || p.name) }; })
        .concat(questions.map(function (q) { return { name: q.name, label: q.name + " (" + q.title + ")" }; }));

      let html = '<div class="sjs-ed-field-block">';
      html += '<label class="sjs-ed-label">IF Condition Expression</label>';
      html += '<div class="sjs-ed-input-group">';
      html += '<textarea rows="1" class="sjs-ed-input sjs-ed-mono sjs-ed-wiz-expr sjs-ed-autogrow" placeholder="{q1} = \'yes\'">' + Schema.escapeHtml(draft.expression) + '</textarea>';
      html += '<button type="button" class="sjs-ed-btn sjs-ed-btn-secondary sjs-ed-btn-sm sjs-ed-wiz-wand">' + Icons.ui("wand") + " Visual Builder</button>";
      html += "</div></div>";

      html += '<div class="sjs-ed-field-block">';
      html += '<label class="sjs-ed-label">THEN Action</label>';
      html += '<select class="sjs-ed-select sjs-ed-wiz-action">';
      html += '<option value="visibleIf"' + (draft.actionType === "visibleIf" ? " selected" : "") + ">Show Element / Page (visibleIf)</option>";
      // Element-level enableIf is not evaluated by XRQT (VR shows only active questions): offered in "All" mode only.
      if (State.getEditorMode() !== "xrtoolkit") {
        html += '<option value="enableIf"' + (draft.actionType === "enableIf" ? " selected" : "") + ">Enable Element / Page (enableIf)</option>";
      }
      html += '<option value="requiredIf"' + (draft.actionType === "requiredIf" ? " selected" : "") + ">Make Element Required (requiredIf)</option>";
      html += '<option value="resetValueIf"' + (draft.actionType === "resetValueIf" ? " selected" : "") + ">Reset Element Value (resetValueIf)</option>";
      html += '<option value="setvaluetrigger"' + (draft.actionType === "setvaluetrigger" ? " selected" : "") + ">Trigger: Set Question Value</option>";
      html += '<option value="copyvaluetrigger"' + (draft.actionType === "copyvaluetrigger" ? " selected" : "") + ">Trigger: Copy Value From Question</option>";
      html += '<option value="skiptrigger"' + (draft.actionType === "skiptrigger" ? " selected" : "") + ">Trigger: Skip To Question</option>";
      html += '<option value="completetrigger"' + (draft.actionType === "completetrigger" ? " selected" : "") + ">Trigger: Complete Survey</option>";
      html += '<option value="runexpressiontrigger"' + (draft.actionType === "runexpressiontrigger" ? " selected" : "") + ">Trigger: Run Expression</option>";
      html += "</select></div>";

      if (draft.actionType !== "completetrigger") {
        const list = ["visibleIf", "enableIf", "requiredIf"].indexOf(draft.actionType) !== -1 ? allTargets : questions.map(function (q) { return { name: q.name, label: q.name + " (" + q.title + ")" }; });
        html += '<div class="sjs-ed-field-block">';
        html += '<label class="sjs-ed-label">' + (draft.actionType === "copyvaluetrigger" ? "Target Question (setToName)" : "Target Element") + "</label>";
        html += '<select class="sjs-ed-select sjs-ed-wiz-target">';
        list.forEach(function (t) {
          html += '<option value="' + Schema.escapeHtml(t.name) + '"' + (t.name === draft.targetName ? " selected" : "") + ">" + Schema.escapeHtml(t.label) + "</option>";
        });
        html += "</select></div>";
      }

      if (draft.actionType === "setvaluetrigger") {
        html += '<div class="sjs-ed-field-block"><label class="sjs-ed-label">Value to Assign</label>';
        html += '<textarea rows="1" class="sjs-ed-input sjs-ed-wiz-setval sjs-ed-autogrow" placeholder="Literal value, number, or JSON">' + Schema.escapeHtml(draft.setValue) + '</textarea></div>';
      } else if (draft.actionType === "copyvaluetrigger") {
        html += '<div class="sjs-ed-field-block"><label class="sjs-ed-label">Source Question (fromName)</label>';
        html += '<select class="sjs-ed-select sjs-ed-wiz-from">';
        questions.forEach(function (q) {
          html += '<option value="' + Schema.escapeHtml(q.name) + '"' + (q.name === draft.fromName ? " selected" : "") + ">" + Schema.escapeHtml(q.name + " (" + q.title + ")") + "</option>";
        });
        html += "</select></div>";
      } else if (draft.actionType === "runexpressiontrigger") {
        html += '<div class="sjs-ed-field-block"><label class="sjs-ed-label">Expression to Run</label>';
        html += '<textarea rows="1" class="sjs-ed-input sjs-ed-mono sjs-ed-wiz-runexpr sjs-ed-autogrow" placeholder="{price} * 0.9">' + Schema.escapeHtml(draft.setExpression) + '</textarea></div>';
      }

      wrap.innerHTML = html;

      wrap.querySelector(".sjs-ed-wiz-expr").addEventListener("input", function (ev) {
        draft.expression = ev.target.value;
      });
      wrap.querySelector(".sjs-ed-wiz-wand").addEventListener("click", function () {
        const curExpr = draft.expression;
        Modals.openExpressionBuilder({
          title: "Rule Condition",
          value: curExpr,
          onApply: function (expr) {
            draft.expression = expr;
            openNewRuleWizardWithDraft(draft);
          }
        });
      });
      wrap.querySelector(".sjs-ed-wiz-action").addEventListener("change", function (ev) {
        draft.actionType = ev.target.value;
        renderWizard();
      });
      const tSel = wrap.querySelector(".sjs-ed-wiz-target");
      if (tSel) {
        tSel.addEventListener("change", function () { draft.targetName = tSel.value; });
      }
      const svIn = wrap.querySelector(".sjs-ed-wiz-setval");
      if (svIn) {
        svIn.addEventListener("input", function () { draft.setValue = svIn.value; });
      }
      const frSel = wrap.querySelector(".sjs-ed-wiz-from");
      if (frSel) {
        frSel.addEventListener("change", function () { draft.fromName = frSel.value; });
      }
      const reIn = wrap.querySelector(".sjs-ed-wiz-runexpr");
      if (reIn) {
        reIn.addEventListener("input", function () { draft.setExpression = reIn.value; });
      }
    }

    function openNewRuleWizardWithDraft(savedDraft) {
      Object.assign(draft, savedDraft);
      Modals.openModal({
        title: "Add Conditional Logic Rule",
        sizeClass: "sjs-ed-modal-md",
        bodyEl: wrap,
        buttons: [
          { label: "Cancel", cls: "sjs-ed-btn-secondary" },
          {
            label: "Save Rule",
            cls: "sjs-ed-btn-primary",
            onClick: function () {
              if (!draft.expression.trim()) return false;
              const target = Schema.findElementByName(survey, draft.targetName);
              if (["visibleIf", "enableIf", "requiredIf", "resetValueIf"].indexOf(draft.actionType) !== -1) {
                if (target) target[draft.actionType] = draft.expression.trim();
              } else {
                const tr = Survey.Serializer.createClass(draft.actionType);
                if (!tr) return false;
                tr.expression = draft.expression.trim();
                if (draft.actionType === "setvaluetrigger") {
                  tr.setToName = draft.targetName;
                  let v = draft.setValue;
                  if (v === "true") v = true;
                  else if (v === "false") v = false;
                  else if (/^-?\d+(\.\d+)?$/.test(v)) v = Number(v);
                  tr.setValue = v;
                } else if (draft.actionType === "copyvaluetrigger") {
                  tr.fromName = draft.fromName;
                  tr.setToName = draft.targetName;
                } else if (draft.actionType === "skiptrigger") {
                  tr.gotoName = draft.targetName;
                } else if (draft.actionType === "runexpressiontrigger") {
                  tr.setToName = draft.targetName;
                  tr.runExpression = draft.setExpression;
                }
                survey.triggers.push(tr);
              }
              State.commitChange("Add Logic Rule");
            }
          }
        ]
      });
      renderWizard();
    }

    openNewRuleWizardWithDraft(draft);
  }

  function renderRulesView(survey) {
    const isXrMode = State.getEditorMode() === "xrtoolkit";
    const rules = collectAllRules(survey).filter(function (r) {
      if (!filterText) return true;
      const q = filterText.toLowerCase();
      return (
        r.actionLabel.toLowerCase().indexOf(q) !== -1 ||
        r.expression.toLowerCase().indexOf(q) !== -1 ||
        r.targetName.toLowerCase().indexOf(q) !== -1
      );
    });

    let html = '<div class="sjs-ed-logic-section">';
    html += '<div class="sjs-ed-logic-head">';
    html += '<div><h3>Conditional Rules & Branching</h3><p class="sjs-ed-help-text">Manage all <code>visibleIf</code>, <code>enableIf</code>, <code>requiredIf</code>, <code>resetValueIf</code>, and survey <code>triggers</code> in one place.</p></div>';
    html += '<button type="button" class="sjs-ed-btn sjs-ed-btn-primary sjs-ed-add-rule-btn">' + Icons.ui("plus") + " Add Logic Rule</button>";
    html += "</div>";

    if (rules.length === 0) {
      html += '<div class="sjs-ed-empty-box">No conditional logic rules configured yet. Click <strong>+ Add Logic Rule</strong> to create visibility, validation, skip, or trigger rules visually.</div>';
    } else {
      html += '<div class="sjs-ed-rule-list">';
      rules.forEach(function (r, idx) {
        const chk = Schema.validateExpressionSyntax(r.expression);
        html += '<div class="sjs-ed-rule-card" data-rule-idx="' + idx + '">';
        html += '<div class="sjs-ed-rule-top">';
        html += '<span class="sjs-ed-badge logic">' + Schema.escapeHtml(r.propName) + "</span>";
        html += '<strong class="sjs-ed-rule-action">' + Schema.escapeHtml(r.actionLabel) + "</strong>";
        if (isXrMode && r.propName === "enableIf") {
          html += '<span class="sjs-ed-badge xr-warn" title="XRQT shows only active questions; element-level enableIf is not evaluated in Unity">⚠ Ignored in XRToolkit</span>';
        }
        if (r.extra) html += '<span class="sjs-ed-badge">' + Schema.escapeHtml(r.extra) + "</span>";
        html += '<div class="sjs-ed-adorners">';
        html += '<button type="button" class="sjs-ed-btn-xs sjs-ed-rule-edit">' + Icons.ui("wand") + " Edit</button>";
        html += '<button type="button" class="sjs-ed-btn-xs sjs-ed-rule-jump">Inspect</button>';
        html += '<button type="button" class="sjs-ed-icon-btn danger sjs-ed-rule-del" title="Remove rule">' + Icons.ui("trash") + "</button>";
        html += "</div></div>";
        html += '<div class="sjs-ed-rule-expr"><code>IF: ' + Schema.escapeHtml(r.expression || "(empty)") + "</code>";
        if (!chk.valid) {
          html += '<span class="sjs-ed-status-err"> ' + Icons.ui("warning") + " " + Schema.escapeHtml(chk.error) + "</span>";
        }
        html += "</div></div>";
      });
      html += "</div>";
    }
    html += "</div>";

    return {
      html: html,
      bind: function () {
        const addBtn = rootEl.querySelector(".sjs-ed-add-rule-btn");
        if (addBtn) addBtn.addEventListener("click", openNewRuleWizard);
        rootEl.querySelectorAll(".sjs-ed-rule-card").forEach(function (card) {
          const r = rules[Number(card.getAttribute("data-rule-idx"))];
          if (!r) return;
          card.querySelector(".sjs-ed-rule-edit").addEventListener("click", function () {
            Modals.openExpressionBuilder({
              title: "Edit Expression — " + r.actionLabel,
              value: r.expression,
              onApply: function (expr) {
                if (r.sourceType === "trigger") r.triggerObj.expression = expr;
                else r.targetObj[r.propName] = expr;
                State.commitChange("Update Logic Expression");
              }
            });
          });
          card.querySelector(".sjs-ed-rule-jump").addEventListener("click", function () {
            if (r.sourceType === "page") State.selectTarget({ kind: "page", name: r.targetName });
            else if (r.sourceType === "element") State.selectTarget({ kind: "element", name: r.targetName });
            else State.selectTarget({ kind: "survey" });
            State.setActiveTab("designer");
          });
          card.querySelector(".sjs-ed-rule-del").addEventListener("click", function () {
            if (r.sourceType === "trigger") {
              survey.triggers.splice(r.triggerIndex, 1);
            } else {
              r.targetObj[r.propName] = "";
            }
            State.commitChange("Remove Logic Rule");
          });
        });
      }
    };
  }

  function renderCalculatedView(survey) {
    const cvs = survey.calculatedValues || [];
    let html = '<div class="sjs-ed-logic-section">';
    html += '<div class="sjs-ed-logic-head">';
    html += '<div><h3>Calculated Values (<code>calculatedValues</code>)</h3><p class="sjs-ed-help-text">Compute dynamic formulas in real time. Check <strong>Include in Result</strong> to include the variable in exported survey response JSON.</p></div>';
    html += '<button type="button" class="sjs-ed-btn sjs-ed-btn-primary sjs-ed-add-cv">' + Icons.ui("plus") + " Add Calculated Value</button>";
    html += "</div>";

    if (cvs.length === 0) {
      html += '<div class="sjs-ed-empty-box">No calculated values defined.</div>';
    } else {
      html += '<table class="sjs-ed-table"><thead><tr><th>Variable Name</th><th>Expression</th><th>Include Into Result</th><th></th></tr></thead><tbody>';
      cvs.forEach(function (cv, idx) {
        const chk = Schema.validateExpressionSyntax(cv.expression);
        html += '<tr data-cv-idx="' + idx + '">';
        html += '<td><textarea rows="1" class="sjs-ed-input sjs-ed-mono sjs-ed-cv-name sjs-ed-autogrow">' + Schema.escapeHtml(cv.name || "") + '</textarea></td>';
        html += '<td><div class="sjs-ed-input-group"><textarea rows="1" class="sjs-ed-input sjs-ed-mono sjs-ed-cv-expr sjs-ed-autogrow">' + Schema.escapeHtml(cv.expression || "") + '</textarea>';
        html += '<button type="button" class="sjs-ed-icon-btn sjs-ed-cv-wand" title="Open Expression Builder">' + Icons.ui("wand") + "</button></div>";
        if (!chk.valid) html += '<div class="sjs-ed-status-err">' + Schema.escapeHtml(chk.error) + "</div>";
        html += "</td>";
        html += '<td><label class="sjs-ed-mini-chk"><input type="checkbox" class="sjs-ed-cv-inc"' + (cv.includeIntoResult ? " checked" : "") + "> Include</label></td>";
        html += '<td><button type="button" class="sjs-ed-icon-btn danger sjs-ed-cv-del">' + Icons.ui("trash") + "</button></td>";
        html += "</tr>";
      });
      html += "</tbody></table>";
    }
    html += "</div>";

    return {
      html: html,
      bind: function () {
        const addBtn = rootEl.querySelector(".sjs-ed-add-cv");
        if (addBtn) {
          addBtn.addEventListener("click", function () {
            const cv = Survey.Serializer.createClass("calculatedvalue");
            cv.name = Schema.generateUniqueName(survey, "calcVar");
            cv.expression = "";
            cv.includeIntoResult = true;
            survey.calculatedValues.push(cv);
            State.commitChange("Add Calculated Value");
          });
        }
        rootEl.querySelectorAll("[data-cv-idx]").forEach(function (row) {
          const idx = Number(row.getAttribute("data-cv-idx"));
          const cv = survey.calculatedValues[idx];
          if (!cv) return;
          row.querySelector(".sjs-ed-cv-name").addEventListener("change", function (ev) {
            cv.name = ev.target.value.trim();
            State.commitChange("Rename Calculated Value");
          });
          const exprIn = row.querySelector(".sjs-ed-cv-expr");
          exprIn.addEventListener("input", function () {
            cv.expression = exprIn.value;
            State.scheduleDebouncedCommit("Edit Calculated Expression");
          });
          exprIn.addEventListener("blur", function () { State.flushDebouncedCommit(); });
          row.querySelector(".sjs-ed-cv-wand").addEventListener("click", function () {
            Modals.openExpressionBuilder({
              title: "Calculated Value Expression: " + cv.name,
              value: cv.expression || "",
              onApply: function (expr) {
                cv.expression = expr;
                State.commitChange("Update Calculated Expression");
              }
            });
          });
          row.querySelector(".sjs-ed-cv-inc").addEventListener("change", function (ev) {
            cv.includeIntoResult = ev.target.checked;
            State.commitChange("Toggle includeIntoResult");
          });
          row.querySelector(".sjs-ed-cv-del").addEventListener("click", function () {
            survey.calculatedValues.splice(idx, 1);
            State.commitChange("Delete Calculated Value");
          });
        });
      }
    };
  }

  function renderTriggersView(survey) {
    const triggers = survey.triggers || [];
    const triggerClasses = Survey.Serializer.getChildrenClasses("surveytrigger", true) || [];
    const questions = Schema.getAllQuestionDescriptors(survey);

    let html = '<div class="sjs-ed-logic-section">';
    html += '<div class="sjs-ed-logic-head">';
    html += '<div><h3>Survey Triggers (<code>triggers</code>)</h3><p class="sjs-ed-help-text">Automate skip logic, value assignments, expression runs, and early survey completion.</p></div>';
    html += '<div class="sjs-ed-inline-actions"><select class="sjs-ed-select sjs-ed-new-trig-type">';
    triggerClasses.forEach(function (tc) {
      html += '<option value="' + tc.name + '">' + Schema.escapeHtml(tc.name) + "</option>";
    });
    html += '</select><button type="button" class="sjs-ed-btn sjs-ed-btn-primary sjs-ed-add-trig">' + Icons.ui("plus") + " Add Trigger</button></div>";
    html += "</div>";

    if (triggers.length === 0) {
      html += '<div class="sjs-ed-empty-box">No survey triggers defined.</div>';
    } else {
      html += '<div class="sjs-ed-rule-list">';
      triggers.forEach(function (tr, idx) {
        const tType = tr.getType();
        html += '<div class="sjs-ed-subcard" data-trig-idx="' + idx + '">';
        html += '<div class="sjs-ed-subcard-head"><strong>' + Schema.escapeHtml(tType) + '</strong><button type="button" class="sjs-ed-icon-btn danger sjs-ed-trig-del">' + Icons.ui("trash") + "</button></div>";
        html += '<div class="sjs-ed-trig-grid">';
        html += '<div class="sjs-ed-field-block"><label class="sjs-ed-label">Condition Expression</label><div class="sjs-ed-input-group"><textarea rows="1" class="sjs-ed-input sjs-ed-mono sjs-ed-trig-expr sjs-ed-autogrow">' + Schema.escapeHtml(tr.expression || "") + '</textarea><button type="button" class="sjs-ed-icon-btn sjs-ed-trig-wand">' + Icons.ui("wand") + "</button></div></div>";

        if (tType === "setvaluetrigger" || tType === "copyvaluetrigger" || tType === "runexpressiontrigger") {
          html += '<div class="sjs-ed-field-block"><label class="sjs-ed-label">setToName</label><select class="sjs-ed-select sjs-ed-trig-prop" data-tp="setToName"><option value="">-- Select --</option>';
          // setToName may name a survey variable instead of a question (e.g. runexpression results).
          if (tr.setToName && !questions.some(function (q) { return q.name === tr.setToName; })) {
            html += '<option value="' + Schema.escapeHtml(tr.setToName) + '" selected>' + Schema.escapeHtml(tr.setToName) + " (variable)</option>";
          }
          questions.forEach(function (q) {
            html += '<option value="' + Schema.escapeHtml(q.name) + '"' + (tr.setToName === q.name ? " selected" : "") + ">" + Schema.escapeHtml(q.name) + "</option>";
          });
          html += "</select></div>";
        }
        if (tType === "setvaluetrigger") {
          html += '<div class="sjs-ed-field-block"><label class="sjs-ed-label">setValue</label><textarea rows="1" class="sjs-ed-input sjs-ed-trig-prop sjs-ed-autogrow" data-tp="setValue">' + Schema.escapeHtml(tr.setValue !== undefined ? String(tr.setValue) : "") + '</textarea></div>';
        }
        if (tType === "copyvaluetrigger") {
          html += '<div class="sjs-ed-field-block"><label class="sjs-ed-label">fromName</label><select class="sjs-ed-select sjs-ed-trig-prop" data-tp="fromName"><option value="">-- Select --</option>';
          questions.forEach(function (q) {
            html += '<option value="' + Schema.escapeHtml(q.name) + '"' + (tr.fromName === q.name ? " selected" : "") + ">" + Schema.escapeHtml(q.name) + "</option>";
          });
          html += "</select></div>";
        }
        if (tType === "skiptrigger") {
          html += '<div class="sjs-ed-field-block"><label class="sjs-ed-label">gotoName</label><select class="sjs-ed-select sjs-ed-trig-prop" data-tp="gotoName"><option value="">-- Select --</option>';
          questions.forEach(function (q) {
            html += '<option value="' + Schema.escapeHtml(q.name) + '"' + (tr.gotoName === q.name ? " selected" : "") + ">" + Schema.escapeHtml(q.name) + "</option>";
          });
          html += "</select></div>";
        }
        if (tType === "runexpressiontrigger") {
          html += '<div class="sjs-ed-field-block"><label class="sjs-ed-label">runExpression</label><textarea rows="1" class="sjs-ed-input sjs-ed-mono sjs-ed-trig-prop sjs-ed-autogrow" data-tp="runExpression">' + Schema.escapeHtml(tr.runExpression || "") + '</textarea></div>';
        }
        if (tType === "visibletrigger") {
          html += '<div class="sjs-ed-field-block"><label class="sjs-ed-label">questions (comma-separated)</label><textarea rows="1" class="sjs-ed-input sjs-ed-trig-list sjs-ed-autogrow" data-tp="questions">' + Schema.escapeHtml((tr.questions || []).join(", ")) + '</textarea></div>';
          html += '<div class="sjs-ed-field-block"><label class="sjs-ed-label">pages (comma-separated)</label><textarea rows="1" class="sjs-ed-input sjs-ed-trig-list sjs-ed-autogrow" data-tp="pages">' + Schema.escapeHtml((tr.pages || []).join(", ")) + '</textarea></div>';
        }
        html += "</div></div>";
      });
      html += "</div>";
    }
    html += "</div>";

    return {
      html: html,
      bind: function () {
        const addBtn = rootEl.querySelector(".sjs-ed-add-trig");
        if (addBtn) {
          addBtn.addEventListener("click", function () {
            const tName = rootEl.querySelector(".sjs-ed-new-trig-type").value;
            const tr = Survey.Serializer.createClass(tName);
            if (tr) {
              survey.triggers.push(tr);
              State.commitChange("Add Trigger");
            }
          });
        }
        rootEl.querySelectorAll("[data-trig-idx]").forEach(function (card) {
          const idx = Number(card.getAttribute("data-trig-idx"));
          const tr = survey.triggers[idx];
          if (!tr) return;
          card.querySelector(".sjs-ed-trig-del").addEventListener("click", function () {
            survey.triggers.splice(idx, 1);
            State.commitChange("Delete Trigger");
          });
          const exIn = card.querySelector(".sjs-ed-trig-expr");
          exIn.addEventListener("input", function () {
            tr.expression = exIn.value;
            State.scheduleDebouncedCommit("Edit Trigger Expression");
          });
          exIn.addEventListener("blur", function () { State.flushDebouncedCommit(); });
          card.querySelector(".sjs-ed-trig-wand").addEventListener("click", function () {
            Modals.openExpressionBuilder({
              title: "Trigger Expression",
              value: tr.expression || "",
              onApply: function (expr) {
                tr.expression = expr;
                State.commitChange("Update Trigger Expression");
              }
            });
          });
          card.querySelectorAll(".sjs-ed-trig-prop").forEach(function (el) {
            const prop = el.getAttribute("data-tp");
            el.addEventListener("change", function () {
              let val = el.value;
              if (prop === "setValue" && /^-?\d+(\.\d+)?$/.test(val)) val = Number(val);
              tr[prop] = val;
              State.commitChange("Update Trigger " + prop);
            });
          });
          card.querySelectorAll(".sjs-ed-trig-list").forEach(function (el) {
            const prop = el.getAttribute("data-tp");
            el.addEventListener("change", function () {
              tr[prop] = el.value.split(",").map(function (s) { return s.trim(); }).filter(Boolean);
              State.commitChange("Update Trigger " + prop);
            });
          });
        });
      }
    };
  }

  function renderDiagnosticsView(survey) {
    const errors = Schema.validateAllExpressions(survey);
    let html = '<div class="sjs-ed-logic-section">';
    html += '<div class="sjs-ed-logic-head"><div><h3>Expression Health Check (<code>survey.validateExpressions()</code>)</h3><p class="sjs-ed-help-text">Verifies expression syntax, referenced question names, and built-in functions across the entire survey.</p></div></div>';
    if (errors.length === 0) {
      html += '<div class="sjs-ed-diag-ok">' + Icons.ui("check") + " All expressions, conditions, triggers, and calculated values are valid!</div>";
    } else {
      html += '<div class="sjs-ed-rule-list">';
      errors.forEach(function (errItem) {
        const objName = (errItem.obj && errItem.obj.name) || "Survey";
        const msg = (errItem.errors || []).map(function (e) { return e.getText ? e.getText() : e.message || String(e); }).join("; ");
        html += '<div class="sjs-ed-diag-card">';
        html += '<div><strong>' + Schema.escapeHtml(objName) + "." + Schema.escapeHtml(errItem.propertyName) + "</strong></div>";
        html += '<div class="sjs-ed-status-err">' + Icons.ui("warning") + " " + Schema.escapeHtml(msg || "Invalid expression") + "</div>";
        html += "</div>";
      });
      html += "</div>";
    }
    html += "</div>";
    return { html: html, bind: null };
  }

  function render() {
    if (!rootEl) return;
    if (State.getActiveTab() !== "logic") return;
    const survey = State.getSurvey();
    const diagCount = Schema.validateAllExpressions(survey).length;

    let html = '<div class="sjs-ed-subtoolbar">';
    html += '<div class="sjs-ed-pill-group">';
    html += '<button type="button" class="sjs-ed-pill-btn ' + (subView === "rules" ? "active" : "") + '" data-lview="rules">Conditional Rules</button>';
    html += '<button type="button" class="sjs-ed-pill-btn ' + (subView === "calculated" ? "active" : "") + '" data-lview="calculated">Calculated Values (' + (survey.calculatedValues ? survey.calculatedValues.length : 0) + ")</button>";
    html += '<button type="button" class="sjs-ed-pill-btn ' + (subView === "triggers" ? "active" : "") + '" data-lview="triggers">Triggers (' + (survey.triggers ? survey.triggers.length : 0) + ")</button>";
    html += '<button type="button" class="sjs-ed-pill-btn ' + (subView === "diagnostics" ? "active" : "") + '" data-lview="diagnostics">Diagnostics' + (diagCount > 0 ? ' <span class="sjs-ed-count-err">' + diagCount + "</span>" : "") + "</button>";
    html += "</div>";

    if (subView === "rules") {
      html += '<div class="sjs-ed-search-wrap inline">' + Icons.ui("search") + '<input type="search" class="sjs-ed-search-input sjs-ed-logic-filter" placeholder="Filter rules..." value="' + Schema.escapeHtml(filterText) + '"></div>';
    }
    html += "</div>";

    let viewResult = null;
    if (subView === "rules") viewResult = renderRulesView(survey);
    else if (subView === "calculated") viewResult = renderCalculatedView(survey);
    else if (subView === "triggers") viewResult = renderTriggersView(survey);
    else viewResult = renderDiagnosticsView(survey);

    html += '<div class="sjs-ed-tab-scroll">' + viewResult.html + "</div>";

    rootEl.innerHTML = html;

    if (typeof viewResult.bind === "function") {
      viewResult.bind();
    }

    rootEl.querySelectorAll("[data-lview]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        subView = btn.getAttribute("data-lview");
        render();
      });
    });

    const fIn = rootEl.querySelector(".sjs-ed-logic-filter");
    if (fIn) {
      fIn.addEventListener("input", function () {
        filterText = fIn.value;
        const pos = fIn.selectionStart;
        render();
        const next = rootEl.querySelector(".sjs-ed-logic-filter");
        if (next) {
          next.focus();
          next.setSelectionRange(pos, pos);
        }
      });
    }
  }

  function mount(el) {
    rootEl = el;
    State.on("tab:changed", function (info) { if (info && info.tab === "logic") render(); });
    State.on("survey:changed", function (info) {
      if (State.getActiveTab() !== "logic") return;
      if (info && info.source === "typing") return;
      if (info && info.source === "debounced" && rootEl && rootEl.contains(document.activeElement)) return;
      render();
    });
    State.on("survey:reloaded", function () { if (State.getActiveTab() === "logic") render(); });
    State.on("mode:changed", function () { if (State.getActiveTab() === "logic") render(); });
  }

  SurveyEditor.Logic = {
    mount: mount,
    render: render
  };
})(window);
