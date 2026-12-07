## ADDED Requirements

### Requirement: Local command startup
The system SHALL provide command startup for a local recording worker and proxy without Docker, bound only to loopback with dynamically allocated internal ports. The worker SHALL receive a minimal environment without business credentials and a temporary home. The launcher SHALL stop its worker process group on shutdown. Container deployment SHALL remain supported.

#### Scenario: Start local workbench
- **WHEN** the operator runs `npm run workbench` without an external runner configured
- **THEN** local recording starts behind the existing workbench API and reports missing dependencies with installation guidance
- **AND** container isolation SHALL NOT be claimed for this mode

#### Scenario: Explicit remote runner
- **WHEN** an external recording runner URL is configured
- **THEN** existing container health verification remains required and local mode is not automatically accepted
