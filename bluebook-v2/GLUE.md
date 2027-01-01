# Running generic controls on AWS Glue

Bluebook defines the operator once. A link selects a published target, field, parameters and thresholds. Neither names nor descriptions are executable. The job form shows a downloadable **Glue execution plan** for a selected date. This preview and the launcher use the same compiler in rules.js.

## Release process

Run the launcher from a trusted host with read access to the Bluebook SQLite workspace. It takes a single snapshot of controls, files and links before each submission. It selects one target, active approved links and their approved pinned versions, and checks effective dates and field compatibility. Pending or retired definitions and inactive links cannot run. A missing mapping, broken pinned version, incompatible field, empty plan or invalid parameters stops publication. The date filters the current catalogue. For exact historical reproduction retain the original release JSON, since a subsequent retie changes the current link.

Configure a Glue Spark 3.5 job with glue_job.py as its script. Give the job role read access to its approved plans and source, and write access to the results prefix. Restrict plan writes to the publisher. The local demo has no identity service or separation of approver roles. Put an authenticated approval boundary in front of it before relying on it in production.

* For S3, set the exact object or prefix and format on the specification. CSV assumes a header and schema inference. Prefer a catalogued table for explicit types.
* For Oracle or PostgreSQL, set a table or schema.table and supply the name of an existing [Glue JDBC connection](https://docs.aws.amazon.com/glue/latest/dg/aws-glue-programming-etl-connect-jdbc-home.html). Configure the job's network access to the database. The plan contains no credentials.
* For a File without an S3 URI or Other table, use its Glue Data Catalog table name as the target location and pass the corresponding database. A local Windows path is inaccessible to Glue.

The following command previews the plan locally. Replace the example bindings before use.

    python bluebook-v2/start_glue.py fact_policy_clean 2026-12-31 --job bluebook-checks --bucket example-bucket --database insurance

For JDBC replace --database insurance with --connection my-glue-connection. Adding --submit uses boto3 with the configured AWS region and identity, writes a fresh plan to a unique S3 key and starts the configured job. Schedule the launcher for each run so new approvals are picked up. Restrict direct StartJobRun access and plan overrides. The launcher reports the run ID and results URI. It does not wait for completion. A queued job uses the release snapshot from submission time.

## Execution semantics

One input DataFrame supplies all checks. Non-null, uniqueness, inclusive date and numeric ranges, inclusive age, UTF-8 byte length and allowed values are implemented using Spark columns and windows. Nulls fail each predicate. All rows of duplicate keys fail uniqueness. String dates require YYYY-MM-DD. Timestamps use UTC. Empty input reports No data. Unsupported rules fail closed. The original reviewed null check maps to not_null. No free-form Python or SQL is executed.

The output JSON includes the plan URI and ETag, batch date, target, rule and link versions, thresholds, counts, rates and status. Red and amber are quality outcomes. They do not cause Spark execution failure. Results currently stay in S3. Bluebook does not ingest those reports automatically.

## Local checks

    node bluebook-v2/glue-tests.mjs
    uv run --no-project --python 3.11 --with pyspark==3.5.6 python -B bluebook-v2/test_glue.py

Spark tests require Java. They use an isolated seed and do not contact AWS.
