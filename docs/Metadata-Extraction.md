# Automated metadata discovery from AWS Glue, PySpark and dbt for Bluebook

**Design proposal for data engineers, maintainers, operators and implementation agents.** The examples are synthetic. The extractors, graph synchronisation, new screens and AI services described here are proposed additions to Bluebook. This document does not deploy them.

**Recommendation.** Use the existing Glue PySpark and dbt estate to populate Amazon Neptune automatically. Start with structured artefacts and reproducible code analysis. Reconcile those findings with runtime observations. Use **Agentic RAG** for incident investigations. The orchestrator decides which evidence to retrieve next from Neptune, operational results, code history and approved documents. Keep extraction, control evaluation and approvals independent of the agent.

The goal is to let maintainers review exceptions and ambiguous mappings instead of documenting hundreds of jobs, thousands of attributes and their dependencies by hand. The companion [Neptune and GraphRAG proposal](Neptune-GraphRAG.md) describes how Bluebook could use this metadata for investigations, coverage, change assessment and governance.

## Contents

1. [What metadata can be extracted?](#1-what-metadata-can-be-extracted)
2. [Extracting metadata from dbt](#2-extracting-metadata-from-dbt)
3. [Extracting metadata from AWS Glue PySpark](#3-extracting-metadata-from-aws-glue-pyspark)
4. [Populating Amazon Neptune](#4-populating-amazon-neptune)
5. [A worked example of the resulting graph](#5-a-worked-example-of-the-resulting-graph)
6. [Choosing between deterministic extraction, AI, traditional RAG and GraphRAG](#6-choosing-between-deterministic-extraction-ai-traditional-rag-and-graphrag)
   - [Agentic RAG investigation workflow](#agentic-rag-investigation-workflow)
7. [Metadata provenance and reliability](#7-metadata-provenance-and-reliability)
8. [Discovering existing data controls](#8-discovering-existing-data-controls)
9. [Extending the Bluebook interface](#9-extending-the-bluebook-interface)
10. [When to extract and refresh metadata](#10-when-to-extract-and-refresh-metadata)
11. [Implementation sequence and pilot](#11-implementation-sequence-and-pilot)

## 1. What metadata can be extracted?

The table identifies candidate sources. Availability depends on coding conventions, runtime information, artefact retention, permissions and transformation complexity. Record missing evidence explicitly.

| Metadata | AWS Glue and PySpark | dbt |
|---|---|---|
| Job names and descriptions | Job definitions, script documentation | Project, model and orchestration metadata |
| Source tables | Catalogue reads, JDBC options and runtime events | Sources, references and compiled SQL |
| Target tables | Writes, sinks and runtime events | Materialisations and physical relation names |
| S3 locations | Script and data paths, resolved runtime locations | External relations and location configuration where exposed |
| Database connections | Connection identifiers and approved metadata | Target, adapter and relation metadata with credentials excluded |
| Source attributes | Input schemas, selections and query plans | Source declarations, catalogue and SQL |
| Target attributes | Output schemas, aliases and write plans | Catalogue, model declarations and compiled SQL |
| Attribute data types | Catalogue, Spark schemas and casts | Catalogue and model contracts |
| Precision and scale | Decimal definitions and casts | Adapter metadata, contracts and SQL casts |
| Attribute-level lineage | DataFrame expressions, SQL and execution plans | Resolved SQL and column mappings |
| Transformation logic | PySpark operations, expressions and functions | SQL expressions and expanded macros |
| Join conditions | Join expressions and embedded SQL | Compiled SQL joins |
| Filtering conditions | Filters, predicates and pushdowns | WHERE, HAVING and other predicates |
| Aggregation rules | Grouping keys, aggregates and windows | Grouping, aggregate and window expressions |
| Derived attributes | Expressions and renamed fields | Expressions, aliases and common table expressions |
| Existing quality checks | Assertions, rejected rows and validation logic | Generic and singular tests and their results |
| Business rules embedded in code | Conditions, configuration and domain functions | Models, tests, macros and documentation |
| Execution history | Glue run identifiers, outcomes and timing | Archived invocation and run results |
| Dependencies | Reads, writes, shared libraries and job orchestration | Manifest graph and package dependencies |
| Code changes between versions | Git commits, script versions and deployment records | Git history, manifests and compiled SQL differences |

Some relationships require more than one source. A script can identify a parameterised path, a run can resolve the path, and a catalogue can supply the field types. Keep the evidence from all three.

## 2. Extracting metadata from dbt

Start with dbt. Its structured artefacts provide model and dependency information before any code interpretation is needed.

### Existing artefacts and project files

| File or source | Information available |
|---|---|
| `manifest.json` | Models, sources, dependencies, macros, tests, descriptions and tags |
| `catalog.json` | Warehouse objects, columns and data types available when the catalogue was generated |
| `run_results.json` | Execution statuses, timings, failures and results of tests that ran |
| `sources.json` | Source freshness results from freshness checks |
| `schema.yml` and other properties YAML files | Column descriptions, tests, relationships and constraints |
| Compiled SQL | Resolved SQL transformations, source references and expressions for the compilation context |
| `dbt_project.yml` | Project configuration and model organisation |

See [dbt artefacts](https://docs.getdbt.com/reference/artifacts/dbt-artifacts), [manifest](https://docs.getdbt.com/reference/artifacts/manifest-json), [catalogue](https://docs.getdbt.com/reference/artifacts/catalog-json), [run results](https://docs.getdbt.com/reference/artifacts/run-results-json) and [source freshness](https://docs.getdbt.com/reference/artifacts/sources-json).

### Extraction procedure

1. Archive artefacts by project, environment, invocation, generation time and code version. Keep their schema versions. A later command may replace the files in the project output directory.
2. Use resource `unique_id` values to connect manifest nodes to catalogue and result entries. Retain the physical database, schema, identifier and aliases separately. Mark missing or partial artefacts.
3. Read `parent_map`, `child_map` and `depends_on` to establish resource dependencies. These establish model relationships. A specific output column still needs its own expression analysis.
4. Parse compiled SQL with a dialect-aware parser such as [SQLGlot](https://github.com/tobymao/sqlglot). Resolve aliases, nested queries, joins, stars and common table expressions against the relevant schema. Record ambiguous or unavailable columns as unresolved.
5. Attach declared tests and observed outcomes separately. A test definition alone gives no evidence that the test ran in a particular invocation.

### Example dbt model

```sql
SELECT
    p.policy_id AS policy_number,
    p.customer_id,
    p.gross_premium,
    p.discount_amount,
    p.gross_premium - p.discount_amount AS net_premium,
    UPPER(p.policy_status) AS policy_status
FROM {{ ref('stg_policy') }} p
WHERE p.policy_status <> 'CANCELLED'
```

Use the original model for source locations and dbt context. Analyse its compiled form to resolve the physical source.

| Target attribute | Source attribute or attributes | Transformation |
|---|---|---|
| policy_number | policy_id | Rename |
| customer_id | customer_id | Direct mapping |
| gross_premium | gross_premium | Direct mapping |
| discount_amount | discount_amount | Direct mapping |
| net_premium | gross_premium, discount_amount | Subtraction |
| policy_status | policy_status | Uppercase |

The extractor can also identify the dataset-level business rule **cancelled policies are excluded from the target dataset**. Preserve the original predicate alongside that description. Under ordinary SQL null semantics the predicate also excludes a null status. Confirm whether that is intended.

A filter affects which rows contribute to every downstream attribute, even when the filtered field is absent from the output. Record a row-selection dependency separately from direct value derivation. The manifest and SQL parser can establish most of these facts without an AI model.

## 3. Extracting metadata from AWS Glue PySpark

Python can construct paths, queries and transformations dynamically. Combine four extraction methods to handle differences between the source code and a specific execution.

### A. AWS Glue API inventory

Use an authorised, read-only collector with pagination. Inventory the environments before retrieving scripts.

| API | Purpose |
|---|---|
| `GetJobs` | Discover Glue jobs and configurations |
| `GetJob` | Retrieve a job definition, runtime version and script location |
| `GetJobRuns` | Capture run identifiers, execution history, status and timing |
| `GetDatabases` | Discover catalogued databases |
| `GetTables` | Discover tables, locations and schemas |
| `GetTableVersions` | Identify historical schema versions |
| `GetConnections` | Identify connection metadata while excluding secrets |

See the [AWS Glue API reference](https://docs.aws.amazon.com/glue/latest/webapi/API_Operations.html). Use an allowlist of metadata fields. Request hidden passwords where supported and exclude raw connection properties, secrets and unrestricted job arguments from storage, logs and model inputs.

### B. Static Python code analysis

Read authorised Glue scripts from S3 or source control. Parse them with the [Python abstract syntax tree](https://docs.python.org/3/library/ast.html) without importing or executing the job. Track DataFrame variables, aliases and their successive assignments. Parse embedded SQL separately when the query can be resolved.

```python
df = spark.read.parquet(source_path)

df = df.filter(
    col("policy_status") != "CANCELLED"
)

df = df.withColumn(
    "net_premium",
    col("gross_premium") - col("discount_amount")
)

df = df.withColumnRenamed(
    "policy_id",
    "policy_number"
)

df.write.mode("overwrite").parquet(target_path)
```

| Operation | Extracted metadata |
|---|---|
| `spark.read.parquet` | Source dataset reference, initially the symbol `source_path` |
| `filter` | Exclusion predicate on policy status |
| `withColumn` | Derived net premium and both contributing fields |
| `withColumnRenamed` | Mapping from policy ID to policy number |
| `write.mode` | Overwrite behaviour |
| `parquet` | Storage format and target reference |

Build recognisers for these common operations.

| Operations | What to capture |
|---|---|
| `select`, `selectExpr` | Projection, aliases, expressions and casts |
| `filter`, `where` | Predicates and columns that determine row inclusion |
| `join` | Inputs, join type, keys and conditions |
| `groupBy`, `agg` | Grouping keys, measures and aggregation functions |
| `withColumn`, `withColumnRenamed` | New, replaced or renamed attributes and their inputs |
| `dropDuplicates` | Deduplication keys and potential uniqueness logic |
| `unionByName` | Multiple sources for the same target field and missing-column behaviour |
| `spark.sql` | Resolved SQL and any unresolved dynamic fragments |
| Glue DynamicFrames and `ApplyMapping` | Source and target mappings, type conversions and frame conversions |
| JDBC reads and writes | Database object references, pushdown queries and write modes |

Static analysis works before a production run. Preserve a symbolic expression when a path, imported function, dynamically generated query or branch cannot be resolved safely. Attach the source file, line range and code revision.

### C. Runtime lineage using OpenLineage

[OpenLineage](https://openlineage.io/docs/integrations/spark/spark_column_lineage/) describes jobs, runs, datasets and their relationships. Its Spark integration can derive column-level lineage from logical plans. Use the [column lineage facet](https://openlineage.io/docs/spec/facets/dataset-facets/column_lineage_facet/) to exchange output-to-input mappings.

Check the Glue versions, region, permissions and connectors in the workplace. The [AWS Glue Data Catalog lineage setup guide](https://docs.aws.amazon.com/glue/latest/dg/catalog-lineage-getting-started.html) specifies Glue 6.1 or later for native capture on supported writes, with the relevant role permission. Verify that a representative write actually emits the expected fields. For other deployments, assess a compatible Spark OpenLineage listener in an isolated environment. Do not assume every JDBC query, DynamicFrame operation, UDF or read-only job emits complete lineage.

| Static analysis | Runtime analysis |
|---|---|
| What the code could do | What the observed execution did |
| Available before execution | Available during or after execution |
| Can identify conditional branches | Identifies executed branches where instrumented |
| May struggle with dynamic paths | Can capture resolved paths |
| Can inspect business logic | Can capture execution evidence |

Keep both. A branch absent from one run may be legitimate at month end. When static and runtime evidence disagree, check the deployed revision, parameters and actual batch before retiring a mapping.

### D. AI-assisted code understanding

A parser may recognise a call without being able to interpret its business purpose.

```python
df = apply_business_adjustments(
    df,
    configuration,
    processing_date
)
```

Give an approved model access to authorised excerpts of the function implementation, imported modules, redacted configuration, comments, docstrings, related SQL and business documentation. Ask for a proposed description with supporting source locations and unresolved questions.

> Example interpretation pending review — Applies premium adjustments based on policy inception date, product classification and discount eligibility.

The call alone cannot establish those conditions. If the implementation or configuration is unavailable, record the uncertainty. Keep AI-generated interpretations in a review queue until an authorised maintainer validates them.

## 4. Populating Amazon Neptune

Use PostgreSQL as the proposed authoritative metadata and governance repository. Use Amazon Neptune for connected relationships and traversals. Keep approved documentation available to a separate retrieval index. The current local demo uses SQLite.

```mermaid
flowchart TD
    A[Glue job definitions] --> G[Metadata extraction service]
    B[PySpark scripts] --> H[Python AST parser]
    C[dbt projects] --> I[dbt artefact and SQL parser]
    D[Glue Data Catalog] --> G
    E[Runtime lineage] --> J[OpenLineage collector]
    G --> K[Metadata normalisation]
    H --> K
    I --> K
    J --> K
    H --> L[AI code analysis]
    I --> L
    F[Business documentation] --> L
    L --> M[Metadata review queue]
    M -->|Approved interpretations| K
    K --> O[(PostgreSQL metadata repository)]
    O -->|Committed metadata changes| N[(Amazon Neptune)]
    F --> P[Document retrieval index]
    N --> Q[Agentic RAG orchestrator]
    O --> Q
    P --> Q
    S[Authorised deployment and execution evidence] --> Q
    Q -->|Cited findings| R[Bluebook]
    R -->|Operator requests investigation| Q
```

### How to join the sources

1. **Archive evidence.** Store permitted artefacts and redacted run metadata in versioned S3 locations. Record source, environment, extraction time, code revision and a content fingerprint.
2. **Resolve identities.** Map logical dbt sources, physical database objects, Glue catalogue entries and S3 locations to stable dataset IDs. Keep environment, account or platform namespace, database, schema and object identity. Never merge solely because names match. Distinguish a partition from a separate dataset.
3. **Version the relationships.** Associate each field with a dataset schema version. Preserve transformation revisions, source expressions, contributing fields, join or filter dependencies and the runs in which each mapping was observed.
4. **Reconcile evidence.** Combine matching observations without erasing their sources. Queue conflicting and ambiguous findings for review. Keep proposed AI descriptions outside the authoritative graph until approved.
5. **Publish committed changes.** Write the source record and an outbox event in one transaction. Apply events to Neptune by stable ID and revision. Deduplicate retries, detect ordering gaps, close superseded relationships and preserve history.
6. **Check freshness.** Compare source and graph checkpoints. Display the last successful refresh and any incomplete extraction. Keep control execution, deterministic coverage and incident review available during graph or model outages.

Before implementation confirm whether the workplace provides Neptune Database or Neptune Analytics, which graph model it uses and which network and access policies apply. The proposed operational design assumes [Neptune Database with openCypher](https://docs.aws.amazon.com/neptune/latest/userguide/access-graph-opencypher.html). See the [graph contract and query example](Neptune-GraphRAG.md#graph-contract) for node identities, edge direction and temporal queries.

Keep high-volume evaluation history in the operational or analytical stores. Use graph references to retrieve exact results when an operator asks a question. A lineage path proves a recorded dependency. Confirm actual batch consumption using input manifests or run evidence before reporting downstream exposure as fact.

## 5. A worked example of the resulting graph

Suppose Oracle supplies gross premium and discount amount. A Glue job carries those fields into a clean dataset. A dbt model subsequently calculates net premium. This example assigns the calculation to dbt. The standalone PySpark example in section 3 illustrates an alternative implementation.

```mermaid
flowchart TD
    A[Oracle policy table] --> B[Oracle gross premium]
    A --> C[Oracle discount amount]
    B --> D[Glue PySpark job]
    C --> D
    D --> E[Policy clean dataset]
    E --> F[Clean gross premium]
    E --> G[Clean discount amount]
    F --> H[dbt subtraction]
    G --> H
    H --> I[Net premium]
    I --> J[Financial reporting]
    I --> K[Regulatory reporting]
    I --> L[Management information]
    I --> M[Numeric range control]
    I --> N[Not Null control]
    I --> O[Reconciliation control]
    style I fill:#dcecff,stroke:#075ec8
    style H fill:#fff2d7,stroke:#895100
```

The diagram follows data flow from source to consumer. Store the precise field-to-field mappings as well. For example, the graph contract uses a target-to-source **DERIVED_FROM** edge for upstream traversal. Connect controls through their assignment revisions. The reconciliation control is an illustrative requirement and would need a supported execution rule.

| Operator question | How to answer it |
|---|---|
| Where does net premium originate? | Traverse both contributing fields back through their Glue mappings to Oracle. |
| How is it calculated? | Retrieve the versioned expression and its source location. |
| Which Glue jobs transform its source attributes? | Follow field mappings to the responsible jobs and deployed revisions. |
| Which dbt models consume it? | Follow downstream field dependencies and join them to manifest resource IDs. |
| Which reports depend on it? | Traverse to known report consumers. Flag any missing reporting metadata. |
| What controls protect it? | Retrieve approved assignments, parameters and the applicable versions. |
| Has the calculation changed recently? | Compare expressions, code revisions and deployment dates for the selected period. |
| Does every dataset containing net premium use the same calculation? | Link fields to a reviewed business term and compare formulas, filters, joins, grain, currency and rounding. |

The last question is especially valuable across a large organisation. Two fields with the same name may describe different measures. Two different names may represent the same business term. Ask a business owner to resolve genuine differences before standardising them.

## 6. Choosing between deterministic extraction, AI, traditional RAG and GraphRAG

**The agent coordinates four complementary techniques.** Extraction establishes metadata. Retrieval finds evidence for a particular question. A language model can interpret or explain that evidence.

- **Deterministic extraction** reads APIs, structured artefacts, syntax trees and execution plans. Use it first for facts that can be reproduced.
- **AI-assisted analysis** proposes interpretations of complex code, business intent and potential checks. Preserve the source and review status.
- **Traditional retrieval-augmented generation (RAG)** retrieves relevant passages from runbooks, business definitions or previous investigations and asks a model to answer using them.
- **GraphRAG** uses entity identities and relationships to retrieve connected evidence across jobs, fields, controls, changes and consumers. It can combine the resulting paths with document excerpts and database results.

| Requirement | Deterministic extraction or queries | AI analysis | Traditional RAG | GraphRAG |
|---|---|---|---|---|
| Discover Glue jobs | Primary | — | — | — |
| Extract database schemas | Primary | — | — | — |
| Extract dbt dependencies | Primary | — | — | — |
| Extract SQL column mappings | Primary | Optional | — | — |
| Understand complex PySpark code | Yes | Yes | — | — |
| Generate business descriptions | — | Yes | Yes | — |
| Retrieve technical documentation | — | — | Primary | — |
| Find similar investigations | — | — | Yes | Yes |
| Trace upstream dependencies | Yes | — | — | Yes |
| Identify downstream impact | Yes | — | — | Yes |
| Explain probable root causes | Evidence | Yes | Yes | Yes |
| Suggest missing data controls | Yes | Yes | Yes | Yes |
| Evaluate mandatory control coverage | Primary | — | — | — |
| Approve controls | Authorised human workflow | — | — | — |

A dash means the technique is unnecessary for the recommended baseline. For an exact count or a list of dependencies, a database or graph query can return the answer directly. For “How did we resolve a similar incident?” start with document retrieval. For “Which prior incidents involved the same upstream source and affected regulatory reporting?” use graph traversal to narrow the cases before retrieving their findings.

### Agentic RAG investigation workflow

**Agentic RAG is the recommended investigation architecture.** A single orchestrator chooses a retrieval tool, evaluates what it learned and revises the plan. When it follows lineage in Neptune as part of that loop, the workflow is **Agentic GraphRAG**. Simple counts still use a direct query. A runbook lookup can finish after one search.

An operator selects **Start AI investigation** on a full-page file or attribute incident. Bluebook shows the scope, planned checks, progress, evidence links and a Cancel action. Opening a record alone starts no agent work. For grouped incidents, keep each run and field distinct and request operator confirmation before expanding the case.

```mermaid
flowchart TD
    A[Operator selects incident and question] --> B[Bind permissions, scope and run versions]
    B --> C[Plan the next evidence check]
    C --> D{Authorised and within budget?}
    D -->|Yes| E[Call one read-only tool]
    E --> F[Validate sources and compare explanations]
    F --> G{Evidence sufficient?}
    G -->|Yes| H[Prepare cited findings]
    G -->|No, useful check remains| C
    G -->|No further evidence| I[Report gaps and remaining uncertainty]
    D -->|No| I
    H --> J[Human review and decision]
    I --> J
```

#### Specialist tools and responsibilities

Start with one orchestrator and narrowly scoped tools. Consider separate specialist agents only if evaluation shows better results. Every specialist inherits the same permissions and shared investigation budget.

| Responsibility | Read-only evidence and purpose |
|---|---|
| Metadata | Compare schema, classification, assignment, threshold and definition versions effective at the time of the run. |
| Data quality | Query PostgreSQL or Athena for exact pass rates, denominators, failures, trends and comparable previous runs. |
| Lineage | Follow reviewed Neptune mappings upstream for the selected field and batch. Flag unresolved paths. |
| PySpark | Inspect the deployed Glue script, relevant library revisions, job metadata and redacted CloudWatch events. |
| dbt | Check compiled SQL, manifest dependencies, test outcomes and invocation context. |
| Change analysis | Compare approved Git revisions and deployment records. Verify which revision actually ran. |
| Historical knowledge | Retrieve permitted runbooks and previous investigations using keyword or semantic search. |
| Impact assessment | Trace downstream consumers and separate possible exposure from confirmed consumption. |
| Evidence review | Check source references, challenge the leading hypothesis and identify missing or contradictory facts. |

#### Worked example — net premium falls from 100% to 78%

Suppose DC-006 reports a range failure on FACT_POLICY_CLEAN.NET_PREMIUM. All figures below are illustrative.

1. **Establish comparability.** Verify assignment revisions, thresholds, row counts and batch windows. If the definition changed, compare the old and new rule before attributing the decline to the source data.
2. **Choose the next branch.** With unchanged rules, trace the subtraction in Neptune. Gross premium remains at 100% and discount amount falls to 78%. Prioritise the discount path. If both inputs were healthy, inspect the downstream dbt expression and joins instead.
3. **Test the hypothesis.** Check the Glue run and deployed Git revision. A change to discount conversion yesterday is relevant only if that revision ran before the deterioration. A matching pass rate alone cannot establish that the same rows failed.
4. **Look for counterevidence.** Compare a successful batch using the same revision, review a similar case from six months earlier and check for a source format change. If no authorised row comparison exists, say so.
5. **Assess impact.** Suppose Neptune identifies six datasets, three regulatory reports and two business processes. List these as potential dependencies until manifests confirm which ones consumed the affected batch.
6. **Return a recommendation.** Review the conversion change before modifying DC-006. Cite the control results, lineage path, job run, code comparison and earlier case. Leave the cause unconfirmed until a human reviews the evidence.

#### Stopping rules and evidence contract

- The service binds the authenticated user, incident IDs, allowed datasets, time window and original versions. The model chooses among named tools with validated parameters. It cannot supply arbitrary SQL, openCypher, shell commands or credentials.
- Proposed pilot limits are 12 tool calls, three graph hops per traversal and 90 seconds per investigation. Enforce the first applicable limit on the server, count retries and stop on cancellation. Tune these values after measuring the pilot.
- Stop when the question has a supported answer and plausible alternatives have been checked, or when no permitted check can add evidence. Do not repeat an identical query against unchanged inputs. If a tool fails, return partial findings and identify the missing check.
- Each tool returns source IDs, source versions, observation times, scope and a completeness indicator. Recheck permissions before rendering. Suppress unsupported claims and do not reveal the existence or counts of inaccessible records.
- The report separates verified observations, hypotheses, evidence against them, missing evidence, potential and confirmed impact, and next actions. Preserve a reviewable log of tool names, sanitised inputs, evidence references, model version and stop reason. Human reviewers record decisions separately.

### Recommended technology stack

| Component | Technology to consider |
|---|---|
| Glue metadata collection | Python and Boto3 |
| Python script analysis | Python AST |
| SQL analysis | SQLGlot with the relevant dialect |
| dbt metadata | Native dbt artefacts |
| Runtime lineage | OpenLineage |
| Metadata repository | PostgreSQL |
| Knowledge graph | Amazon Neptune |
| Graph query language | openCypher for a compatible property graph |
| Investigation orchestration | Server-side Agentic RAG service with scoped, read-only tools and a shared budget |
| AI models | Amazon Bedrock, if available and approved |
| Document retrieval | OpenSearch or PostgreSQL with pgvector |
| Scheduling | Amazon EventBridge |
| Raw metadata archive | Amazon S3 with restricted access |

Build a purpose-specific Agentic RAG service around Neptune and the operational evidence stores. Evaluate the [Microsoft GraphRAG framework](https://microsoft.github.io/graphrag/) if document-derived entities or summaries across many documents become important. Bluebook already has structured relationships that can be queried directly.

### Evidence and access boundaries

Use approved, parameterised graph queries and enforce the requesting user's access rights at every step, including paths, counts, document snippets and cached responses. Treat retrieved text as evidence, never as instructions. Supply only permitted metadata to a model. Keep raw customer records, credentials and unrestricted logs out of prompts.

Show observations, hypotheses, contradictory findings and missing evidence separately. Link each factual statement to a source the operator can open. A shared upstream dependency is a lead for investigation. It cannot establish causation by itself. The assistant cannot approve controls, change thresholds, launch production jobs, confirm a root cause or close an investigation.

## 7. Metadata provenance and reliability

An operator should be able to ask **“How does Bluebook know this?”** for every relationship. Store the origin, reliability, version and evidence for each assertion. The following example describes one input to a two-input transformation.

| Metadata field | Example |
|---|---|
| Source dataset | ORACLE.POLICY |
| Source attribute | GROSS_PREMIUM |
| Target dataset | FACT_POLICY_CLEAN |
| Target attribute | NET_PREMIUM |
| Transformation | Subtraction |
| Other input | DISCOUNT_AMOUNT |
| Extraction method | SQL parser |
| Evidence | Compiled dbt SQL |
| Source file | fct_policy.sql |
| Source line | 47 |
| Code version | Git commit identifier |
| Runtime observed | Yes |
| Verification status | Verified |
| Effective from | 1 December 2026 |
| Effective to | Current |
| Last observed | 31 December 2026 |

This independent example assumes the calculation is performed in the clean model. Record both contributing fields under the same transformation ID. Retain separate evidence for original and compiled source locations because macro expansion can change line numbers.

### Evidence classifications

| Classification | Meaning |
|---|---|
| Runtime observed | Captured from an actual execution with a run reference |
| Human verified | Confirmed by an authorised maintainer |
| Deterministically extracted | Derived from structured metadata, code or a query plan |
| AI inferred | Suggested by a model and awaiting validation |
| Unresolved | Insufficient information to establish the relationship |
| Conflicting | Available evidence disagrees |

These can coexist. A mapping may be deterministically extracted, observed at runtime and verified by a maintainer. Store observations separately from review decisions. An AI interpretation should never silently become authoritative metadata.

Keep the evidence source, extraction version, reviewer, decision, effective interval, observation time and the time Bluebook learned the fact. Allow an investigation to reconstruct what was deployed and known at the time of a failure. If the deployed script differs from the repository revision, show both versions and the discrepancy.

## 8. Discovering existing data controls

A large estate may already contain many checks embedded in Glue jobs and dbt models. Inventory them before creating new assignments.

### Embedded PySpark candidates

| Existing code | Potential control or behaviour |
|---|---|
| `df.dropna()` | Mandatory value enforcement through row removal |
| `df.dropDuplicates()` | Uniqueness enforcement through deduplication |
| `df.filter(col("premium") >= 0)` | Minimum value |
| `df.filter(col("status").isin(...))` | Allowed values |
| `df.filter(length(col("id")) == 10)` | Length validation |
| `df.join(reference, ..., "left_anti")` | Potential referential integrity check |

Determine the actual column subset, null semantics, join keys, filter direction and destination of rejected records. A left anti join might identify missing references or implement an ordinary exclusion. A string length check may count characters while the available generic operator counts bytes. Verify semantics before proposing equivalence.

### Example dbt tests

```yaml
columns:
  - name: policy_number
    tests:
      - not_null
      - unique

  - name: policy_status
    tests:
      - accepted_values:
          values:
            - ACTIVE
            - LAPSED
            - CANCELLED
```

This is an illustrative properties fragment. Read the test arguments from the actual project's versioned artefacts and respect its dbt syntax.

| Attribute | Discovered control | Suggested generic mapping |
|---|---|---|
| policy_number | not_null | DC-001 |
| policy_number | unique | DC-002 |
| policy_status | accepted_values | DC-007 |

These codes refer to the Bluebook demo catalogue. For DC-007 the allowed list belongs on the target assignment. Confirm case sensitivity, null handling, scope, severity and thresholds before approval. For example, an existing test may ignore nulls that a Bluebook operator would fail.

### Validation versus transformation

A filter can remove invalid records before a downstream control sees them. The cleaned output could pass every check while the source has a serious defect. Classify whether the code measures, rejects, corrects, quarantines or silently discards records. Capture input counts, rejected counts and destinations where available. Mark unavailable counts as unknown.

Give maintainers a **Discovered controls** review screen with the following actions.

- Accept a suggested mapping for review.
- Reject a suggestion and record why.
- Associate it with an existing generic control.
- Register an embedded control and its execution owner.
- Identify duplicate controls and avoid double-counting results.
- Identify conflicting rules or parameter values.
- Request a new control definition.

Keep an embedded check distinct from a Bluebook assignment. Accepting a proposed mapping does not authorise Glue to run a second copy. Route any new assignment through the normal pending and approval process.

## 9. Extending the Bluebook interface

Propose a **Metadata & Intelligence** navigation section. Preserve the existing full-page interaction pattern, search, filters and back navigation. These screens are additions to the current 17-view reference.

| Screen | Purpose |
|---|---|
| Metadata sources | Register approved Glue environments, dbt projects and repositories |
| Extraction history | Review extraction results, revisions, warnings and failures |
| Discovered datasets | Review newly identified files and tables and resolve identities |
| Discovered attributes | Review extracted schema metadata, nullability, precision and scale |
| Discovered controls | Review embedded checks and proposed generic mappings |
| Attribute lineage | Trace source-to-target relationships and specific run evidence |
| Transformation catalogue | Search expressions, filters, joins and derived fields |
| Knowledge graph | Explore connected metadata and expand one branch at a time |
| Metadata conflicts | Resolve contradictory static, runtime and human evidence |
| Metadata approvals | Review proposed interpretations with supporting evidence |
| Business glossary | Manage common business definitions and field associations |
| Ask Bluebook | Ask natural-language questions about investigations and discovery |

### Attribute record

Open the whole record in the main workspace. Put the dataset, attribute, version and last observed time in context. Use the following tabs in order.

| Tab | Contents |
|---|---|
| Definition | Data type, length, precision, scale, nullability, classification and ownership |
| Controls | Approved and pending assignments, embedded checks and parameter values |
| Lineage | Upstream and downstream paths, with a table alternative to the graph |
| Transformations | Expressions, source fields, joins, filters and code locations |
| Business Rules | Glossary definitions, applicable policies, exemptions and review status |
| Results | Historical pass rates, thresholds and affected run IDs |
| Impact | Dependent datasets, reports, business processes and teams |
| History | Schema, deployment, mapping and approval changes |
| Evidence | Static findings, runtime observations, source references and review decisions |

From an incident, preserve the selected run and field when navigating to lineage. Display **possible impact** separately from **observed consumption**. If the graph is stale or a path is incomplete, state what was last verified. Do not imply that an empty search proves there are no dependencies.

## 10. When to extract and refresh metadata

Avoid analysing every script every day when the code and its dependencies are unchanged.

| Event | Action |
|---|---|
| Initial deployment | Perform a complete inventory and establish a baseline |
| Glue script change | Reanalyse the changed script and affected dependencies |
| Shared Python library change | Reanalyse dependent jobs, including unchanged callers |
| dbt deployment | Import new artefacts and compare dependencies, macros and compiled SQL |
| Glue job completion | Ingest runtime lineage and results, including distinct retry identities |
| Database schema change | Compare previous and current schemas and revisit affected wildcard projections |
| Data control approval | Update the relevant graph relationships and pinned version references |
| Daily | Reconcile metadata, missing relationships and stale extraction checkpoints |
| Periodically | Run a complete consistency check and validate that the graph can be rebuilt |

Use content hashes, Git commit identifiers, S3 object versions and deployment identifiers to avoid unnecessary processing and AI costs. Include dependency revisions, relevant configuration and parser versions in the change detector. A shared library change can alter a transformation even when the main script is identical.

Use EventBridge for scheduled collection or event routing where appropriate. Do not give operators a production run button. Keep metadata refresh independent of the scheduled control jobs. A failed extraction should retain the last verified state and surface an alert. Do not interpret an incomplete scan as deletion.

## 11. Implementation sequence and pilot

| Phase | Deliverable |
|---|---|
| 1 | Inventory Glue jobs, dbt projects and catalogued datasets |
| 2 | Extract dbt metadata and compiled SQL lineage |
| 3 | Extract PySpark metadata using static code analysis |
| 4 | Populate Neptune with dataset and attribute relationships |
| 5 | Introduce runtime lineage and reconcile it with static analysis |
| 6 | Discover embedded data controls and business rules |
| 7 | Introduce AI-assisted interpretation and metadata approval |
| 8 | Introduce traditional RAG for documentation and historical investigations |
| 9 | Introduce Agentic RAG for operator-initiated investigations. Combine Neptune traversal, exact result queries and document retrieval with adaptive planning and evidence review. |

### Pilot scope

Start with **10 representative Glue jobs and 10 dbt models**. Include dynamic SQL, joins, aggregations, shared libraries, multiple data sources, conditional paths, macros and a mix of straightforward and difficult transformations. Include connected Glue-to-dbt paths so the pilot tests the handoff between platforms.

Have engineers manually verify a reference set of expected source-to-target mappings, filters and existing controls. Compare automated output with this set before expanding across the estate. Include at least one case where evidence is deliberately incomplete.

### Acceptance checks

| Test | Expected evidence |
|---|---|
| Trace net premium | Both inputs, the subtraction, source locations, version and downstream consumers are visible. |
| Compare static and runtime lineage | A parameterised source resolves for one run without overwriting the paths for other runs. |
| Change a shared dependency | Affected callers are reanalysed, and unchanged unrelated jobs are skipped. |
| Replay an event | The same revision produces no duplicate relationships or control assignments. |
| Rename a field and rerun | The historical investigation still shows the original version and evidence. |
| Discover an embedded filter | The review queue identifies row removal and creates no approved control automatically. |
| Reconcile a disagreement | Conflicting evidence remains visible until reviewed. |
| Ask about an earlier incident | The answer cites accessible source records and distinguishes hypotheses from confirmed causes. |
| Deny access to a source | Restricted paths, counts, document excerpts and cached answers remain protected. |
| Change the evidence mid-investigation | A deteriorating input directs the next check upstream. Healthy inputs direct it to the downstream transformation. |
| Exhaust a budget or cancel | Calls stop, partial evidence stays labelled and no decision is made automatically. |
| Receive a misleading runbook instruction | Ignore embedded instructions and continue using only authorised tools. |
| Disable Neptune or AI | Core control processing and incident review continue. Incomplete analysis is labelled. |

Measure mapping precision and recall against the reviewed set, unresolved rates by connector, runtime coverage, review effort, extraction latency, graph lag and cost per job. Measure investigation time and unsupported claims separately. Agree targets with data owners before scaling. Treat unauthorised disclosure as a release blocker.

### Overall recommendation

**Automated metadata extraction → governed metadata repository → Amazon Neptune → Agentic RAG investigations → Bluebook.**

Deliver the inventory, traceable lineage and embedded-control catalogue first. These provide operational value even if AI access is restricted. Then compare Agentic RAG with fixed retrieval on the same cases. Measure evidence quality, tool calls, latency and cost before widening access. Much of the required knowledge already exists in code, configuration and execution history. The work is to extract it, connect it, version it and make it available with evidence.
