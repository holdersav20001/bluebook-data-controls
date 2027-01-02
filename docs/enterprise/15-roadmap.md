# 15 · Implementation roadmap

[Specification index](README.md) · Proposed delivery sequence for workplace teams

## Start with a verifiable business outcome

Take one scheduled dataset from discovery through approval, execution, incident, investigation and recovery. A reviewer must be able to reconstruct why a control applied, which records it assessed, who approved it and how the team verified the fix. Use synthetic data first. Schedule the sequence by exit evidence. Funding, staffing, environments and dates are open.

| Stage | Accountable lead | Deliverable and dependencies | Exit evidence |
|---|---|---|---|
| 0 · Scope | Product owner | Select pilot, owners, scopes, critical fields, approved environments and trusted sources. Agree terms and risk thresholds. | Signed baseline, sample cases, expected outcomes and decision register. |
| 1 · Identity and trust | Data architect | Implement scoped identity, temporal catalogue, evidence store, authorisation, approvals, audit, migrations and outbox. | A rename preserves identity, duplicate names stay separate and a prohibited read fails across channels. Restore a clean database and replay events. |
| 2 · Discovery and controls | Engineering lead | Import 10 Glue jobs and 10 dbt models, map existing checks, implement typed definitions, assignment forms, coverage policies and release compilation. | Reviewed extraction scorecard, gap explanations and deterministic plan for one file and one table. No discovered control executes automatically. |
| 3 · Shadow execution | Platform lead | Build EventBridge admission, snapshot adapters, PySpark operators, receipt validation and authority selection. Run in isolation alongside the current process. | Compare counts and statuses, explain discrepancies and prove retries, correction and blocked-input behaviour. |
| 4 · Operational pilot | Operations owner | Enable full-page incidents, coverage, investigations, contracts, waiver views, reconciliation and recovery. Route notifications to a test destination. | Operator completes AT-13 and drills through AT-04 and AT-05 without platform assistance. Verify real deadlines and service budgets before live routing. |
| 5 · Connected evidence | Lineage owner | Build the Neptune projection from reviewed claims, add observed consumption and expose scoped impact queries. | Rebuild from source, reproduce historical queries, test revocation and demonstrate operation through graph outage. |
| 6 · Assisted investigation | AI service owner | Benchmark deterministic search, then enable read-only Agentic RAG for an opt-in group. | AT-10, security review and agreed quality and cost gates pass. Demonstrate immediate disablement and manual completion. |
| 7 · Expansion | Service owner | Onboard by domain, increase concurrency in steps and review effectiveness, reliability and spend. | Each wave meets the agreed observation period with accepted risks, support ownership and tested rollback. |

Discovery and UI prototyping can proceed during stage 1 against fixtures. Graph experiments may start on synthetic identities. Production evidence depends on trusted ingestion. Operational adoption can proceed without model access. Use the [acceptance record](14-acceptance.md) at every gate.

## Work packages for implementation agents

1. **Catalogue team.** Deliver versioned migrations, rollback or forward-repair scripts, seed fixtures, review procedures and isolation tests. Extend the core DDL with workflow, policy, case, authorisation and audit storage. Record a schema decision for each extension.
2. **Execution team.** Deliver operator registry, parameter schemas, release compiler, snapshot adapters and a local harness. Share one set of boundary fixtures between server validation, UI preview and PySpark. Prove handling of precision, null, blank, timestamp, empty input and duplicate keys.
3. **Integration team.** Publish machine-readable HTTP, event and manifest schemas with compatibility tests. Implement outbox, retry queues, reconciliation and quarantine. Provide deployment templates, least-privilege identities, alarms and dashboards per environment.
4. **Product team.** Use the [UI brief](11-user-interface.md) and [reference screens](../../reference/) to build deep-linkable lists and full detail pages. Test with hundreds of datasets, long names, narrow displays and keyboard users. Show effective and pending revisions together.
5. **Evidence team.** Compare static extraction with runtime signals using adjudicated fixtures. Deliver the graph loader, historical query suite and tool contracts. Retain confidence, conflicts and provenance when presenting answers.
6. **Independent reviewers.** Reproduce acceptance using a fresh environment. Challenge ambiguous evidence, unauthorised reads, correction races and degraded dependencies. Record residual risk and retest fixes before the accountable owner signs.

Every change should identify the requirement, acceptance case, migration impact, telemetry, owner and reversal procedure. Use independently reviewed changes for common schemas and operator semantics. Keep sample identifiers and datasets synthetic in public repositories.

## Migration and cutover

Inventory existing schedules, scripts, inline checks, approved policies, tickets and evidence. Export source versions read-only and record counts and source digests. Keep the demonstration SQLite workspace separate. Import genuine workplace assets through staging with a crosswalk from source identity to scope, stable asset, revision and evidence ID. Quarantine unknown owners, ambiguous aliases, changed parameter meaning and missing approval history. Report imported, rejected and unresolved counts against the source total.

Run shadow evaluations on identical inputs. Compare eligible population, exclusions, failed rows, precision, thresholds, status and elapsed time per assignment. Document legitimate differences and collect owner approval. Include a month-end or equivalent special window. Never let shadow outputs page users, change official coverage or supply recovery evidence.

Before switching a domain, record the last official occurrence, freeze overlapping configuration changes, reconcile outstanding cases, verify restore points and nominate the next schedule owner. Switch at a declared window boundary with one official publisher per scope and occurrence. Reconcile the first expected schedule against the actual receipt and review pending notifications before widening access.

If admission duplicates work, evidence is lost, results diverge without explanation or scope isolation fails, pause promotion and contain the affected route. Preserve in-flight attempts and evidence. Restore the previous trusted publisher for the next explicitly unowned window after reconciling outstanding intents. Use approved correction for published errors. Rebuild derived views from verified records. Never rewind the audit log or invisibly rewrite a past result. Record the decision, blast radius, affected windows and recovery proof.

## Decisions requiring workplace sign-off

| Decision | Proposed starting point | Owner and deadline |
|---|---|---|
| Source of identity and organisational isolation | Environment and domain scope with explicit shared references | Enterprise architect before catalogue migration |
| Required checks and exceptions | Versioned tag and contract policy with explained matches, independent waiver approval | Steward before coverage publication |
| Calendars and comparability | Agreed business window, source watermark, grace period and snapshot method per source | Producer before scheduled testing |
| Storage and recovery | Managed PostgreSQL and versioned S3 with measured retention and restore objectives | Platform and records owners before real evidence |
| Notifications and cases | One accountable system per workflow field and transition-based deduplication | Operations before live routing |
| Graph readiness | Confirm available Neptune environment, network route, capacity and query language | Graph owner before loading workplace metadata |
| Model access | Disabled until endpoint, geography, logging, evaluation and funding are accepted | Security and AI owners before any real case |
| Expansion budget | Establish cost per accepted batch and per investigation using pilot measurements | Service owner before each wave |

Review the register after each wave. Defer automated remediation and unrestricted model actions. Any proposal to expand those permissions requires a separate design and approval.
