from pyspark.sql import SparkSession
from glue_job import evaluate
import json
import subprocess
from pathlib import Path

root = Path(__file__).parent
plan = json.loads(subprocess.check_output(["node", "glue-tests.mjs", "--json"],cwd=root))
assert [r['linkId'] for r in plan['rules']] == ['link-0002','link-0005','link-0007']
for op, field, params in [
    ('date_between','dt',{'from':'2024-01-01','to':'2024-12-31'}),
    ('range','amount',{'min':1}),
    ('age_between','amount',{'min':1,'max':2}),
    ('allowed_values','dt',{'values':['2024-01-01']})
]:
    plan['rules'].append(dict(linkId=op, operator=op, column=field, params=params,green=75,amber=50))
spark=SparkSession.builder.master("local[1]").config("spark.ui.enabled","false").config("spark.sql.shuffle.partitions","1").getOrCreate()
try:
    spark.sparkContext.setLogLevel('ERROR')
    frame=spark.sql("""SELECT * FROM VALUES ('1234567890','2024-01-01',1),('1234567890','2024-02-30',2),
      ('é12345678','2024-12-31',3),(NULL,NULL,NULL) AS data(policy_number,dt,amount)""")
    results=evaluate(frame,plan)
    assert [x['violations'] for x in results]==[1,3,1,2,1,2,3], results
    assert [x['status'] for x in results[3:]]==['Amber','Green','Amber','Red']
    assert all(x['status']=='No data' for x in evaluate(frame.limit(0),plan))
    try:
        evaluate(frame.drop('amount'),plan)
    except ValueError:
        pass
    else:
        raise AssertionError('missing column must block evaluation')
    print('PASS: compiled plan, seven Spark operators, thresholds, empty data, schema mismatch')
finally:
    spark.stop()
