# 06 · Temporal lineage and the Neptune projection

**Proposed enterprise design.** The demo follows job input/output metadata and retains investigation evidence. Production adds reviewed versioned attribute mappings, exact run manifests, report consumption and a rebuildable graph. See the [Neptune and GraphRAG proposal](../Neptune-GraphRAG.md), [03 · Data model](03-data-model.md), and [04 · Metadata discovery](04-metadata-discovery.md).

## Views and time

| View | Question | Binding |
|---|---|---|
| Declared dependency | What may feed this field or report? | Target/source version IDs, reviewed lineage, `valid_at` and `known_at`. |
| Observed execution | Which input actually supplied this evaluation? | Explicit `run_id`, pinned `release_id`, dataset and assignment revisions, and manifest input snapshots. |
| Verified consumption | Which downstream process read this output? | Authorised consumer observation matching the output snapshot identity. Same-date refresh or a declared dependency yields potential impact only. |

Keep dataset-level `DEPENDS_ON` distinct from attribute-level `DERIVED_FROM`. Classify field effects as direct projection, arithmetic, aggregation, join, filter or unknown. Preserve multiple contributing sources, including predicates that change row inclusion without providing the output value. A transformation version can cite compiled SQL, a Spark execution artefact or a reviewed explanation through evidence IDs. [OpenLineage column lineage facet](https://openlineage.io/docs/spec/facets/dataset-facets/column_lineage_facet/).

## Authoritative relationships and run inputs

Apply this migration after [03](03-data-model.md). Each lineage identity represents one asserted dependency with a stable direction and review history. The governed writer checks that the transformation version belongs to a job, endpoint versions match the producer artefacts, and a reviewed edge has the appropriate source evidence. In this baseline, edges and run input records are scope-local. Cross-scope dependencies require an explicit shared dataset reference and access to the source and target through the authorisation service. Keep unresolved references as discovery claims until that path is provisioned.

```sql
SET search_path = bluebook, public;

CREATE TABLE lineage_assertion (
  scope_id uuid REFERENCES scope NOT NULL, lineage_id uuid NOT NULL,
  assertion_id uuid NOT NULL, transformation_version_id uuid NOT NULL,
  target_dataset_version_id uuid NOT NULL, source_dataset_version_id uuid NOT NULL,
  target_attribute_version_id uuid, source_attribute_version_id uuid,
  effect text NOT NULL CHECK (effect IN ('projection','arithmetic','aggregation','join','filter','unknown')),
  review_state text NOT NULL CHECK (review_state IN ('proposed','approved','withdrawn')),
  evidence_id uuid NOT NULL, valid_time period_utc NOT NULL, system_time period_utc NOT NULL,
  PRIMARY KEY (scope_id, assertion_id),
  FOREIGN KEY (scope_id, transformation_version_id) REFERENCES asset_version,
  FOREIGN KEY (scope_id, target_dataset_version_id) REFERENCES dataset_version,
  FOREIGN KEY (scope_id, source_dataset_version_id) REFERENCES dataset_version,
  FOREIGN KEY (scope_id, target_dataset_version_id, target_attribute_version_id)
    REFERENCES attribute_version (scope_id, dataset_version_id, attribute_version_id),
  FOREIGN KEY (scope_id, source_dataset_version_id, source_attribute_version_id)
    REFERENCES attribute_version (scope_id, dataset_version_id, attribute_version_id),
  FOREIGN KEY (scope_id, evidence_id) REFERENCES evidence,
  CHECK (target_attribute_version_id IS NOT NULL OR source_attribute_version_id IS NULL),
  EXCLUDE USING gist (scope_id WITH =, lineage_id WITH =,
    (valid_time::tstzrange) WITH &&, (system_time::tstzrange) WITH &&)
);
CREATE INDEX lineage_target ON lineage_assertion (scope_id, target_dataset_version_id, target_attribute_version_id)
  WHERE review_state = 'approved';
CREATE INDEX lineage_source ON lineage_assertion (scope_id, source_dataset_version_id, source_attribute_version_id)
  WHERE review_state = 'approved';

CREATE TABLE run_snapshot (
  scope_id uuid NOT NULL, run_id uuid NOT NULL, direction text NOT NULL,
  slot text NOT NULL, dataset_version_id uuid NOT NULL, input_snapshot_id uuid NOT NULL,
  receipt_id uuid NOT NULL, recorded_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
  PRIMARY KEY (scope_id, run_id, direction, slot),
  CHECK (direction IN ('input','output')),
  FOREIGN KEY (scope_id, run_id) REFERENCES execution_run,
  FOREIGN KEY (scope_id, dataset_version_id, input_snapshot_id) REFERENCES input_snapshot
    (scope_id, dataset_version_id, input_snapshot_id),
  FOREIGN KEY (scope_id, run_id, receipt_id) REFERENCES manifest_receipt (scope_id, run_id, receipt_id)
);
CREATE INDEX snapshot_consumers ON run_snapshot (scope_id, input_snapshot_id, direction);
```

A snapshot key identifies an immutable S3 object set, Iceberg snapshot, controlled JDBC read snapshot or equivalent source observation. A missing or unverifiable snapshot stays an explicit gap. Use the snapshot key in both producer and consumer receipts. Multiple inputs, including reference datasets, are separate slots. The admitted batch pins these materialisations before an attempt starts. Observed inputs must reconcile to its frozen operand bindings. The manifest identifies the specific attempt. A correction may advance the canonical business-window pointer while the original logical batch retains its authoritative attempt.

Resolve declared dependency with both ranges and the scope:

```sql
SELECT source_dataset_version_id, source_attribute_version_id, effect, evidence_id
FROM bluebook.lineage_assertion
WHERE scope_id = $1 AND target_attribute_version_id = $2
  AND valid_time::tstzrange @> $3::timestamptz
  AND system_time::tstzrange @> $4::timestamptz
  AND review_state = 'approved';
```

If both source fields and the job changed on 1 March but that mapping was corrected on 20 March, compare `valid_at = 10 March` with `known_at = 12 March` and `known_at = 21 March`. The two historical assertions can differ. An evaluation from 10 March still uses the input snapshot and release pinned by that run. A current catalogue edge cannot establish that its predecessor supplied an already recorded result.

## Graph projection and query contract

Neptune is a read projection for lineage, report impact, coverage and authorised investigation evidence. Confirm the workplace Neptune service, engine and model before deploying. The pilot assumes Neptune Database and allowlisted openCypher templates. An RDF deployment needs a reviewed mapping and parity tests. [Neptune openCypher documentation](https://docs.aws.amazon.com/neptune/latest/userguide/access-graph-opencypher.html).

| Projection | Vertex or edge contract |
|---|---|
| Stable assets and versions | `Dataset`, `DatasetVersion`, `AttributeVersion`, `ControlDefinition`, `ControlVersion`, `AssignmentRevision`, `JobVersion`, `ReportVersion`, `PolicyVersion`, `BusinessTerm`, `Tag`, `Team`. Use `scope_id + kind + UUID` for Neptune IDs, keep names as properties, connect versions to identities and dataset schemas to field versions. |
| Lineage and reports | Target-to-source `DERIVED_FROM` for attribute lineage, `DEPENDS_ON` for dataset lineage, and report-to-source `CONSUMES` for declared consumption. Use assertion UUIDs for versioned edge IDs and record `lineage_id`, transformation version, source evidence ID, review state and both time ranges. Keep execution evidence links separate from declared relationships. |
| Controls and governance | `TARGETS`, `USES`, `APPLIES_TO`, `REQUIRES`, `TAGGED_AS` and `REPRESENTS` resolve to authoritative IDs. Projects may materialise inherited tags only with the origin dataset and rule of inheritance exposed. Restrict case vertices and evidence references to opt-in scopes. |
| Output and authorisation | Return bounded paths through authorised versions, edge type/effect, evidence IDs, graph checkpoint, query time and coverage warnings. Fetch exact results and approved redacted evidence via the operational API. Keep row values, credentials and raw artefacts out of Neptune. |

Encode range endpoints as integer UTC epoch microseconds and represent open upper bounds as absent properties. Use `from <= instant < to` for each time dimension. The service binds authorisation, scope, endpoint IDs and both instants, checks access on every hop and limits the pilot to 50 authorised neighbours per page and three hops. Deny inaccessible branches before returning counts or truncation indicators. Track visited IDs, handle cycles, and distinguish incomplete evidence from an empty result. Graph freshness and evidence access may change after capture, so include the checkpoint and validate citations on read.

Write source records and outbox events transactionally. Start a full build from a consistent snapshot paired with a resumable commit-order position, such as a logical replication slot aligned to the snapshot. A timestamp or random event UUID alone cannot represent database commit order. Each event carries `event_id`, scope, stream ID and revision, typed payload and evidence reference. Apply idempotent upserts using deterministic Neptune IDs, close superseded system intervals, and detect gaps by stream revision. Commit the consumer offset only after graph writes have succeeded. Persist unresolved references and retries with the gap surfaced in completeness status. A replay must not resurrect a withdrawn edge. Rebuild and reconcile vertex counts, edge counts and sample temporal queries in isolation before switching traffic.

## Acceptance

- A filtered field feeding an aggregate appears as an indirect dependency. A run without a verified input snapshot shows a gap for observed execution.
- A same-day retry and a later corrected mapping leave the earlier attempt's evidence intact. Time-boundary tests return one valid assertion at the publication instant.
- Duplicate and out-of-order events converge cleanly after replay. An interrupted build resumes without losing changes. Independent SQL and graph historical samples agree at the same checkpoint.
- A forbidden branch contributes no path, count or existence signal. A stale graph displays its last checkpoint. Result ingestion, approvals and ordinary incident review remain available during a graph outage.
- The [Agentic RAG service](07-agentic-rag.md) links factual claims to permitted evidence IDs and identifies when a graph dependency is only a potential explanation.
