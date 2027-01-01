"""Bluebook v1 manifest runner for AWS Glue Spark 3.5. No user expressions are evaluated."""
import json
import math
import sys
from datetime import date
from urllib.parse import urlsplit
from pyspark.sql import functions as F, Window
from pyspark.sql.types import NumericType, StringType, DateType, TimestampType


def require(ok, message):
    if not ok:
        raise ValueError(message)


def number(value):
    return type(value) in (int, float) and math.isfinite(value)


def predicate(frame, rule):
    key, op, p = rule["column"], rule["operator"], rule["params"]
    require(key in frame.columns and sum(c.lower() == key.lower() for c in frame.columns) == 1,
            f"Missing or ambiguous column {key}")
    field = frame.schema[key].dataType
    col = F.col("`" + key.replace("`", "``") + "`")
    keys = set(p)
    if op == "not_null" and not keys:
        return col.isNotNull()
    if op == "unique" and not keys:
        return col.isNotNull() & (F.count("*").over(Window.partitionBy(col)) == 1)
    if op in ("range", "age_between"):
        require(isinstance(field, NumericType), f"{key} must be numeric")
        require(keys and keys <= {"min", "max"} and all(number(v) for v in p.values()), "Invalid bounds")
        require(op != "age_between" or len(keys) == 2, "Age requires both bounds")
        require(len(keys) < 2 or p["min"] <= p["max"], "Reversed bounds")
        test = col.isNotNull() & ~F.isnan(col.cast("double"))
        if "min" in keys:
            test = test & (col >= F.lit(p["min"]))
        if "max" in keys:
            test = test & (col <= F.lit(p["max"]))
        return test
    if op == "byte_length" and keys == {"value", "mode"}:
        require(isinstance(field, StringType), "Byte length requires a string")
        size = p["value"]
        require(type(size) is int and size >= 0, "Invalid byte count")
        length = F.length(F.encode(col, "UTF-8"))
        return {"min": length >= size, "max": length <= size, "exact": length == size}[p["mode"]]
    if op == "allowed_values" and keys == {"values"}:
        values = p["values"]
        require(isinstance(values, list) and values and all(isinstance(v, str) and v.strip() for v in values),
                "Expected nonempty text values")
        return col.cast("string").isin(values)
    if op == "date_between" and keys == {"from", "to"}:
        start, end = date.fromisoformat(p["from"]), date.fromisoformat(p["to"])
        require(start <= end and isinstance(field, (StringType, DateType, TimestampType)), "Invalid date rule")
        if isinstance(field, StringType):
            parsed = F.try_to_timestamp(col, F.lit("yyyy-MM-dd")).cast("date")
            return col.rlike(r"^\d{4}-\d{2}-\d{2}$") & parsed.between(start, end)
        return col.cast("date").between(start, end)
    raise ValueError(f"Unsupported operator or parameters for {rule['linkId']}")


def validate(plan):
    require(plan["contract"] == "bluebook.glue.v1", "Unsupported plan")
    date.fromisoformat(plan["batchDate"])
    rules = plan["rules"]
    require(rules and len({r["linkId"] for r in rules}) == len(rules), "Empty or duplicate links")
    for r in rules:
        require(number(r["green"]) and number(r["amber"]) and 0 <= r["amber"] <= r["green"] <= 100,
                "Invalid thresholds")


def evaluate(frame, plan):
    validate(plan)
    rules = plan["rules"]
    # Project windows before aggregation. Repeated links on the same field remain independent.
    checks = frame.select(*[F.when(predicate(frame, r), 0).otherwise(1).alias(f"v{i}")
                            for i, r in enumerate(rules)])
    totals = checks.agg(F.count("*"), *[F.sum(c) for c in checks.columns]).first()
    rows = totals[0]
    results = []
    for i, rule in enumerate(rules):
        bad = totals[i + 1] or 0
        rate = (rows - bad) * 100 / rows if rows else None
        status = ("No data" if not rows else "Green" if rate >= rule["green"]
                  else "Amber" if rate >= rule["amber"] else "Red")
        results.append(dict(rule, rowCount=rows, violations=bad, passRate=rate, status=status))
    return results


def s3_location(uri):
    loc = urlsplit(uri)
    require(loc.scheme == "s3" and loc.netloc and loc.path.strip("/") and not loc.query and not loc.fragment,
            "Expected s3://bucket/key")
    return {"Bucket": loc.netloc, "Key": loc.path.lstrip("/")}


def read_target(context, target, args):
    source, location = target["source"], target["location"]
    if source in ("Oracle", "PostgreSQL"):
        import re
        require(re.fullmatch(r"[A-Za-z_][\w$#]*(\.[A-Za-z_][\w$#]*)?", location), "Expected table or schema.table")
        return context.create_dynamic_frame.from_options(
            connection_type=source.lower(),
            connection_options={"useConnectionProperties": "true", "connectionName": args["CONNECTION_NAME"],
                                "dbtable": location}).toDF()
    if source in ("File", "Amazon S3") and location.startswith("s3://"):
        s3_location(location)
        fmt = target["format"].lower()
        require(fmt in {"avro", "parquet", "csv", "json"}, "Unsupported file format")
        reader = context.spark_session.read.format(fmt)
        if fmt == "csv":
            reader = reader.option("header", True).option("inferSchema", True).option("mode", "FAILFAST")
        return reader.load(location)
    require(source in ("File", "Other table"), "Missing source binding")
    return context.create_dynamic_frame.from_catalog(database=args["CATALOG_DATABASE"],
                                                     table_name=location).toDF()


def main():
    import boto3
    from awsglue.context import GlueContext
    from awsglue.utils import getResolvedOptions
    from pyspark.context import SparkContext
    names = ["PLAN_URI", "TARGET", "BATCH_DATE", "RESULT_URI"]
    names += [k for k in ("CONNECTION_NAME", "CATALOG_DATABASE") if "--" + k in sys.argv]
    args = getResolvedOptions(sys.argv, names)
    s3 = boto3.client("s3")
    source = s3.get_object(**s3_location(args["PLAN_URI"]))
    plan = json.loads(source["Body"].read())
    validate(plan)
    target = plan["target"]
    require(target["name"] == args["TARGET"] and plan["batchDate"] == args["BATCH_DATE"], "Wrong target or date")
    context = GlueContext(SparkContext.getOrCreate())
    context.spark_session.conf.set("spark.sql.session.timeZone", "UTC")
    results = evaluate(read_target(context, target, args), plan)
    report = dict(target=target, batchDate=plan["batchDate"], planUri=args["PLAN_URI"],
                  planETag=source["ETag"], results=results)
    s3.put_object(**s3_location(args["RESULT_URI"]), Body=json.dumps(report).encode(),
                  ContentType="application/json", IfNoneMatch="*")


if __name__ == "__main__":
    main()

