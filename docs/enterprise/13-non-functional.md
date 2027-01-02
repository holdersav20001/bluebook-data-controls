# 13. Non-functional requirements and scale

**Status — Proposed for pilot measurement.** The local Bluebook demonstration and Glue fixture tests do not establish production throughput, availability or cost. The targets below are illustrative acceptance budgets. Platform operations, domain owners and the security lead agree the measured workload, reporting boundaries, resilience requirements and funded capacity before production. See the [platform review](../Platform-Review.md#17-scalability-and-cost), [operating model](01-operating-model.md) and [control execution](05-control-execution.md).

## Provisional service objectives

Measure production objectives in UTC over rolling 30-day windows once the pilot reaches a representative load. Report availability and latency by scope and surface, as well as the aggregate. Capture events at the trusted service boundary and use independent probes to detect missing metrics. Establish warnings for low sample volume and report incomplete measurement.

| Objective | Provisional target | Measurement |
|---|---|---|
| Operator read availability | 99.9% | Valid authenticated requests to catalogue, incidents, results and evidence metadata succeed within 5 seconds. Expected access denials appear in separate security metrics. |
| Operator read latency | p95 ≤ 750 ms | Server time for filtered hot investigation queues, scoped lookups and the first page of catalogue results. Measure UI navigation latency separately with keyboard and network-constrained probes. |
| Governance write latency | p95 ≤ 2 seconds | Draft and approval commands through transaction commit and receipt. Background policy previews, indexing and exports report progress separately. |
| Schedule admission | 99% of eligible occurrences admitted within 5 minutes | Measure from the later of scheduled instant or required snapshot readiness. Report unavailable inputs, invalid plans and expired admission windows with their own counts and delays. |
| Production attempt completion | 95% of admitted standard batches receive a validated authoritative outcome within 30 minutes | Measure from admission through provider queue, retries and validated result acceptance. Batches with no authoritative outcome by the deadline consume the error budget. Publish separate target classes for heavy reconciliation and backfills. |
| Result visibility | p95 ≤ 2 minutes, p99 ≤ 5 minutes | Measure from validated authoritative acceptance to results and incident projection visibility. Track provider-finish-to-ingest latency separately so a stalled ingestion path remains visible. |
| Freshness signal | 99% within 5 minutes of policy deadline | Compare independent expected-slot deadlines and actionable signal creation. Validate both missing and normally empty batches. |
| Graph and AI latency | p95 ≤ 5 seconds for approved bounded graph queries, AI initial acknowledgement ≤ 2 seconds | Apply per-request depth, fan-out and evidence limits. Return explicit budget and freshness outcomes. Graph and AI degradation leaves execution and core triage available. |
| Regional recovery | Provisional RTO 4 hours and RPO 15 minutes for authoritative operational state | Measure RTO from declaration to restored, reconciled service. Measure RPO against the latest acknowledged consistent recovery point. Object evidence and relational state must be reconciled before serving historical results. |

For the pilot, review error-budget consumption weekly. Page the owning platform responder for sustained fast burn or unsafe result integrity. Route failed quality expectations and missing input responsibility to domain teams under their own runbooks. Pause expansion or non-critical changes after exhausting the relevant budget. Authoritative acceptance, approval checks, identity isolation and source integrity remain correctness requirements during degraded operation.

## Throughput, storage and cost model

The baseline assumption is 1,000 datasets × 100 attributes × 3 daily assignments. This yields **300,000 evaluations per day**, **109.5 million per 365-day year** and **547.5 million in five years**. The five-year total illustrates capacity and does not establish retention. A clustered schedule window of two hours implies about 42 evaluation facts per second and 8.3 dataset admissions per minute on average within that window. A load test must also model much narrower high-volume clusters, wide datasets, skew, retries, approved correction batches, multiple intraday schedules and compaction. Growth should be estimated by stage and scope. With illustrative 25% attempt overhead, process 375,000 attempt-level evaluations daily before reconciliation sub-results or samples.

Use PostgreSQL for operational entities, permissions, decisions, ingest receipts and bounded recent query projections. Use governed S3 historical tables with Iceberg where beneficial for large result and observation fact scans. Hot history depth is a pilot decision. Partition by strategic dimensions such as scope and batch month, and validate that representative queries prune partitions. Compact small files and monitor manifest growth. Preserve authority pointers and scoped evidence references across archival. Measure how index maintenance and temporal corrections affect database write amplification.

For an illustrative compressed 400 bytes per evaluation, the baseline facts are about 120 MB per day and 219 GB over five years in decimal units. Measure actual sizes across evidence, waivers, fan-out, partition metadata, replicas and backups. Place raw exception evidence under separate retention and storage controls. Budget snapshots and restoration copies explicitly. Dataset bytes read dominate workload cost for many controls, so avoid estimating Glue capacity from evaluation counts alone.

Budget each recurring path with measured unit prices for the selected environment and region.

| Cost component | Inputs for estimate |
|---|---|
| Glue | Sum worker capacity × billable runtime × regional unit price by job class. Model queue occupancy, source bytes scanned, shuffle, retries and persistent variance. |
| S3 and analytical history | Stored bytes × retention and storage class, plus object operations, compaction, replication, retrieval and queried bytes. |
| PostgreSQL | Compute, storage, read/write I/O, backup and replicas. Test ingest bursts and concurrent operator queries. |
| Graph and AI | Graph reads/writes, storage, indexing, model tokens and evidence retrieval per scoped request. Bound costs by team, workload and decision tier. |
| Observability and transfer | Log volume, metrics cardinality, egress, cross-environment or regional transfer and connector processing. |

Cache reusable inputs only when measured performance improves and version and permission context can be enforced. Push down columns and safe predicates. Limit parallelism globally, per scope and per source. Reserve capacity for scheduled workloads separately from authorised replay and shadow work. Expose bytes read, shuffle, runtime, retries and cost per successful target, while reporting costs from unsuccessful attempts. Test skew mitigation, workload isolation and throughput when analytics and ingestion compete.

## Failure handling and recovery

| Situation | First response and recovery verification |
|---|---|
| Schedule missing, duplicate or burst | Compare EventBridge occurrence evidence against the expected-slot ledger. Preserve the occurrence key on duplicate delivery. Let the governed recovery service admit eligible work at controlled concurrency. Verify no duplicate attempts were accepted and delayed slots remain visible. |
| Glue submission outcome unknown | Fence the existing intent and reconcile provider history before authorising a retry. If an admitted attempt fails, apply backoff under its original release and snapshot binding. Verify that terminal attempt history and the canonical pointer agree. |
| Source unavailable or snapshot invalid | Record readiness failure against the batch before admission, or Blocked against an admitted attempt. Escalate to the source owner. Replay only under the applicable admission or recovery policy. Keep existing snapshots frozen and use an approved correction for replacement data. |
| Ingestion backlog or conflicting manifest | Pause affected ingestion paths when integrity cannot be established. Quarantine conflicts, retain attempt evidence and resume from validated receipts. Replay immutable manifests and outbox events idempotently. Compare receipt counts, expected assignments, canonical batch pointers and projections with source records. |
| Database restore or regional outage | Isolate the failed writer. Restore PostgreSQL from the approved recovery point, recover object evidence and validate scope controls. Reconcile scheduled slots, in-flight attempts and outbox offsets with external systems before reopening writes. Verify recovery time, missing windows and last confirmed consistent point. |
| Graph, notification or AI unavailable | Preserve committed operational records. Show bounded feature degradation and evidence freshness. Replay projections or notification receipts after recovery. Rebuild derived graph and indexes from authorised committed events. |

Test each path before launch and at a pilot-agreed cadence. Recovery evidence includes UTC timestamps, decisions, postponed work, achieved RPO and RTO, and corrected causes. Never conceal partial output when the platform can only certify it as diagnostic. Keep systems serviceable in read-only mode where scoped evidence remains consistent.

## Load and resilience acceptance

- Reproduce the baseline volume with the peak concurrency agreed for Glue, PostgreSQL and analytical queries. Run a soak that crosses a compaction cycle and a calendar boundary. Verify service objectives and per-scope workload fairness under burst load.
- Inject duplicate and reordered schedule events, lost submit acknowledgement, speculative attempt completion, rejected manifests, partially written S3 outputs, queue backlogs, quota exhaustion and unavailable inputs. Assert zero duplicate authoritative batch projections and no completeness claim for partial results.
- Exercise correction acceptance and restore from backup with sampled scopes, object references and audit trails. Verify pinned releases, snapshots, authoritative attempt history, incident evidence and observed recovery point by reconciling against the workload ledger.
- Verify pagination, query timeouts, bounded memory, asynchronous export budgets, accessibility and scoped results under pressure. Simulate graph and AI loss while operators continue standard triage. Capture metrics with both normal and failing load to exercise alerting.
- Publish the workload profile, target classes, assumptions, runbook owners, measurements and unresolved bottlenecks. Require independent acceptance of production capacity and recovery evidence before expanding deployment.

See [data model](03-data-model.md), [observability](08-observability.md), [security and governance](10-security-governance.md), [integration](12-integration.md) and [acceptance](14-acceptance.md).
