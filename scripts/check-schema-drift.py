#!/usr/bin/env python3
"""Compares every JPA entity column with a live PostgreSQL schema and prints mismatches.

Export the schema (read-only) and run:
  railway ssh --service Postgres -- 'psql -U "$PGUSER" -d "$PGDATABASE" -At -F"|" -c "SELECT table_name, column_name, is_nullable FROM information_schema.columns WHERE table_schema = '"'"'public'"'"' ORDER BY 1,2;"' > /tmp/dbcols.txt
  python scripts/check-schema-drift.py /tmp/dbcols.txt
Fields of nested enums (value/level) may show up as false positives.
"""
import re, glob, sys, collections
db = collections.defaultdict(dict)
for line in open(sys.argv[1], encoding="utf-8"):
    parts = line.strip().split("|")
    if len(parts) != 3: continue
    t, c, n = parts
    db[t][c] = n
def snake(s): return re.sub(r'(?<!^)(?=[A-Z])', '_', s).lower()
for f in sorted(glob.glob("src/main/java/io/snortexware/sisflow/**/*.java", recursive=True)):
    src = open(f, encoding="utf-8").read()
    if "@Entity" not in src: continue
    m = re.search(r'@Table\(\s*name\s*=\s*"([^"]+)"', src)
    if not m: continue
    table = m.group(1)
    if table not in db:
        print(f"MISSING TABLE {table}  ({f})"); continue
    # crude field scan: annotations preceding a field declaration
    body = src[src.index("class "):]
    for fm in re.finditer(r'((?:@[\w.]+(?:\((?:[^()]|\([^()]*\))*\))?\s*)*)\s*private\s+([\w<>, .?]+?)\s+(\w+)\s*(?:=[^;]*)?;', body):
        ann, typ, name = fm.groups()
        if "@Transient" in ann or "static" in typ: continue
        if "@ManyToMany" in ann or "@OneToMany" in ann: continue
        cm = re.search(r'@(?:Join)?Column\((?:[^()]|\([^()]*\))*name\s*=\s*"([^"]+)"', ann)
        if cm: col = cm.group(1)
        elif "@ManyToOne" in ann or "@OneToOne" in ann: col = snake(name) + "_id"
        else: col = snake(name)
        if col not in db[table]:
            print(f"{table}.{col}  <- {f.split('sisflow/')[-1]}:{name}")
