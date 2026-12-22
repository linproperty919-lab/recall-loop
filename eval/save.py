# Save one eval record pasted on stdin (as returned through the browser driver) into a run folder.
#   python3 eval/save.py eval/results/<run> < record.json
# The driver packs records to get past the browser tool's limits (see eval/WEEKLY.md):
#  - keys containing "token" are renamed (estTok, promptTok)
#  - extras.fresh items are flattened ({box, ms, ...item}) and drop the idea's quote
#  - extras.grader repeats question/reference only on the first answer for each idea
import json, sys, os
run = sys.argv[1]
r = json.load(sys.stdin)
s = json.dumps(r).replace('"estTok"', '"estTokens"').replace('"promptTok"', '"promptTokens"')
r = json.loads(s)
r['url'] = 'https://www.youtube.com/watch?v=' + r['videoId']
x = r.get('extras')
if x:
    quotes = {q['id']: q.get('quote', '') for q in (r.get('quiz') or {}).get('questions', [])}
    fresh = []
    for f in x.get('fresh', []):
        if 'item' not in f:
            item = {k: v for k, v in f.items() if k not in ('box', 'ms')}
            item.setdefault('quote', quotes.get(item.get('ideaId'), ''))
            f = {'ideaId': item.get('ideaId'), 'box': f['box'], 'ms': f.get('ms', 0), 'item': item}
        fresh.append(f)
    x['fresh'] = fresh
    last = {}
    for g in x.get('grader', []):
        if 'question' in g:
            last[g['ideaId']] = (g['question'], g['reference'])
        else:
            g['question'], g['reference'] = last.get(g['ideaId'], ('', ''))
os.makedirs(run, exist_ok=True)
with open(os.path.join(run, r['videoId'] + '.json'), 'w') as f:
    json.dump(r, f, indent=2, ensure_ascii=False)
    f.write('\n')
print('saved', r['videoId'])
