# Superadmin Business Action Registry

## Scope and rollout

1. Add migration 014 and a platform-only API under /platform/action-registry. Store definitions by workspace and application. Keep existing environment entries and demo actions available. Use a new key for a changed contract or destination.
2. Add a Superadmin page for lookup and write registration, token replacement, testing and availability controls. Store bearer credentials encrypted with the deployment's existing master key. Never include tokens in flow snapshots or test results.
3. Preserve the existing workspace opt-in at Business Actions → Load registered actions. Apply the same catalogue and pinned definitions for review, publish and execution. Block disabling operations still in use.
4. Use public HTTPS destinations only for dashboard actions. Resolve and pin a public address per request, verify the original hostname and reject redirects. Only test read-only operations from the dashboard. Test writes with a sandbox workflow.
5. Validate migration, access isolation, duplicate keys, encrypted credentials, schema mapping, worker execution, revocation and existing demo/environment compatibility in disposable PostgreSQL. Check the desktop and mobile UI with simulated services.
6. Apply the additive migration before deploying the new API and action worker. Keep the same master key available to both. No workspace action is registered or enabled by deployment alone.

## Acceptance scenario

Register a coverage lookup for the chosen application. Use city as the input and available as a boolean output. Test with a fictional city. After loading it in the application, map city to a saved answer, save the result as coverage and evaluate coverage.available. A success with false follows the No branch. Handle rejection, technical failure and timeout separately.
