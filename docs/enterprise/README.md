# Bluebook enterprise architecture and functional design specification

**Review draft · 15 chapters · 23 functional requirements · 13 acceptance scenarios**

Bluebook helps operations teams answer four questions about a file or table. What changed in the latest run? Which attributes and controls explain it? Who is affected? What evidence would demonstrate recovery?

This is a proposed workplace architecture. The [existing application](../../README.md) is a locally runnable reference with generated data, a rule compiler and a Glue example. Its local state, sample policies and displayed incidents illustrate interactions. Enterprise services, production policy, source connections, permissions and performance remain subject to implementation and verification.

## Reading guide

| Chapter | What the reader can decide or build |
|---|---|
| [01 · Business requirements and operating model](01-operating-model.md) | Responsibilities, decisions, exclusions and operating workflows |
| [02 · Functional requirements](02-functional-requirements.md) | FR-01 through FR-23 and their relationship to the 20 review topics |
| [03 · Logical and physical data model](03-data-model.md) | Scoped identities, versioning, PostgreSQL core DDL and conditional publication |
| [04 · Metadata discovery and extraction](04-metadata-discovery.md) | Glue, PySpark, dbt and runtime evidence collection and review |
| [05 · Control execution](05-control-execution.md) | Release compilation, frozen inputs, retries, acceptance and scoring |
| [06 · Knowledge graph and temporal lineage](06-temporal-lineage.md) | Neptune projection, field dependencies, observed consumption and historical queries |
| [07 · Agentic RAG](07-agentic-rag.md) | Read-only investigation tools, evidence, budgets and evaluation |
| [08 · Observability and anomaly detection](08-observability.md) | Signals, baselines, incidents and recovery |
| [09 · Reconciliation](09-reconciliation.md) | Comparison windows, keys, exceptions and balancing |
| [10 · Security, governance and audit](10-security-governance.md) | Permissions, separation of duties, evidence and retention |
| [11 · User interface](11-user-interface.md) | Full-page workflows, responsive tables and role-based actions |
| [12 · Integration architecture](12-integration.md) | Service boundaries, proposed HTTP operations, events and failure handling |
| [13 · Non-functional requirements](13-non-functional.md) | Provisional service targets, sizing, cost and recovery |
| [14 · Testing and acceptance](14-acceptance.md) | Traceability matrix, synthetic fixtures, release gates and verified local checks |
| [15 · Implementation roadmap](15-roadmap.md) | Work packages, pilot, migration, cutover, rollback and open decisions |

Operations and maintenance reviewers can start with **01, 11 and 14**. Architecture and engineering teams should read **02, 03, 05 and 12** together before defining interfaces. Reviewers should use **10, 13 and 14** to challenge each increment. Chapter 15 assigns decisions and dependencies.

## System context

```mermaid
flowchart TB
  Producers[Oracle, PostgreSQL, S3, Glue and dbt] --> Discovery[Metadata observations]
  Discovery --> Review[Steward review]
  Review --> Catalogue[(Governed catalogue and policies)]
  Catalogue --> Plan[Approved control release]
  Schedule[EventBridge] --> Admission[Scheduled admission]
  Plan --> Admission
  Producers --> Snapshots[Immutable input references]
  Snapshots --> Admission
  Admission --> Glue[Glue PySpark]
  Glue --> Validation[Manifest and outcome validation]
  Validation --> Facts[(Authoritative results and evidence)]
  Facts --> UI[Incidents and investigations]
  Catalogue --> UI
  Catalogue --> Graph[Neptune lineage projection]
  Facts --> Graph
  Graph --> Tools[Scoped evidence tools]
  Facts --> Tools
  Tools --> Agent[Optional Agentic RAG]
  Agent --> UI
  UI --> Human[Human decision and remediation]
  Human --> Review
```

### Decisions that shape the design

- **One primary dataset per control job.** Configure reusable operators once. Bind typed parameters, severity thresholds and effective dates to a specific dataset or attribute. A reconciliation may reference additional approved snapshots. EventBridge initiates production processing. Operations can inspect and investigate without launching jobs or managing deliveries.
- **Separate configuration from observation.** A published control can be updated through a successor draft. Existing links keep their pinned revision. The catalogue shows pending and approved work together. Only approved effective assignments enter a production release.
- **Separate coverage from quality.** Coverage measures which policy obligations have matching approved assignments. Quality measures outcomes on the observed population. A fully covered file can fail every check. Where no policy applies, the UI says so.
- **Keep a trusted history.** PostgreSQL owns decisions and operational records. S3 retains versioned artefacts. Neptune accelerates relationship queries and can be rebuilt. Evidence retrieved by AI inherits the caller’s access and cites source versions. Human decisions remain independently auditable.

### Shared identifiers

| Identifier | Meaning across chapters |
|---|---|
| scope_id | Authorised environment and organisational boundary |
| dataset_version_id | Published specification of a file or table |
| input_snapshot_id | Frozen materialisation read for one input role |
| assignment_revision_id | Specific control binding and parameters |
| release_id | Immutable compiled plan |
| logical_batch_id | Scheduled occurrence, stable across ordinary retries |
| run_id | Globally unique attempt, allocated after admission |
| event_id | Durable identity used to deduplicate delivery |

Use UTC instants and half-open effective windows. Preserve the local business calendar and date independently. An authoritative attempt is selected once per logical batch. The canonical batch is the selected batch for a business window. A separately approved correction can replace that window selection while keeping both batches intact.

## Walk through a synthetic incident

Consider a policy file with 100 tested rows per check. Green starts at 95% and Amber at 90%. Each row below shows the number passing. These values illustrate the acceptance fixture in chapter 14.

| Attribute | Approved check | Monday | Tuesday |
|---|---|---|---|
| Policy number | Not Null | 100 Green | 100 Green |
| Policy number | Unique | 93 Amber | 84 Red |
| Premium | Range | 100 Green | 93 Amber |

Tuesday’s Glue job succeeded. The file moved from Amber to Red. Policy number moved from Amber to Red and premium from Green to Amber. The incident list shows **one dataset/run, two exceptions out of three checks, two affected attributes and three status changes**. The counts describe different things. The two failing populations could overlap, so the operator cannot infer a unique number of affected rows from these aggregates.

Opening the row replaces the list with a full detail page. The operator sees the release, input evidence, current and previous results and each changed attribute. They can open one investigation, check downstream consumption and assign an owner. A later comparable authoritative observation supplies recovery evidence. A missing mandatory check keeps recovery unverified.

## Handoff and review

Use [the platform review](../Platform-Review.md) for rationale, [metadata extraction](../Metadata-Extraction.md) and [Neptune and GraphRAG](../Neptune-GraphRAG.md) for background, and [the UI reproduction guide](../Bluebook-UI-Specification.txt) and [application design](../../DESIGN.md) for the prototype. When implementing the target, record departures from this draft as reviewed decisions.

The architecture, functional and operations reviews reconciled schema identity versus input snapshots, preflight visibility before a run exists, retry and correction authority, and access checks on reused AI results. These are design reviews. Workplace approval, security assurance and deployment testing remain open.

Start the pilot with ten Glue jobs and ten dbt models. Follow one connected dataset through discovery, approval, scheduled execution, investigation and verified recovery before expanding. Keep real workplace examples and credentials out of the public repository.
