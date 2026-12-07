## ADDED Requirements

### Requirement: Clear promotional obstructions before capture
The recorder SHALL wait for common delayed promotions, dismiss only recognized close controls or try Escape, and verify that visible modal obstructions are gone before the usable recording segment begins. It SHALL preserve page content rather than remove overlays from the DOM itself.

#### Scenario: Closable promotional dialog
- **WHEN** a visible promotional modal has a recognized close control
- **THEN** the recorder clicks it and checks the resulting page before starting capture

#### Scenario: Protected or persistent obstruction
- **WHEN** a login, verification challenge or unclosable obstruction is present
- **THEN** the job fails with an actionable error and does not select a replacement recording

#### Scenario: Obstruction returns
- **WHEN** an obstruction appears during recording
- **THEN** the job fails instead of publishing the obstructed recording
