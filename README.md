# XRQT Editor
<sub>based on SurveyJS</sub>

Companion web editor for the **[XR Questionnaire Toolkit (XRQT)](https://github.com/Blo-cK/XR-Questionnaire-Toolkit)** Unity package. Runs 100% client-side — online via GitHub Pages or offline as a single self-contained [`index.html`](index.html) over `file://` in Firefox (including sandboxed Flatpak Firefox) and Chrome without requiring a web server, bundler, or internet connection.

Built strictly on top of the **MIT-licensed SurveyJS Form Library** (`survey-core` and `survey-js-ui` v3.2.7) with zero commercial `survey-creator` dependencies. Developed as part of a master's thesis at Hochschule Karlsruhe, Institut für Intelligente Interaktion und Immersive Erfahrung (IIIX).

## Quick Start

- **Online (GitHub Pages):** Open [https://blo-ck.github.io/XRQT-Editor/](https://blo-ck.github.io/XRQT-Editor/) directly in your browser (all editing happens locally in the browser).
- **Offline (single file):** Download [`index.html`](index.html) (or clone this repository) and open `index.html` directly in Firefox or Chrome (`file:///.../index.html`).
- **Use with Unity / XRQT:**
  1. Design your questionnaire visually in **XRToolkit Support** mode (or start from a template under **New**).
  2. Click **Export JSON** (`Ctrl+S` / `Cmd+S`) to download standard SurveyJS JSON.
  3. Import the JSON into Unity using the [XR Questionnaire Toolkit](https://github.com/Blo-cK/XR-Questionnaire-Toolkit) (**Tools → XRQT → Import SurveyJS JSON…**).

## Editor Modes

- **XRToolkit Support (default):** Filters the toolbox, property grid, and tabs to the question types (`radiogroup`, `boolean`, `checkbox`, `rating`, `matrix`, `dropdown`, `imagepicker`, `panel`; `tagbox` mapped to `checkbox`) and properties evaluated by XRQT 1.0.0. Explains how XRQT interprets Pages (logical groups; direct elements are shown one at a time) and Panels (single screen showing all contained elements together, max. 1 panel level deep), highlights properties set in JSON that XRQT does not evaluate, and warns before export if unsupported elements are present.
- **Full SurveyJS:** Unlocks all 24 built-in SurveyJS element types, all properties, and the **Theme** tab for viewing or editing general SurveyJS questionnaires.

## Tabs & Features

1. **Designer**
   - Toolbox covering all built-in SurveyJS question and container types (`radiogroup`, `checkbox`, `dropdown`, `tagbox`, `buttongroup`, `ranking`, `imagepicker`, `text`, `comment`, `multipletext`, `boolean`, `rating`, `slider`, `matrix`, `matrixdropdown`, `matrixdynamic`, `panel`, `paneldynamic`, `html`, `image`, `expression`, `file`, `signaturepad`, `filter`).
   - Drag-and-drop reordering across pages and inside `panel` / `paneldynamic` (`templateElements`) containers.
   - Inline editing for Survey/Page/Question titles, descriptions, JSON `name` IDs, choices (`Fast Entry` supported), matrix rows/columns, and `multipletext` items.
   - Element adorners: Convert Question Type, Required toggle, Visual `visibleIf` Magic Wand, Move Up/Down, Duplicate, and Delete.
   - Dynamic Property Grid driven by `Survey.Serializer.getPropertiesByObj` showing both friendly labels and exact JSON property keys, including nested `maskSettings`, all 6 `SurveyValidator` types, `choicesByUrl`, `matrixdropdowncolumn` / `multipletextitem` drill-down, matrix `cells` text overrides, and per-property Reset to Default.
2. **Preview**
   - Live interactive rendering via `survey-js-ui` with device simulator (Desktop, Laptop, Tablet, Mobile) and rotation.
   - Page selector, Locale switcher, `Show Invisible Elements` toggle, and live/completed `survey.data` JSON inspector.
3. **Logic**
   - Centralized Conditional Rules & Branching dashboard (`visibleIf`, `enableIf`, `requiredIf`, `resetValueIf`, and all 6 `survey.triggers` types) with Visual IF/THEN Rule Wizard.
   - `calculatedValues` editor (`name`, `expression`, `includeIntoResult`) and full `survey.validateExpressions()` / `ConditionsParser` diagnostics.
4. **JSON Editor**
   - Line-numbered schema editor with exact JSON syntax line/column error reporting (Firefox & Chrome compatible) and `Survey.Model` `jsonErrors` validation.
   - Two-way sync, Format, Minify, Copy, Load `.json`, and Save `.json`.
5. **Translations**
   - Multi-language matrix powered by `Survey.surveyLocalization` (54 built-in languages plus custom locale codes).
   - Untranslated-only and page filters, RFC-4180 CSV export/import, and SurveyJS Localization JSON export/merge.
6. **Theme**
   - Separate `ITheme` editor (available in **Full SurveyJS** mode) using predefined `SurveyTheme` presets, `--sjs2-*` design tokens, background, and header settings. Theme JSON is kept strictly separate from Survey JSON so exported Survey JSON files stay clean for Unity import.

## Related Project

- **[XR Questionnaire Toolkit (XRQT)](https://github.com/Blo-cK/XR-Questionnaire-Toolkit)** — Unity 6 / OpenXR package that imports exported SurveyJS JSON as `QuestionnaireAsset`s, presents questionnaires inside XR applications, and exports analysis-ready CSV tables with a codebook and R / SPSS import scripts.

## Repository Layout

| Path | Content |
|---|---|
| `index.html` | Self-contained single-file editor (source CSS/JS and vendor bundles compiled inline) |
| `css/`, `js/` | Source stylesheets and editor modules |
| `vendor/` | Bundled SurveyJS Form Library v3.2.7 assets and MIT license |

## Licensing

- **XRQT Editor application code** (`js/`, `css/`, and editor shell in `index.html`): Copyright 2026 Robert Bienert, licensed under the **Apache License 2.0** (see [LICENSE](LICENSE) and [NOTICE](NOTICE)).
- **Bundled third-party libraries** in `vendor/` (`survey-core`, `survey-js-ui`, `survey.i18n`, `themes` v3.2.7): Copyright (c) 2015–2026 Devsoft Baltic OÜ, licensed under the **MIT License** ([vendor/LICENSE-surveyjs-mit.txt](vendor/LICENSE-surveyjs-mit.txt)).
- **Disclaimer:** XRQT is an independent open-source project and is not affiliated with or endorsed by Devsoft Baltic OÜ / SurveyJS.
