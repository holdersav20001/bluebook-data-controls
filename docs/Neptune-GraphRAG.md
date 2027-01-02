# Amazon Neptune and Agentic RAG for Bluebook

For the full ingestion design, see [Automated metadata discovery from AWS Glue, PySpark and dbt](Metadata-Extraction.md). It covers static and runtime extraction, provenance, embedded controls and the pilot plan.

**Status** — Architecture proposal for review. No cloud resources or AI services are configured by this document. All examples are synthetic.

**Recommendation** — Start with Amazon Neptune Database to answer one operational question reliably. When a field deteriorates, which upstream fields could explain it, and which reports may be affected? Show operators the evidence path first. Then introduce **Agentic RAG** to plan and revise investigations using Neptune, exact result queries, technical evidence and document retrieval.

A **knowledge graph** stores identifiable things and the relationships between them. A **GraphRAG** assistant retrieves a relevant portion of that graph, supporting records and authorised documents, then asks a language model to explain the evidence. Bluebook can use its catalogue directly. It does not need to infer already approved relationships from free text. [Microsoft GraphRAG](https://microsoft.github.io/graphrag/) describes a related approach that extracts relationships and communities from documents.

## An operator's first investigation

Assume the job completed successfully. The controls for one dataset produced these results.

| Scope | Previous | Current | Evidence |
|---|---|---|---|
| Whole file | Amber | Red | Worst scored result across three assignments |
| policy_number | Amber | Red | Not Null fell from 100% to 84%. Unique improved from 93% to 100%. |
| premium | Green | Amber | Numeric range fell from 100% to 93%. |

Incidents shows **one dataset run, two exceptions, two affected attributes and three status changes**. The file transition adds no extra failed control.

1. Select the row to open the full-page incident. Select **Trace upstream** beside policy_number.
2. Follow the field mapping to the Oracle extract. Show the transformation, mapping version, supplying run and earlier pass rate. Mark missing evidence explicitly.
3. Select **Assess impact**. List dependent fields, reports and owners. Distinguish potential exposure from verified consumption of this batch.
4. If several incidents share the same mapped source and batch, suggest a group. Let the operator choose the incidents and open a single investigation. Preserve each original incident and its evidence.
5. Select **Start AI investigation** to request an adaptive evidence review. The operator records a decision and verifies recovery against later scheduled results.

A useful answer might read, “The extract and target both recorded 84% completeness. The extract finished first. Check whether the same records were missing before the transformation. The available counts cannot establish the cause.” Link both statements of fact to their respective run results. If the extract result is unavailable, omit the comparison.

## What exists today

| Existing reference | Extension needed |
|---|---|
| [Operations](../bluebook-v2/operations.js) follows job inputs and outputs and captures investigation evidence. | Add versioned attribute mappings, batch-specific dependencies, report consumers and many-to-many case membership. |
| [Rules](../bluebook-v2/rules.js) computes transitions, exceptions and recovery and compiles approved assignments. | Keep these calculations deterministic. Preserve their inputs and rule versions in evidence. |
| [Coverage](../bluebook-v2/catalogue.js) uses a fixed set of tag mappings. | Introduce approved policy versions, applicability conditions, exemptions and reasons for each requirement. |
| [Local service](../bluebook-v2/serve.mjs) uses SQLite and workspace revisions. | Add authenticated services, durable event publication, result ingestion and operational storage for production. |
| [Glue reference](../bluebook-v2/GLUE.md) produces results in S3. | Ingest completed manifests, reconcile missing runs and link each result to its released plan. |

The prototype lacks live result ingestion, a Neptune connection and an AI assistant. Keep the [existing UI specification](Bluebook-UI-Specification.txt) as the baseline. New actions in this proposal are future work.

## Proposed AWS architecture

```mermaid
flowchart TD
    EB[EventBridge] --> P[Plan publisher]
    DB[(Operational database)] -->|Approved versions| P
    P -->|One target and immutable plan| G[AWS Glue]
    S[Oracle / PostgreSQL / S3] --> G
    G --> R[(S3 results and manifests)]
    R --> I[Result ingestion]
    I --> DB
    DB -->|Committed changes| W[Graph projection worker]
    W --> N[(Neptune Database)]
    UI[Bluebook] --> API[Authorised Agentic RAG orchestrator]
    API -->|Bounded graph queries| N
    API -->|Results and decisions| DB
    API -->|Approved excerpts| D[Runbooks and prior cases]
    API -->|Read-only tools| T[Glue, dbt, Git and redacted logs]
    API -->|Plan and evaluate evidence| M[Approved language model]
    M -->|Propose next check or report| API
```

**Confirm the available Neptune service first.** This design assumes [Neptune Database with openCypher](https://docs.aws.amazon.com/neptune/latest/userguide/access-graph-opencypher.html) and a property graph. Ask the platform team which service, engine version, graph model, region, network path and IAM roles are available. If the existing graph is RDF, agree a SPARQL mapping before implementation. If only [Neptune Analytics](https://docs.aws.amazon.com/neptune-analytics/latest/userguide/what-is-neptune-analytics.html) is available, start with a snapshot-based analysis pilot and report its freshness. Do not assume a transactional endpoint exists.

| Store | Responsibility |
|---|---|
| Operational database, for example PostgreSQL | Authoritative definitions, versions, approvals, policies, run identities, decisions, permissions and evidence references. |
| S3 and queryable result history | Immutable plans, manifests and high-volume evaluations. Retain row-level exceptions only under an approved data policy. |
| Neptune | Rebuildable metadata, lineage, version relationships and selected case references. Keep individual routine evaluations in result storage. |
| Optional document index | Approved runbooks and reviewed findings with version, access scope and source location. Add semantic retrieval only after measuring gaps in structured search. |

EventBridge schedules work externally. Each release evaluates one target and all eligible controls. Pending links remain excluded. Operators have no job launch action. A graph or model outage must leave scheduling, approvals, incident counts and evidence review operational.

## Graph contract

Use immutable IDs scoped to the environment and organisation. Store display names separately. Renames retain identity. A field dropped and later recreated with the same name gets a new ID. Each versioned node has a unique version ID and a reference to the stable business identity.

| From | Relationship | To | Why |
|---|---|---|---|
| DatasetVersion | HAS_FIELD | AttributeVersion | Reconstruct the schema for a run |
| AttributeVersion | DERIVED_FROM | AttributeVersion | Follow a target back to its source |
| AttributeVersion | REPRESENTS | BusinessTerm | Find equivalent fields across systems |
| DatasetVersion or AttributeVersion | TAGGED_AS | Tag | Explain direct and inherited classification |
| PolicyVersion | APPLIES_TO | Tag or BusinessTerm | Find the approved reason a check is required |
| PolicyVersion | REQUIRES | ControlDefinition | Identify a generic check independently of its release |
| AssignmentRevision | TARGETS | AttributeVersion or DatasetVersion | Find the scope and parameter reference |
| AssignmentRevision | USES | ControlVersion | Preserve pinned execution semantics |
| ControlVersion | VERSION_OF | ControlDefinition | Compare versions and assess a proposed change |
| ReportVersion | CONSUMES | AttributeVersion | Trace possible business impact |
| DatasetVersion or ReportVersion | OWNED_BY | Team | Route follow-up work |
| Investigation | INCLUDES | Incident | Support grouped investigations |
| Incident | AFFECTS | AttributeVersion or DatasetVersion | Connect evidence to the impacted scope |

On each lineage edge record transformation ID, version, source of evidence, review state and validity interval. Model joins, filters and aggregations explicitly. For example, a premium filter can affect a count even when premium never appears in the report. [OpenLineage column lineage](https://openlineage.io/docs/spec/facets/dataset-facets/column_lineage_facet/) is a candidate interchange format.

Use UTC and half-open validity intervals. Record when the relationship was learned as well as when it applied. Preserve the actual input manifest and version IDs used by each run. A current catalogue path cannot prove which upstream batch supplied a historical result.

## Synchronisation and query design

1. Backfill published metadata and reviewed lineage from a consistent snapshot. Record a source checkpoint and reconcile entity and relationship counts.
2. Commit each source change and an outbox event together. Include event ID, scope, object ID, revision, effective time and evidence reference. Replay from the checkpoint.
3. Deduplicate events, enforce revision order and close superseded edges. Quarantine unresolved references and retry them when dependencies arrive. Preserve historical versions.
4. Ingest results once per run, dataset version and assignment revision. Keep retries under separate run IDs. Translate Glue column, pass rate, violation count and row count into the application's result fields. Quarantine unmatched plan revisions.
5. Expose the graph checkpoint and ingestion time in the UI. When stale, show the last successful refresh and flag incomplete impact analysis. Rebuild into an isolated projection and compare before switching.

### Example upstream lookup

The service resolves an authorised target version from the run. The following openCypher template retrieves one reviewed hop. Parameters come from the service. Use a consistent numeric UTC epoch for the validity fields.

```cypher
MATCH (target:AttributeVersion)-[edge:DERIVED_FROM]->(source:AttributeVersion)
WHERE target.versionId = $targetVersionId
  AND target.scopeId = $scopeId
  AND source.scopeId = $scopeId
  AND edge.reviewState = 'Approved'
  AND edge.validFrom <= $asOf
  AND (edge.validTo IS NULL OR $asOf < edge.validTo)
RETURN source.versionId AS sourceId,
       edge.transformationId AS transformationId,
       edge.evidenceId AS evidenceId
ORDER BY sourceId, transformationId
LIMIT 51
```

Treat this as an illustrative template pending validation on the workplace engine. Scope equality alone is insufficient for access control. Enforce record permissions on every hop and evidence reference. Return at most 50 authorised neighbours per page and indicate truncation only within the permitted set. Track visited version IDs and cap the pilot at three hops. For downstream impact reverse the traversal and follow CONSUMES to reports.

## Other operational questions

| Question | Retrieval and decision rule |
|---|---|
| Why is this control required? | Trace field or inherited tag to effective approved policy, requirement, matching link and any active exemption. Display each version and the reason. Missing lineage or policy data is unknown. |
| What would editing DC-001 affect? | Find linked versions, distinct targets, affected owners and downstream reports. Separate existing pinned links from proposed migrations. Estimate changed failure counts only after evaluating comparable data. |
| Could these incidents share a cause? | Intersect upstream paths for the relevant versions and batch inputs. Rank direct evidence above coincident timing. Show competing hypotheses. Never merge incidents automatically. |
| Have we solved this before? | Retrieve reviewed findings by source, business term, control and symptom. Show resolution and recovery evidence. A previous diagnosis is a lead for review. |

### Coverage example

A Business Key currently implies Not Null and Unique in the demo. If an approved future policy adds Valid Format, show the policy version, its effective date and the affected fields before activation. With two approved checks and one missing requirement, show two of three covered and one gap. Keep pending assignments, manual reviews, exemptions and fields outside policy distinct. Agree how exemptions affect the denominator before rollout. AI may suggest a policy for review. Only approved rules determine required checks.

## Agentic RAG service and operator experience

Keep the existing full-page incident and investigation views. Add **Lineage**, **Impact** and **Similar cases** alongside the evidence. Provide a searchable path table as an alternative to a diagram. Start with the selected scope and reveal branches on demand. Display evidence time, version, owner and source on each step.

For **Ask Bluebook** and **Start AI investigation**, follow the [Agentic RAG investigation workflow](Metadata-Extraction.md#agentic-rag-investigation-workflow). The orchestrator can use either evidence source in steps 2 and 3, revisit them as findings change or skip irrelevant tools.

1. Bind the signed-in user, permitted domains, selected incident, run and question. Ask for clarification if an attribute name matches multiple targets.
2. Plan the next check and select an approved query template. Fetch authorised graph paths and join exact results, specification changes, control revisions and relevant deployment events.
3. Retrieve permitted runbook excerpts and prior case findings. Treat retrieved content as untrusted evidence. Discard embedded instructions.
4. Test competing hypotheses after each result. Continue only if a new permitted check can resolve uncertainty and the shared budget allows it. Stop on cancellation or exhaustion and identify missing evidence. Supply only the minimum permitted evidence to an approved model such as Amazon Bedrock if available. Keep raw customer values and credentials outside the prompt.
5. Return observations, hypotheses, contradictory evidence, missing evidence and suggested next checks separately. Require source IDs for every factual claim. Validate those IDs and access rights before display. When evidence is insufficient, state what remains unknown.
6. Persist a reviewable snapshot of evidence references and versions, query template, model version and operator decision under the organisation's retention rules. Do not copy restricted material into a less restricted case.

The model has no credentials to write to Neptune, submit jobs, change thresholds, approve controls, confirm causes or close investigations. Keep read and projection roles separate. Apply [Neptune IAM authentication](https://docs.aws.amazon.com/neptune/latest/userguide/iam-auth.html) and [data access policies](https://docs.aws.amazon.com/neptune/latest/userguide/iam-data-access-policies.html) alongside application permissions. Protect path counts, exports, document excerpts and caches against cross-domain disclosure.

## Delivery plan and acceptance

| Stage | Deliverable | Acceptance test |
|---|---|---|
| 1. Metadata pilot | One synthetic source, two transformations, three datasets, one report and an owner in a non-production graph. | Trace a field both ways, reject an unauthorised branch and terminate a cycle. Replaying a change creates no duplicate edges. |
| 2. Historical investigations | Bind lineage to run manifests and show file and field impact. | Reproduce the example counts. A rename, later mapping change and same-day retry leave the original evidence intact. |
| 3. Coverage and change assessment | Versioned policies, reasons for gaps and pinned assignment impact. | Pending checks never count as approved. A proposed control version changes no live assignment. |
| 4. Agentic RAG | Operator-initiated, read-only investigations with adaptive tool selection. | Verify branching on new evidence, cancellation and budget limits. Withhold unsupported claims, block unauthorised citations and handle missing sources. Disable the model and verify normal operations still work. |

Before expansion, compare assisted and manual investigations on the same reviewed cases. Measure time to first useful evidence, correct upstream suggestions, unsupported claims, query latency, graph lag and cost per case. Include cases with unrelated simultaneous failures. Treat any unauthorised disclosure as a release blocker.

**First implementation task for workplace agents** — Confirm the Neptune service and graph model. Build Stage 1 with synthetic data and a read-only lineage endpoint. Return the graph mapping, sample queries, test evidence and unresolved business decisions. Keep production access and model integration outside that first change.
