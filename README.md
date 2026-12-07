# XRQT Editor
<sub>based on SurveyJS</sub>

A 100% offline, open-source questionnaire editor for the **XR Questionnaire Toolkit (XRQT)** (based on SurveyJS), designed to open directly as a single self-contained local website file (`index.html` over `file://`) in **Firefox** (including sandboxed Flatpak Firefox) and **Chrome** without requiring any web server, bundler, or internet connection.

Built strictly on top of the **MIT-licensed SurveyJS Form Library** (`survey-core` and `survey-js-ui` v3.2.7) with zero commercial `survey-creator` dependencies. Source stylesheets, scripts, and vendor bundles are kept cleanly in `css/`, `js/`, and `vendor/` and compiled inline into `index.html`.

## Quick Start
1. Double-click `index.html` or open it directly in Firefox or Chrome (`file:///.../index.html`).
2. Design your survey visually in the **Designer** tab (including starter templates under **New**).
3. Click **Export Survey JSON** (`Ctrl+S` / `Cmd+S`) to download pure, standard SurveyJS JSON ready for import into your Unity Engine project.

## Tabs & Features
1. **Designer**
   - Full Toolbox covering all built-in SurveyJS question and container types (`radiogroup`, `checkbox`, `dropdown`, `tagbox`, `buttongroup`, `ranking`, `imagepicker`, `text`, `comment`, `multipletext`, `boolean`, `rating`, `slider`, `matrix`, `matrixdropdown`, `matrixdynamic`, `panel`, `paneldynamic`, `html`, `image`, `expression`, `file`, `signaturepad`, `filter`).
   - Drag-and-drop reordering across pages and inside `panel` / `paneldynamic` (`templateElements`) containers.
   - Inline editing for Survey/Page/Question titles, descriptions, JSON `name` IDs, choices (`Fast Entry` supported), matrix rows/columns, and `multipletext` items.
   - Element adorners: Convert Question Type, Required toggle, Visual `visibleIf` Magic Wand, Move Up/Down, Duplicate, and Delete.
   - Dynamic Property Grid driven by `Survey.Serializer.getPropertiesByObj` showing both friendly labels and exact JSON property keys, including nested `maskSettings` (`numeric`, `currency`, `datetime`, `pattern`), all 6 `SurveyValidator` types, `choicesByUrl`, `matrixdropdowncolumn` / `multipletextitem` drill-down, matrix `cells` text overrides, and per-property Reset to Default.
2. **Preview**
   - Live interactive rendering via `survey-js-ui`.
   - Device simulator (Desktop, Laptop, Tablet, Mobile iPhone, Mobile Android) with Portrait/Landscape rotation.
   - Page selector, Locale switcher, `Show Invisible Elements` toggle, and live/completed `survey.data` JSON inspector.
3. **Logic**
   - Centralized Conditional Rules & Branching dashboard (`visibleIf`, `enableIf`, `requiredIf`, `resetValueIf`, and all 6 `survey.triggers` types) with Visual IF/THEN Rule Wizard.
   - `calculatedValues` editor (`name`, `expression`, `includeIntoResult`).
   - Full `survey.validateExpressions()` & `ConditionsParser` diagnostics.
4. **JSON Editor**
   - Line-numbered schema editor with exact JSON syntax line/column error reporting (Firefox & Chrome compatible) and `Survey.Model` `jsonErrors` validation.
   - Two-way sync, Format, Minify, Copy, Load `.json`, and Save `.json`.
5. **Translations**
   - Multi-language matrix powered by `Survey.surveyLocalization` (54 built-in languages plus custom locale codes).
   - Untranslated-only and page filters, RFC-4180 CSV export/import, and SurveyJS Localization JSON export/merge.
6. **Theme**
   - Separate `ITheme` editor using predefined `SurveyTheme` presets (`Default`, `Flat`, `Contrast`, `Borderless`, `Plain`, `Monochrome`, `Soft`, `3D` in Light/Dark & Panelless), `--sjs2-*` design tokens, background, and header settings.
   - Theme JSON is kept strictly separate from Survey JSON so exported Survey JSON files stay clean for Unity Engine ingestion.

## Licensing
- **XRQT Editor application code** (`js/`, `css/`, and editor shell in `index.html`): Copyright 2026 Robert Bienert, licensed under the **Apache License 2.0** (see [LICENSE](LICENSE) and [NOTICE](NOTICE)).
- **Bundled third-party libraries** in `vendor/` (`survey-core` and `survey-js-ui` v3.2.7): Copyright (c) 2015–2026 Devsoft Baltic OÜ, licensed under the **MIT License** ([vendor/LICENSE-surveyjs-mit.txt](vendor/LICENSE-surveyjs-mit.txt)).
- **Disclaimer:** XRQT is an independent open-source project and is not affiliated with or endorsed by Devsoft Baltic OÜ / SurveyJS.
