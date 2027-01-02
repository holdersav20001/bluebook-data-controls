# 11. User interface

**Status — V2 baseline and proposed enterprise extensions.** Use [the visual specification](../Bluebook-UI-Specification.txt) for measurements, initial grid column order, responsive breakpoints, typography and detailed page layouts. The [reference gallery](../../reference/index.html) and [reconstruction brief](../../DESIGN.md) illustrate the local prototype. The production design adds role and domain scope, permission-aware actions and authoritative backend data. Track interaction acceptance under [FR-04, FR-05, FR-20 and FR-21](02-functional-requirements.md) and the [integrated acceptance plan](14-acceptance.md).

## Current V2 navigation

The demo implements 17 top-level routes across four sections. A record takes over the workspace on its own URL. Tracked incidents, evaluation history and control plan previews are contextual workflows within these routes.

| Section | View and route | Baseline interaction |
|---|---|---|
| Operations | Status changes · #/overview | Default landing. Compare previous and current quality per file or attribute, including improvements. Link to source results and investigation. |
| Operations | Incidents · #/incidents | Dataset/run exceptions. Break down file and attribute outcomes and all recorded controls. Open Tracked incidents for owned cases and notes. |
| Operations | Investigations · #/investigations | Review case summary, evidence, decisions and recovery. Open for the file or an independent attribute scope. |
| Operations | Jobs · #/jobs | Examine target, approved and pending links, exclusion reasons and batch-date plan preview. |
| Operations | Runs · #/runs | Inspect run results, lineage and manifest. Open the paginated evaluation history. |
| Catalogue | File specifications · #/files | Start on Schema. Also provide Links, Results, Profile, Lineage and History. Draft and compare versions. |
| Catalogue | Attributes · #/attributes | Find fields across datasets, distinguish direct and inherited tags, and follow file, control and result links. |
| Catalogue | Data controls · #/controls | Review Definition, Versions and History. Edit reusable control logic in an explicit action. |
| Catalogue | Control links · #/links | Review Assignment, Results, Impact and History. Edit the pinned assignment, scope and typed parameters. |
| Catalogue | Tags · #/tags | Maintain tags, review usage and support bulk application where authorised. |
| Catalogue | Lineage · #/lineage | Inspect dependencies and potential downstream impact separately from quality outcomes. |
| Governance | Coverage · #/coverage | Filter datasets by required, approved, pending, manual-review and gap counts. Preview policy links at field or dataset level. |
| Governance | Approvals · #/approvals | Review the exact proposed version and effective date, then record the decision. |
| Governance | Change requests · #/changes | Inspect proposals, review state, actors and historic change references. |
| Governance | Audit history · #/audit | Examine recorded actor, time, action, subject and details. |
| Administration | Teams · #/teams | Review team ownership, datasets, jobs and incident workload. |
| Administration | Notifications · #/notifications | Review the local incident inbox and update receipt/read state. |

## Proposed enterprise navigation

Start operators in Status changes or a saved authorised triage queue. Start maintainers in Catalogue or Engineering and approvers in their approval queue. Consumer and risk views can start from Contracts, Impact analysis or Audit as appropriate. Keep direct links stable when sections change and show related authorised records in context. A page becomes discoverable once its integration and access policy are approved.

| Section | Pages | Primary audience |
|---|---|---|
| Operations | Status changes, Incidents, Investigations, Problems, Remediation, Jobs, Runs | Operators and investigators |
| Observability | Freshness, Volume, Distribution, Schema drift, Anomalies, Reconciliation | Operators and engineers |
| Catalogue | Datasets, Attributes, Data controls, Control links, Tags, Business glossary | Producers and stewards |
| Metadata discovery | Sources, Extraction history, Discovered datasets, Discovered controls, Conflicts | Stewards and engineers |
| Knowledge graph | Dataset lineage, Attribute lineage, Transformations, Impact analysis, Consumers | Investigators, consumers and engineers |
| Governance | Coverage, Policies, Contracts, Exceptions, Approvals, Change requests, Audit | Owners, stewards, approvers and auditors |
| Intelligence | Ask Bluebook, Agent investigations, Recommendations, Historical knowledge | Authorised investigators, after AI acceptance |
| Engineering | Control testing, Simulation, Deployment history, Integration monitoring | Engineers and platform operators |
| Administration | Teams, Permissions, Configuration, Notifications, AI governance | Administrators and delegated governance leads |

