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

  let rootEl = null;
  let searchQuery = "";
  let compactMode = false;
  let outlineCollapsed = false;
  let dragToolboxType = null;

  function addElementFromToolbox(type) {
    const survey = State.getSurvey();
    const el = Schema.createElement(type, survey);
    if (!el) return;

    const selected = State.getSelectedObject();
    let container = null;
    let insertIdx = undefined;

    if (selected && selected !== survey) {
      if (selected.isPanel) {
        container = selected;
      } else if (selected.getType && selected.getType() === "paneldynamic" && selected.template) {
        container = selected.template;
      } else if (selected.getType && selected.getType() === "page") {
        container = selected;
      } else {
        const parentInfo = Schema.getParentContainer(survey, selected);
        if (parentInfo) {
          container = parentInfo.container;
          insertIdx = parentInfo.index + 1;
        }
      }
    }
    if (!container) {
      container = State.getCurrentPage() || survey.pages[0];
    }
    if (!container) return;

    if (typeof insertIdx === "number") {
      container.addElement(el, insertIdx);
    } else {
      container.addElement(el);
    }

    State.selectTarget({ kind: "element", name: el.name });
    State.commitChange("Add " + Schema.getTypeLabel(type));
  }

  function renderOutlineTree(survey) {
    const selectedDesc = State.getSelectedDescriptor();
    const currentPageName = State.getCurrentPageName();
    const editorMode = State.getEditorMode();
    let html = '<div class="sjs-ed-outline-section">';
    html += '<div class="sjs-ed-outline-header">';
    html += '<button type="button" class="sjs-ed-outline-toggle" title="Toggle Survey Outline">';
    html += Icons.ui(outlineCollapsed ? "chevronRight" : "chevronDown") + "<span>Survey Structure</span>";
    html += "</button>";
    html += '<div class="sjs-ed-outline-actions">';
    if (editorMode === "xrtoolkit") {
      html +=
        '<button type="button" class="sjs-ed-xr-info-btn sjs-ed-outline-xr-info" title="How XRQT Unity interprets Pages & Panels" aria-label="How XRQT Unity interprets Pages and Panels">i</button>';
    }
    html += '<button type="button" class="sjs-ed-btn-xs sjs-ed-outline-add-page" title="Add New Page">' + Icons.ui("plus") + " Page</button>";
    html += "</div>";
    html += "</div>";

    if (!outlineCollapsed) {
      html += '<div class="sjs-ed-outline-tree">';
      const surveySelected = !selectedDesc || selectedDesc.kind === "survey";
      html +=
        '<div class="sjs-ed-tree-node ' +
        (surveySelected ? "selected" : "") +
        '" data-sel-kind="survey">' +
        Icons.forType("survey") +
        '<span class="sjs-ed-tree-label">Survey (' +
        Schema.escapeHtml(survey.title || "Untitled") +
        ")</span></div>";

      (survey.pages || []).forEach(function (page, pIdx) {
        const pageSelected = selectedDesc && selectedDesc.kind === "page" && selectedDesc.name === page.name;
        const isCurrent = page.name === currentPageName;
        html +=
          '<div class="sjs-ed-tree-node sjs-ed-tree-page ' +
          (pageSelected ? "selected" : "") +
          (isCurrent ? " current-page" : "") +
          '" data-sel-kind="page" data-sel-name="' +
          Schema.escapeHtml(page.name) +
          '">' +
          Icons.forType("page") +
          '<span class="sjs-ed-tree-label">' +
          Schema.escapeHtml(page.title || page.name) +
          '</span><span class="sjs-ed-tree-meta">' +
          (pIdx + 1) +
          "</span></div>";

        function renderChildNodes(elements, depth, inPanel) {
          const mode = State.getEditorMode();
          (elements || []).forEach(function (el) {
            const type = el.getType ? el.getType() : "text";
            const mappedTarget = mode === "xrtoolkit" && Schema.getXrMappedType ? Schema.getXrMappedType(type) : null;
            const isNestedPanel = mode === "xrtoolkit" && Boolean(el.isPanel) && Boolean(inPanel);
            const isUnsupported = (!Schema.isElementSupportedInMode(type, mode) && !mappedTarget) || isNestedPanel;
            const isSel =
              selectedDesc &&
              ((selectedDesc.kind === "element" && selectedDesc.name === el.name) ||
                ((selectedDesc.kind === "matrixcolumn" || selectedDesc.kind === "multipletextitem") && selectedDesc.ownerName === el.name));
            html +=
              '<div class="sjs-ed-tree-node ' +
              (isSel ? "selected " : "") +
              (isUnsupported ? "xr-unsupported" : "") +
              '" style="padding-left:' +
              (14 + depth * 12) +
              'px" data-sel-kind="element" data-sel-name="' +
              Schema.escapeHtml(el.name) +
              '">' +
              Icons.forType(type) +
              '<span class="sjs-ed-tree-label">' +
              Schema.escapeHtml(el.title || el.name) +
              '</span>' +
              (mappedTarget
                ? '<span class="sjs-ed-tree-info" title="XRQT: interpreted as ' + Schema.escapeHtml(mappedTarget) + '">ℹ</span>'
                : isNestedPanel
                ? '<span class="sjs-ed-tree-warn" title="' + Schema.escapeHtml(Schema.getXrNestedPanelWarning ? Schema.getXrNestedPanelWarning() : "Nested panel") + '">⚠</span>'
                : isUnsupported
                ? '<span class="sjs-ed-tree-warn" title="Unsupported in XRToolkit (' + Schema.escapeHtml(type) + ')">⚠</span>'
                : "") +
              '<span class="sjs-ed-tree-key">' +
              Schema.escapeHtml(el.name) +
              "</span></div>";

            if (el.isPanel && el.elements) {
              renderChildNodes(el.elements, depth + 1, true);
            } else if (type === "paneldynamic" && el.templateElements) {
              renderChildNodes(el.templateElements, depth + 1, Boolean(inPanel));
            }
          });
        }
        renderChildNodes(page.elements || [], 1, false);
      });
      html += "</div>";
    }
    html += "</div>";
    return html;
  }

  function render() {
    if (!rootEl) return;
    const survey = State.getSurvey();
    const editorMode = State.getEditorMode();
    const q = searchQuery.trim().toLowerCase();

    let html = '<div class="sjs-ed-toolbox-top">';
    html += '<div class="sjs-ed-sidebar-title">Toolbox</div>';
    html += '<button type="button" class="sjs-ed-btn-xs sjs-ed-compact-toggle" title="Toggle Compact / Full Mode">' + (compactMode ? "Full" : "Compact") + "</button>";
    html += "</div>";

    if (editorMode === "xrtoolkit") {
      html += '<div class="sjs-ed-tb-mode-pill">XRToolkit Mode · Supported Types Only</div>';
    }

    html += '<div class="sjs-ed-search-wrap">';
    html += Icons.ui("search");
    html += '<input type="search" class="sjs-ed-search-input sjs-ed-toolbox-search" placeholder="Search question types..." value="' + Schema.escapeHtml(searchQuery) + '">';
    html += "</div>";

    html += '<div class="sjs-ed-toolbox-list ' + (compactMode ? "compact" : "") + '">';
    Schema.TOOLBOX_CATALOG.forEach(function (group) {
      const matches = group.items.filter(function (it) {
        if (it.hidden) return false;
        if (!Schema.isElementSupportedInMode(it.type, editorMode)) return false;
        if (!q) return true;
        return (
          it.label.toLowerCase().indexOf(q) !== -1 ||
          it.type.toLowerCase().indexOf(q) !== -1 ||
          group.category.toLowerCase().indexOf(q) !== -1
        );
      });
      if (matches.length === 0) return;

      if (!compactMode) {
        html += '<div class="sjs-ed-tb-cat">' + Schema.escapeHtml(group.category) + "</div>";
      }
      html += '<div class="sjs-ed-tb-grid">';
      matches.forEach(function (it) {
        const xrPanelHint =
          editorMode === "xrtoolkit" && it.type === "panel"
            ? " — XRQT: Displays elements together on one screen in Unity (max. 1 panel level deep)"
            : "";
        html +=
          '<button type="button" class="sjs-ed-tb-item" draggable="true" data-tb-type="' +
          Schema.escapeHtml(it.id) +
          '" title="' +
          Schema.escapeHtml(it.label + " (" + it.type + (it.preset ? ", " + Object.keys(it.preset).map(function (k) { return k + ": " + it.preset[k]; }).join(", ") : "") + ")" + xrPanelHint) +
          '">' +
          Icons.forType(it.type) +
          '<span class="sjs-ed-tb-label">' +
          Schema.escapeHtml(compactMode ? it.shortLabel : it.label) +
          "</span></button>";
      });
      html += "</div>";
    });
    html += "</div>";

    html += renderOutlineTree(survey);

    const prevScroll = rootEl.querySelector(".sjs-ed-toolbox-list")?.scrollTop || 0;
    const prevTreeScroll = rootEl.querySelector(".sjs-ed-outline-tree")?.scrollTop || 0;
    rootEl.innerHTML = html;

    const listEl = rootEl.querySelector(".sjs-ed-toolbox-list");
    if (listEl) listEl.scrollTop = prevScroll;
    const treeEl = rootEl.querySelector(".sjs-ed-outline-tree");
    if (treeEl) treeEl.scrollTop = prevTreeScroll;

    const searchInput = rootEl.querySelector(".sjs-ed-toolbox-search");
    if (searchInput) {
      searchInput.addEventListener("input", function () {
        searchQuery = searchInput.value;
        const pos = searchInput.selectionStart;
        render();
        const nextInput = rootEl.querySelector(".sjs-ed-toolbox-search");
        if (nextInput) {
          nextInput.focus();
          nextInput.setSelectionRange(pos, pos);
        }
      });
    }

    rootEl.querySelector(".sjs-ed-compact-toggle").addEventListener("click", function () {
      compactMode = !compactMode;
      render();
    });

    rootEl.querySelectorAll(".sjs-ed-tb-item").forEach(function (btn) {
      const type = btn.getAttribute("data-tb-type");
      btn.addEventListener("click", function () {
        addElementFromToolbox(type);
      });
      btn.addEventListener("dragstart", function (ev) {
        dragToolboxType = type;
        if (ev.dataTransfer) {
          ev.dataTransfer.effectAllowed = "copy";
          try {
            ev.dataTransfer.setData("text/plain", "toolbox:" + type);
          } catch (e) {}
        }
        btn.classList.add("dragging");
      });
      btn.addEventListener("dragend", function () {
        dragToolboxType = null;
        btn.classList.remove("dragging");
      });
    });

    const toggleOutline = rootEl.querySelector(".sjs-ed-outline-toggle");
    if (toggleOutline) {
      toggleOutline.addEventListener("click", function () {
        outlineCollapsed = !outlineCollapsed;
        render();
      });
    }

    const addPageBtn = rootEl.querySelector(".sjs-ed-outline-add-page");
    if (addPageBtn) {
      addPageBtn.addEventListener("click", function () {
        const name = Schema.generateUniqueName(survey, "page");
        const newPage = survey.addNewPage(name);
        State.setCurrentPageName(newPage.name);
        State.selectTarget({ kind: "page", name: newPage.name });
        State.commitChange("Add Page");
      });
    }

    const outlineInfoBtn = rootEl.querySelector(".sjs-ed-outline-xr-info");
    if (outlineInfoBtn) {
      outlineInfoBtn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        SurveyEditor.Modals.openXrLayoutInfoPopover(outlineInfoBtn);
      });
    }

    rootEl.querySelectorAll(".sjs-ed-tree-node").forEach(function (node) {
      node.addEventListener("click", function () {
        const kind = node.getAttribute("data-sel-kind");
        const name = node.getAttribute("data-sel-name");
        if (kind === "survey") {
          State.selectTarget({ kind: "survey" });
        } else if (kind === "page") {
          State.setCurrentPageName(name);
          State.selectTarget({ kind: "page", name: name });
        } else if (kind === "element") {
          State.selectTarget({ kind: "element", name: name });
          const targetCard = document.querySelector('.sjs-ed-el-card[data-el-name="' + CSS.escape(name) + '"]');
          if (targetCard && targetCard.scrollIntoView) {
            targetCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
          }
        }
      });
    });
  }

  function mount(el) {
    rootEl = el;
    State.on("survey:changed", render);
    State.on("survey:reloaded", render);
    State.on("selection:changed", render);
    State.on("page:changed", render);
    State.on("mode:changed", render);
    render();
  }

  SurveyEditor.Toolbox = {
    mount: mount,
    render: render,
    addElementFromToolbox: addElementFromToolbox,
    getDraggingType: function () { return dragToolboxType; },
    clearDraggingType: function () { dragToolboxType = null; }
  };
})(window);
