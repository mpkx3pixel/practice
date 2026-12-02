import json
for fname in ['exercises/010/section-1.json', 'exercises/010/section-2.json']:
    data = json.load(open(fname, encoding='utf-8'))
    print(f"{fname}: {len(data)} questions")
    if data:
        q = data[0]
        print(f"  First question keys: {list(q.keys())}")
        if "code" in q:
            print(f"  Has code field: {q['code'][:30]}...")
        if "options" in q:
            print(f"  Has options: {len(q['options'])} items")
