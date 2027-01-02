# 09. Data reconciliation

**Status — Proposed enterprise design.** The current Glue evaluator reads one primary target and evaluates typed predicates against its rows. This proposal adds controlled comparisons across pinned inputs, with every assignment attached to one primary dataset. It includes record counts, control totals, distinct keys, source-to-target differences, rejection accounting, cross-system totals and approved adjustments. See the [current Glue implementation](../../bluebook-v2/GLUE.md) and [platform review](../Platform-Review.md).

## Comparison contract

An approved reconciliation is a versioned control assignment. Its operator selects a comparison grain, metric schema and mismatch logic. The assignment revision specifies the primary target, named reference roles, match mode, expected cardinality, segment policy, exact comparison rules and severity mapping. Every reference is a read-only input with an authorised source binding. The primary target determines the owning team, release and scheduling boundary.

| Contract element | Required detail |
|---|---|
| Inputs | Primary plus required references named by role. Optional references require an explicit missing-input policy and visibility in evidence. |
| Selection | Batch window, partition predicates, producer watermarks, as-of snapshot policy, cut-off/grace period and applicable calendars. |
| Grain | Whole dataset, policy key, contract period, currency or declared composite key. Field types, collation, null handling and duplicate policy are explicit. |
| Measure | Count, distinct count, exact decimal sum, or approved typed transformation. Specify currency, sign convention, precision, scale and the rounding boundary. |
| Equation | Signed reference weights and named adjustment roles, with debit/credit or accepted/rejected semantics. |
| Scoring | Required segments, denominators, data completeness gates, absolute and relative tolerances and threshold versions. |

Neptune or metadata discovery may propose candidates. Data owners must approve the business meaning, join keys and mapping revision before activation. A regulated ledger comparison should approve access, storage and retention of exception evidence. Match keys and sparse samples may identify individuals even when emitted without complete source rows.

Use a stable logical_batch_id for the scheduled occurrence and distinct run_id per execution attempt. Resolve dataset_version_id and input_snapshot_id for each named binding before admission. The dataset version identifies the approved schema and source binding. The snapshot identifies the exact immutable materialisation read under that version. Persist both, alongside its source window, watermark and evidence reference. Align windows using declared equality keys, business effective periods and compatible watermarks. For snapshot comparisons require the intersection of pinned as-of coordinates or the approved mapping between different source timelines. An Oracle table live view and a PostgreSQL table live view do not establish an aligned snapshot. Require recorded source coordinates such as an Oracle SCN or a controlled PostgreSQL extract from a single consistent read snapshot with an auditable source offset where available. For S3 require versioned immutable materialisations. Recheck missing prerequisites within the governed grace window before allocating an attempt. If no acceptable reference resolves, record an unscored admission outcome with the failing role, watermark and expected cut-off. After admission, an unreadable pinned snapshot blocks the attempt. Never fill a missing input with zeros. Frozen references and mapping versions carry forward on infrastructure retries. Preserve any later business correction with its own approval and supersession chain. See [execution](05-control-execution.md) for attempt acceptance.

## Deterministic execution

1. Validate each dataset's schema, input version, declared grain, timezone assumptions and full window coverage at read. Canonicalise keys using typed identity conversions. Avoid string concatenation and implicit trimming, case folding or casting. Quarantine null or malformed keys by rule policy and count them separately.
2. Check expected cardinality before joining. Aggregate by declared segment and key for each role. Report unexpected duplicate keys independently. An explicitly approved one-to-many relationship must define its aggregation before any join. Use distinct-key comparisons or preaggregation to prevent Cartesian inflation. Record source and primary populations before and after filters.
3. Align with a full outer join on canonical keys or segments, or use exact distributed anti-joins for unmatched keys. Count records missing from either side, legitimate duplicates, invalid keys and value mismatches. Use a common exact decimal type for financial measures and fail safely on overflow. Convert currencies only with a pinned exchange-rate reference and business-approved rounding. Calculate signed residuals separately per segment so opposite differences cannot cancel. Persist global totals as context.
4. Evaluate each segment using frozen tolerance policy. For example, a Green segment may require |residual| ≤ max(absolute floor, relative tolerance × |expected|) and an Amber segment may use a wider approved band. Store both component tolerances, the combined limit and signed difference. With expected total zero, use the absolute rule and mark relative variance undefined. Signed segment counts and source populations are required evidence. Emit a reconciliation-level score when applicable using a declared denominator such as matched and unmatched eligible keys. A pass rate follows Green ≥ Green threshold, Amber ≥ Amber threshold, otherwise Red. Critical required segments can have their own mandatory result and alert. An incomplete comparison has an explicit unscored outcome even if available segments balance.
5. Write bounded keyed mismatch evidence to a governed S3 location and publish summary counts, per-segment residuals and immutable evidence references. Record assignment_revision_id, scope_id, run_id, logical_batch_id, release_id, dataset_version_id and input_snapshot_id per input role, the mapping version, tolerance policy and filter and adjustment counts. Use a deterministic sort and stable sample selection where permitted. Evidence for replay should preserve equivalent exceptions across Spark partitioning changes.

### Source, clean and rejected example

A policy migration compares Oracle source (expected) to the clean S3 output (primary) plus the reject ledger (reference). Align both references to the same snapshot and migration partition. Resolve the Oracle source to its consistent read coordinate and retain the exact clean and reject dataset versions.

| Role | Records | Premium in GBP |
|---|---:|---:|
| Source | 1,000,000 | 500,000,000.00 |
| Clean | 999,500 | 499,800,000.00 |
| Rejected | 500 | 200,000.00 |
| Residual, source less clean less rejected | 0 | 0.00 |

Control totals explain the movement. An independent reject-rate policy still records 500 rejected records. If a retry republishes a reject partition, frozen object versions and key uniqueness prevent accidental double counting. For adjustments, compare the raw equation first, then report a separate approved equation with reason-code totals. A business-approved write-off or contract rounding policy must be enumerated as a versioned adjustment rather than hidden inside a bigger tolerance.

## Operations and acceptance

Show one comparison per assignment and logical batch with an attempt history. Present the latest authoritative outcome, status before adjustments, signed differences, tolerance, discrepancy counts and drilldown grouped by dataset role and segment. Alert when a material residual is confirmed or a required comparison remains unscored beyond its deadline. Use notification deduplication by logical batch and signal identity and link to the responsible source binding if observed evidence supports that attribution. Use historical lineage to distinguish impacted consumers from consumers known to have processed the mismatched snapshot.

Start with exact count and financial totals for a bounded group of datasets. Add exact key differences when summary comparisons leave discrepancies unexplained, then support audited cross-system adjustments. Plan Spark partitioning by date and key with predicate pushdown, partition-local aggregation and bounded shuffles. Small references may be shared when memory budgets permit. Avoid sampling as a replacement for financial totals or a proof of absence. Estimate execution budget from input bytes, group cardinality, shuffle volume and worst-case skew before expanding coverage.

Test exact balances with known rejects, duplicate keys in both roles, offsetting segment differences, unmatched keys in each direction, partial partitions, absent optional and required inputs, zero expected totals, threshold equality and decimal overflow. Test replay against a later revision of the same source table and assert identical output from pinned references. Shadow against reconciliations already maintained by Finance or data owners and investigate disagreements by scope, cut-off, grain and adjustment version. Require an independent reviewed reconciliation for launch. See [execution](05-control-execution.md), [observability](08-observability.md) and [metadata extraction](../Metadata-Extraction.md).
