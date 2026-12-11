## ADDED Requirements

### Requirement: Shared landscape case editorial composition
Preview and export SHALL share a landscape layout with dominant left-side original media, right-side case information, compact corner branding without a progress bar, and independent captions. Case position SHALL reflect the current array position and actual case count. Portrait SHALL retain its stacked layout.

#### Scenario: Switch cases
- **WHEN** playback reaches the next case
- **THEN** the position indicator updates and shows the actual total with 独立开发案例精选 or its English equivalent
- **AND** subtitle and audio timestamps remain unchanged

### Requirement: Source-backed supporting information
The sidebar SHALL show disclosed metrics with their original units and qualifiers, or source-backed description and highlights when a metric is absent. It SHALL NOT invent revenue, convert currencies, treat placeholder labels as metrics or silently choose one amount from a multi-value comparison.

#### Scenario: No disclosed metric
- **WHEN** an open-source or product case has no meaningful metric
- **THEN** the sidebar displays available source content without a revenue placeholder
