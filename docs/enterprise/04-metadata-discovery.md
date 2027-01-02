# 04 · Metadata discovery and extraction

**Proposed enterprise design.** Discovery establishes candidate assets, dependencies, schemas and embedded controls. The demo uses fixtures and manually maintained file specifications. The reference Glue job evaluates a released plan and publishes results, while automated extraction and governance promotion remain future work. See the [extraction guide](../Metadata-Extraction.md), [Glue reference](../../bluebook-v2/GLUE.md) and [03 · Data model](03-data-model.md).

## Connectors and cadence

| Source | Extract and pin | Observe |
|---|---|---|
| dbt project | In CI, archive the manifest, catalogue, compiled model SQL, run results and freshness files when available. Bind them to project, target, adapter, commit and invocation ID. Resolve SQL against the catalogue for that target and honour quoting rules. | Use the specific invocation's execution results. Missing catalogue or dynamic macro expansion lowers mapping completeness. |
| Glue and Spark | Inventory job definitions and Glue Data Catalog, pin script object version, Git revision and sanitised arguments. Parse Python AST without executing the script. Resolve dataset references and known projections, casts, joins, filters and aggregations. | Accept OpenLineage run and facet events to resolve dynamic inputs, schema differences, column mappings and outputs. Retain event IDs and provider attempt binding. |
| Oracle, PostgreSQL and S3 | Read approved metadata APIs and information schemas, Glue catalog bindings and S3 inventory with version/snapshot metadata. Capture types, cardinal constraints and approved external names. | Where permitted, retain exact table snapshot, SCN, object version or Iceberg snapshot references in run manifests. Unversioned mutable locations are weak evidence. |
| Reporting tools | Use permitted inventory APIs or reviewed exports for semantic models, reports, measures, owners, sources and refresh history. | A static report dependency indicates potential impact. A refresh event with a trustworthy input snapshot can support observed consumption. |

