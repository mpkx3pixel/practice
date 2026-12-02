import json, os, glob

# Check all exercise JSON files parse
errors = []
json_dir = glob.glob('exercises/**/*.json', recursive=True)
for f in json_dir:
    try:
        json.load(open(f, encoding='utf-8'))
    except Exception as e:
        errors.append((f, str(e)))

if errors:
    print("ERRORS:")
    for f, e in errors:
        print(f"  {f}: {e}")
else:
    print(f"All {len(json_dir)} JSON files valid")

# Check exercises/index.json has 10 exercises
idx = json.load(open('exercises/index.json', encoding='utf-8'))
print(f"\nexercises index: {len(idx['exercises'])} exercises")
ex_ids = [e['id'] for e in idx['exercises']]
print(f"IDs: {ex_ids}")
print(f"Has 010: {'010' in ex_ids}")

# Check all exercise files exist
for e in idx['exercises']:
    epath = f"exercises/{e['id']}/section-1.json"
    if not os.path.exists(epath):
        print(f"MISSING: {epath}")
    else:
        print(f"OK: {epath}")
