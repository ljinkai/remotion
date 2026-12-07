# Change: Dismiss promotional overlays before recording

## Why
Promotional dialogs obscure recorded websites. The user approved automatic dismissal before recording, with conservative fallback for unclosable or protected surfaces.

## What Changes
- Inspect visible modal and large fixed overlay surfaces after page readiness.
- Click only explicit dismissal controls; try Escape when no control is recognized.
- Confirm dismissal, reject login/challenge surfaces and unclosable overlays, and fail if obstruction returns during recording.

## Impact
- Affected specs: website-recording
- Affected code: website recording capture and browser fixture tests.
