# Bluebook V2 | Data Controls
## Reconstruction brief • 31 December 2026

Build a data-quality operations and maintenance workspace. An operator should be able to identify which datasets deteriorated, inspect the exact checks involved, and decide whether to investigate. A maintainer should be able to define reusable controls, attach them to fields and review policy coverage. This brief describes the current V2 prototype. Use the 12 numbered reference images for visual comparison. The full edition also contains a working reference app.

### Interaction and appearance

- Use a fluid desktop workspace. At 1440 × 900 the expanded left navigation is about 204 px wide. A 56 px top bar contains breadcrumbs, pin, global search and a focus toggle. Use 18–20 px main padding. Support collapsing the rail, full-width focus mode and narrower windows. Avoid fixed-height dashboard boxes.
- White surfaces against #f3f6fa, ink #172b43, secondary text #52657b, border #dce4ed, action blue #075ec8. Barlow 15 px medium for body text, 24–32 px bold page headings and JetBrains Mono for codes. Use compact tinted labels with visible text for Green (#147347), Amber (#895100) and Red (#b52538).
- Lists have compact summary counts, search, filters, configurable columns, grouping, sorting, density, saved views and filtered CSV export. Keep the first column visible when scrolling. Virtualise rows. Use keyboard navigation, labelled controls and visible focus. Ctrl K searches the workspace.
- Selecting a record replaces the list with a full-width page. Never use a side drawer for record details. Provide a back button, Escape and browser history. Restore the original search, filters and scroll. Use a centred form for focused edits and confirmations. No changes on view, preview or cancellation.
- Reproduce the 17 pages below. Keep the four navigation sections in this order. Route names follow the hash and slash.

### Operations

1. **Status changes** (overview, image 01). Default landing page. Group results by run and dataset, then separately by attribute. For each scope use the worst scored control, Red over Amber over Green. Ignore unscored results when aggregating. A whole-file check contributes to the file only. Compare with that scope’s previous scored run. A first result is a baseline. Show changes only, including improvements. Filter by scope, transition, latest run, date, owner and dataset. A different set of checks is a coverage warning. Keep job execution status separate.
2. **Incidents** (incidents, images 02–03). One row per run ID and dataset with at least one Amber or Red check, even when the colour is unchanged. Start with run date, dataset, exceptions out of all recorded controls, Red and Amber counts, file transition, affected attributes, change count and investigations. Sort newest first. Each failing assignment counts once. The file and its affected fields can each change status independently. Preserve same-day retries as separate runs. Select a row for a full-page breakdown of all field and file outcomes, previous and current rates, missing checks, run metadata, control links and investigation actions. Show unavailable counts as a dash. Preserve the separate Tracked incidents queue for ownership, notes, status and older cases.
3. **Investigations** (investigations, image 12). Opening a case is optional. Select the file or an individual attribute. Capture owner, priority and optional note. Snapshot the evidence and link the incident. Reuse an existing case for the same scope and run comparison. Record a decision and reason. Confirmed regressions require later green evidence covering the original checks before closure. Keep notes and closure history.
4. **Jobs** (jobs, image 09). One control job per file, Oracle or PostgreSQL table, S3 target or other table. Show the target, owner, approved and pending assignments, plan preview, exclusions and run history. AWS EventBridge owns scheduling outside the UI.
5. **Runs** (runs, image 10). Inspect execution, results, lineage, manifests and searchable evaluation history. No operator job launch, shift handover, file delivery or delivery scheduling screens.

### Catalogue

