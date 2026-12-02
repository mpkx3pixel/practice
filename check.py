import json, os, glob

errors = []
json_dir = glob.glob(r'exercises/**/*.json', recursive=True)
for f in json_dir:
    try:
        json.load(open(f, encoding='utf-8'))
    except Exception as e:
        errors.append((f, str(e)))

if errors:
    print('ERRORS:')
    for f, e in errors:
        print('  %s: %s' % (f, e))
else:
    print('All %d JSON files valid' % len(json_dir))

idx = json.load(open(r'exercises\index.json', encoding='utf-8'))
print('\nexercises index: %d exercises' % len(idx['exercises']))
ex_ids = [e['id'] for e in idx['exercises']]
print('IDs: %s' % ex_ids)
print('Has 010: %s' % ('010' in ex_ids))

for e in idx['exercises']:
    epath = 'exercises/%s/section-1.json' % e['id']
    if not os.path.exists(epath):
        print('MISSING: %s' % epath)
    else:
        print('OK: %s' % epath)