## Shared interaction contracts

- **Navigation and records.** Use responsive rail and top bar, breadcrumbs, pinning, Ctrl+K search and focus mode. Open files, attributes and all other data records full-page. Preserve local filters, sorting, paging, both scroll offsets and focus on return through Back, Escape or browser history. Escape dismisses an open dialog before leaving a record. Keep direct links permission-aware.
- **Lists and counts.** Provide search, filters, configurable columns, grouping, Shift multi-sort, keyboard resize, row density, saved views and selection. Retain a sticky header and frozen identifier. Virtualise rendered rows and fetch enterprise lists with stable server-side sorting, filtering and pagination. Identify which summary items filter the list. Label whether totals represent all authorised items or the active query. Show explicit loading, empty, unavailable, stale and access-limited states. Filtered export uses the authorised query, agreed projection and a bounded, auditable export path.
- **Focused edits.** Use labelled forms with visible focus, inline validation and explicit save/confirmation. Preview and cancellation produce no writes. Display pending impact, review state, and actionable conflicts with a route to reload. Restore focus to the initiating control after cancellation or error. Require a rejection reason. The distinction between editing a definition and one assignment stays visible in action names and form content.
- **Accessible visual system.** Keep Barlow body text, JetBrains Mono identifiers, compact light surfaces and text labels for every status. Preserve text and icon cues with colour. Support keyboard scrolling and grid navigation, high-contrast focus, accessible names and status announcements. Test at 1280 × 800, 1440 × 900, 1920 × 1080 and 768 × 900 against the visual specification. Test zoom and reflow with long names, wrapped controls and on-screen keyboards.

## Critical detail templates

**Incident.** Lead with dataset, batch date, authoritative run ID of the canonical batch and scope. Label superseded batches in historical views and link the correction chain. Display exception numerator and recorded-control denominator, Red/Amber/Green/unscored counts, expected versus scored completeness, file transition where changed, distinct affected attributes and status-change count. Scope table starts at whole file, followed by attributes. List prior and current scoring, changed and absent checks, comparability warnings, individual violation and checked counts, investigation actions and evidence. Show unavailable counts as a dash. Link to attempt history, reference specification and related status changes. In Recovery, show which original checks have comparable Green evidence and identify missing or unscored checks that block verification.

**Coverage.** Show covered/required, percentage or No policy, gaps, pending, manual reviews and fields without policy. Explain each check’s policy release, applicability and approved or pending match. Keep visible and selected field counts explicit. Reset detail selection when filters change. When no fields are selected, preview the visible fields. Preview date or range parameter gaps and proposals. Confirmation creates only missing, valid pending links.

**Impact and evidence.** Display valid-as-of and recorded-as-of filters with timezone and event times. Distinguish potential downstream impact, confirmed batch consumption and unknowns. Show technical status, business priority and rationale as separate fields. Expose raw and adjusted waiver outcomes, exclusions, denominators and policy version. In AI detail show evidence links, source version, uncertainty, stop reason and reviewer disposition. Production job screens expose scheduled execution history and read-only previews. Shift handovers, on-demand production job launches and file delivery management are outside the workspace.

**Verification.** Demonstrate that a keyboard user can open a Red incident, launch the correct scope's investigation, return to the same grid context and follow the record permission boundary. Review source and prior/current evidence ordering. Check a failed approval submission, a stale revision, cancelling a coverage preview, and a saved view that refers to a field the user can no longer access.
