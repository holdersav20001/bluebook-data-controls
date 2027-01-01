"""Publish a fresh single-target plan and start a preconfigured AWS Glue job."""
import argparse
from datetime import date
import json
from pathlib import Path
import subprocess
from uuid import uuid4


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target")
    parser.add_argument("batch_date", type=date.fromisoformat)
    parser.add_argument("--port", type=int, default=4175)
    parser.add_argument("--job", required=True)
    parser.add_argument("--bucket", required=True)
    parser.add_argument("--connection")
    parser.add_argument("--database")
    parser.add_argument("--submit", action="store_true", help="Upload and run. Default is local preview.")
    args = parser.parse_args()
    script = Path(__file__).with_name("export-plan.mjs")
    raw = subprocess.check_output(["node", str(script), args.target, str(args.batch_date), str(args.port)])
    plan = json.loads(raw)
    target = plan["target"]
    prefix = f"bluebook/{args.target}/{args.batch_date}/{uuid4().hex}"
    key = prefix + "/plan.json"
    options = {"--PLAN_URI": f"s3://{args.bucket}/{key}", "--TARGET": args.target,
               "--BATCH_DATE": str(args.batch_date), "--RESULT_URI": f"s3://{args.bucket}/{prefix}/results.json"}
    if target["source"] in ("Oracle", "PostgreSQL"):
        if not args.connection:
            parser.error("Supply --connection with the Glue JDBC connection name")
        options["--CONNECTION_NAME"] = args.connection
    elif not target["location"].startswith("s3://"):
        if not args.database:
            parser.error("Supply --database with the Glue Data Catalog database for this file/table")
        options["--CATALOG_DATABASE"] = args.database
    if not args.submit:
        print(json.dumps({"plan":plan, "job":args.job, "arguments":options}, indent=2))
        return
    import boto3
    boto3.client("s3").put_object(Bucket=args.bucket, Key=key, Body=raw,
                                  ContentType="application/json", IfNoneMatch="*")
    response = boto3.client("glue").start_job_run(JobName=args.job, Arguments=options)
    print(json.dumps({"jobRunId":response["JobRunId"], "plan":options["--PLAN_URI"],
                      "results":options["--RESULT_URI"]}))


if __name__ == "__main__":
    main()
