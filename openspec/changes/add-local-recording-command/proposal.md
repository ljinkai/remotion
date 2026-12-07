# Change: Command-started local website recording

## Why
The operator approved a command-based local workflow instead of requiring Docker for desktop use.

## What Changes
- `npm run workbench` supervises a loopback-only local worker and checked public-network proxy with ephemeral ports and credentials.
- Recording receives only an environment allowlist and temporary home. Local mode is explicitly weaker than container network isolation.
- Explicit remote worker configuration retains container validation; `workbench:basic` starts only the workbench.

## Impact
- Affected specs: website-recording
- Affected code: startup, worker capability negotiation, dependency guidance and documentation.