Run checks at deployment and on a reconciled inventory cadence. Ingest runtime events continuously with bounded retries. Keep per-source cursors, event-time lag, last full-successful inventory and candidate backlog. Degraded credentials or partial inventory must never retire missing assets. Record explicit source tombstones and require a completed refresh plus steward review for ambiguous removals. The [extraction guide](../Metadata-Extraction.md#10-when-to-extract-and-refresh-metadata) provides discovery triggers.

## Ingestion contract and promotion

1. Receive an envelope containing `scope_id`, `source_id`, producer event or snapshot key, occurrence time, artifact references and parser version. Stage immutable raw bytes with an object version and content hash. Route secret-bearing connection fields and source values through redaction before persisting searchable metadata. Store a protected locator for approved source artefacts. Duplicate keys with identical content return the same ingestion receipt. Different content under a stable key raises a conflict.
2. Resolve stable identities using source-native object IDs first. Qualify aliases by account or instance, region, environment, database/schema/catalogue, source type and native case semantics. Prefer an explicit rename event or reviewed equivalence mapping over fuzzy matching. Treat same-name recreation as a new identity. Never match dbt logical IDs against physical names globally without target binding.
3. Normalise schemas and typed transformation mappings. Preserve each source claim, the time observed, inferred valid interval, artefact location, parser version and evidence class. Label deterministic parser output, runtime observation, human mapping and AI suggestion separately. An explicit runtime identity proves which input was observed on that run. It does not supersede an approved contract or establish that an unobserved branch never executed.
4. Reconcile assertions by field and evidence type. Contract and steward decisions govern published expectations. Runtime evidence governs observed manifests. Declared and observed schemas can disagree without either being discarded. Repository and compiled SQL substantiate design lineage. Unresolved expressions, conflicting identifiers, and unsupported UDFs appear in an exception queue. AI may suggest interpretation with citations, subject to review.
5. Produce an idempotent candidate to stable entity reconciliation. Show prior result, proposed difference, exact evidence and affected assets. Steward accepts, rejects, defers, or records an alternative mapping. Approval publishes records and outbox in one transaction. Automated inventory admission, if authorised, is limited to a reviewed allowlist of unambiguous source facts. Discovery cannot approve executable code or schedule a control.
6. Reconcile checkpoints against source event totals and inventory counts. Watermark by ingestion progress with a trailing reconciliation window, rather than dropping out-of-order events by event time. A parser upgrade imports new assertions under a new parser version without rewriting the original evidence.

The proposed physical tables extend the core migration. A connector configuration references an approved workload identity binding stored separately. Database rows and event payloads carry reference identifiers only.

```sql
SET search_path = bluebook, public;

CREATE TABLE discovery_source (
  scope_id uuid REFERENCES scope NOT NULL, source_id uuid NOT NULL,
  connector text NOT NULL, namespace text NOT NULL, auth_binding text NOT NULL,
  PRIMARY KEY (scope_id, source_id), UNIQUE (scope_id, connector, namespace)
);

CREATE TABLE discovery_receipt (
  scope_id uuid NOT NULL, receipt_id uuid NOT NULL, source_id uuid NOT NULL,
  producer_key text NOT NULL, parser_version text NOT NULL,
  observed_at timestamptz, ingested_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
  evidence_id uuid NOT NULL, PRIMARY KEY (scope_id, receipt_id),
  UNIQUE (scope_id, source_id, producer_key, parser_version),
  FOREIGN KEY (scope_id, source_id) REFERENCES discovery_source,
  FOREIGN KEY (scope_id, evidence_id) REFERENCES evidence
);

CREATE TABLE source_alias (
  scope_id uuid NOT NULL, alias_id uuid NOT NULL, source_id uuid NOT NULL,
  native_key text NOT NULL, asset_id uuid NOT NULL, receipt_id uuid NOT NULL,
  valid_time period_utc NOT NULL, system_time period_utc NOT NULL,
  PRIMARY KEY (scope_id, alias_id),
  FOREIGN KEY (scope_id, source_id) REFERENCES discovery_source,
  FOREIGN KEY (scope_id, asset_id) REFERENCES asset,
  FOREIGN KEY (scope_id, receipt_id) REFERENCES discovery_receipt,
  EXCLUDE USING gist (scope_id WITH =, source_id WITH =, native_key WITH =,
    (valid_time::tstzrange) WITH &&, (system_time::tstzrange) WITH &&)
);

CREATE TABLE discovery_claim (
  scope_id uuid NOT NULL, claim_id uuid NOT NULL, receipt_id uuid NOT NULL,
  claim_key text NOT NULL, locator text NOT NULL, assertion jsonb NOT NULL,
  evidence_class text NOT NULL CHECK (evidence_class IN
    ('declared','static','observed','steward','model_suggestion')),
  valid_time period_utc, PRIMARY KEY (scope_id, claim_id),
  UNIQUE (scope_id, receipt_id, claim_key),
  FOREIGN KEY (scope_id, receipt_id) REFERENCES discovery_receipt
);
CREATE INDEX alias_by_asset ON source_alias (scope_id, asset_id);
CREATE INDEX discovery_recent ON discovery_receipt (scope_id, source_id, ingested_at DESC);
```

Keep decision status in an append-only review event stream linked to claim IDs and resulting publication or edge IDs. Persist accepted and rejected interpretations for reprocessing. Connector-run records track when a complete snapshot may support an absence claim. Revalidate review if the candidate's compiled source or previously compared version changes.

## Worked example and acceptance

A dbt test identifies `policy_number` as unique in a staged model. Static extraction creates a candidate for an existing Unique control, with the compiled test SQL and original test invocation as evidence. The steward checks that the semantics match Bluebook's row-based duplicate counting and chooses a parameterised assignment on the intended dataset version. A PySpark `dropDuplicates` call is a transformation candidate. Its presence alone demonstrates neither an approved check nor a passing uniqueness evaluation. A join against a currency dimension adds join-key dependencies and a potential FX lineage path. Unknown UDF output remains unresolved until reviewed.

- Replay the same dbt and Glue snapshots, then reprocess with a new parser version. Only the latter creates new claims, with no duplicate published identities.
- Rename a source field and recreate its former name. Confirm that continuity needs explicit evidence and that earlier runs retain their original version IDs.
- Ingest mismatched declared and runtime schemas without silently replacing the contract. A failed discovery poll must not trigger a retirement.
- Prove that a discovered check cannot approve a link or enter a plan, and that rejected model suggestions cannot become published graph edges.
- Use a synthetic Oracle/S3 → Glue → dbt → report pilot. Compare expected edge and column counts, manually inspect dynamic-path gaps, and show source, review state and evidence links for every published edge. Continue to [06 · Temporal lineage](06-temporal-lineage.md) and [12 · Integration](12-integration.md).
