# Changelog

All notable changes to this project are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses [Semantic Versioning](https://semver.org/).

## [1.0.1] - 2026-12-17

### Changed
- Renamed **Rating Scale** UI labels to **Likert Scale** across the toolbox, quick-add buttons, designer controls, and sample descriptions (SurveyJS JSON type `"rating"` remains unchanged).

### Fixed
- Wrapped long Likert scales (e.g. 20+ items) onto multiple lines inside the Designer card instead of overflowing past its right edge.

## [1.0.0] - 2026-12-09

First public release, companion editor for [XR Questionnaire Toolkit (XRQT)](https://github.com/Blo-cK/XR-Questionnaire-Toolkit) 1.0.0.

### Added
- Self-contained single-file web editor (`index.html`) running 100% offline over `file://` in Firefox and Chrome, or online via GitHub Pages.
- **XRToolkit Support** mode filtering toolbox, property grid, and tabs to elements and properties evaluated by XRQT 1.0.0, including Page/Panel layout guidance, unsupported-property indicators, and pre-export compatibility warnings.
- **Full SurveyJS** mode supporting all 24 built-in SurveyJS element types, full property grid, and separate `ITheme` Theme editor.
- Visual Designer with drag-and-drop, inline editing, element adorners, and dynamic Property Grid.
- Live Preview with device simulator, Logic tab with visual IF/THEN Rule Wizard and expression diagnostics, line-numbered JSON Editor, and multi-language Translations matrix (CSV & JSON import/export).
- Built-in starter templates, including the bilingual (EN/DE) XRQT Playtest Survey.
- About dialog with version info and links to XRQT and the editor repository.
