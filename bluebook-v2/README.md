# Bluebook V2

Start from data-controls with Node 24 using `node bluebook-v2/serve.mjs`. Open [Overview](http://127.0.0.1:4175/). A different port argument creates a separate SQLite database for testing. Use 127.0.0.1 as the host.

The handoff includes a standalone demo fixture and local fonts. A new SQLite database is created on first start.

## Explore the workspace

- Select a grid row to open its full-page record. Use the back button or Escape to return to the list. The square icon in the top bar focuses the grid. Ctrl K opens global search.
- Use Filters, Columns and Display to define a view. Save it in the browser or share the filtered URL with someone on the same instance. Shift-click headers for multi-column sorting. CSV exports the filtered selection or results.
- Choose File specifications and open fact_policy_clean. Schema shows type, length, precision, scale, nullability, link approval and pass rate. Edit specification opens a field grid. Choose File, Oracle, PostgreSQL, Amazon S3 or Other table and enter the target location. Select attributes to tag them, or tag the whole file. Profile shows recorded statistics for the eight original files.
- Coverage groups policy checks by file. The percentage is the share of required checks with an approved assignment. Each file can appear in multiple filters. Open a file to search attributes, review controls and preview links for visible or selected attributes. Review changes in Approvals. Classification requests are separate from tags.
- Incidents groups Amber and Red results by run ID and dataset. The exception count includes each recorded control assignment once. Affected attributes count distinct fields, excluding whole-file checks. Status changes count the file transition and each attribute transition separately. Select a row for the full breakdown and investigation actions. Tracked incidents retains the operator queue, including older records without run IDs.
- Status changes compares each file and attribute with its preceding scored run. Red takes precedence over Amber and Green. Unscored outcomes do not count as Green. Runs are sorted by batch date, preserving newest-first storage order for ties. Latest run filters to changes on each target’s most recent scored run. Historical mixed batches are grouped by file.
- Select a change to compare controls, review differences in coverage and open an investigation. Opening an investigation records a linked incident and snapshots both runs. Confirmed regressions require a later green result covering the original scored controls before closure.
- Jobs and Runs are monitoring views. AWS EventBridge is responsible for scheduling Glue outside Bluebook. Runs includes searchable evaluation history.
- Changes are saved to workspace-PORT.sqlite. Transactional revisions protect against stale writes. Other tabs poll for changes when visible outside dialogs. Audit history lists recorded operator actions.

## AWS Glue

See [Glue execution and deployment](GLUE.md) for the generic operator contract, per-target plan preview, launch command and PySpark runtime.

## Scope

This is a local, single-workspace demo. Synthetic portfolios supplement the original snapshot. There is no live scheduler, ETL integration, model provider, deployment of fixes, external notification delivery or user authentication. Investigation decisions are local. Arbitrary custom code is skipped. Approvals take effect today or earlier.

The evaluation history queries indexed SQLite records in pages of 100. Other grids virtualize DOM rows but still load their underlying collections. A production deployment with millions of evaluations needs server-side access control, incremental ingestion, retention policies and paged APIs across the remaining views.

## Verification

With the server running, use `node bluebook-v2/verify.mjs`. This checks all 17 views at both desktop sizes, full-page record navigation, search restoration, global navigation, evaluation history and the sample profile. Use Playwright with Chromium as described in the handoff README. Set CHROME_PATH for another Chrome installation. Run on a clean demo instance when validating seed-specific assertions.