6. **File specifications** (files, image 06). Include source, location, version, owner, classification, tags and publication status. Schema shows ordinal, attribute, type, length, precision, scale, nullability, approved and pending controls, pass rates and tags. Provide links, results, profile, lineage and history views. Support draft edits, comparison and publication.
7. **Attributes** (attributes). Search across files or scope to one file. Distinguish inherited and directly assigned tags. Expose schema details and links to controls, classification and status history.
8. **Data controls** (controls, image 07). A generic versioned definition contains code, name, category, description, operator and typed parameter schema. Edit control is visible in the grid and record header. Editing creates a pending version. Existing links remain pinned until explicitly updated and approved.
9. **Control links** (links, image 08). Bind a definition version to a published specification version, field or supported file scope. Enter actual parameter values, thresholds and scope here. Include revision, active state, status and history. Edit link changes one assignment. Edit control changes the shared definition. Use approved operators, never execute descriptions or arbitrary code.
10. **Tags** (tags). Make file and attribute classifications searchable, with bulk tagging and inherited tags visible.
11. **Lineage** (lineage). Show upstream dependencies and downstream impact separately from quality results.

### Governance

12. **Coverage** (coverage, images 04–05). One row per dataset. Show attribute count, percentage, required checks, covered checks, gaps, pending checks, manual reviews and fields without policy. Open a full-page attribute table with filter, search, check states, tags and approved or pending links. Preview missing assignments for selected files or fields. Commit only after confirmation and create pending links. Do not duplicate existing links.
13. **Approvals** (approvals, image 11). Review pending definitions, assignments, file versions and classification requests. Record decisions. Never run a pending assignment.
14. **Change requests** (changes). Preserve request history and review state.
15. **Audit history** (audit). Record time, actor, action, subject and details.

### Administration

16. **Teams** (teams). Show ownership and links to file and incident queues.
17. **Notifications** (notifications). Local incident inbox with read state.

### Demo assumptions requiring business review

Coverage takes the union of file and attribute tags. Business key requires Not Null and Unique. Critical data element requires Not Null. Business date requires Date between. Monetary or Financial requires a numeric range. Deduplicate requirements for the same attribute. A matching active approved assignment covers the check. Otherwise a pending match counts as pending. Missing date or monetary checks need manual parameters. Other missing required checks count as gaps. No applicable policy is separate. Coverage equals 100 × covered checks / required checks. When the denominator is zero show No policy.

These mappings, worst-colour aggregation, example thresholds and recovery rules are prototype assumptions. Obtain business decisions before production. A configurable, versioned policy catalogue with approvals, effective dates, exemptions and reasons is a proposed enhancement. It is absent from this version. Demo tags and generated portfolio data are illustrative.

### Data and integration contract

- Preserve stable dataset and attribute identifiers, versioned specifications, versioned definitions and assignment revisions. Persist owners, tags, decisions and the original evidence. Use run ID plus target and assignment ID for result identity. Record batch date, start/end times, execution status, version references, pass rate, row and violation counts, thresholds and quality status. When timestamps are absent the demo assumes newest-first storage within a date.
- Build one immutable plan for one target and date from active, approved, effective links to approved control versions and published file versions. Validate field types and parameters. A plan contains typed operators such as not_null, unique, date_between, age_between, byte_length, range and allowed_values. Unsupported configurations must fail validation. Read the target once in Glue and evaluate the eligible controls. Map each result back to the originating link and revision.
- The local demo has no live AWS connection. Production work includes EventBridge orchestration, plan storage, result ingestion, retry deduplication, permissions, audit retention, secret management and controls for sensitive data. Separate publisher and approver roles. Use server-side pagination and filtering for high-volume history. Do not deploy the demo server as a workplace service.

### Acceptance examples

- Three checks on one file. policy_number has one Red and one Green result. premium has one Amber result. Yesterday the file and policy_number were Amber and premium was Green. Expect one incident row, two exceptions of three, two affected attributes and three status changes. Successful execution can coexist with Red quality.
- One Business key, two Business dates and one Monetary attribute with no links require five checks. Expect two gaps, three manual reviews and 0% coverage. A pending link must not raise coverage. Approval of one required check gives 20%. An extra untagged attribute does not change the denominator.
- With hundreds of targets, verify search, multi-select, resizing, scrolling, back navigation and full-page detail at 1280 × 800 and 1920 × 1080. Verify file and attribute case creation independently. Check that changing the definition leaves existing versions pinned. Show evidence for every tested flow and list any differences.

