# Save one eval record pasted on stdin (as returned through the browser driver) into a run folder.
#   python3 eval/save.py eval/results/<run> < record.json
import json, sys, os
run = sys.argv[1]
r = json.load(sys.stdin)
s = json.dumps(r).replace('"estTok"', '"estTokens"').replace('"promptTok"', '"promptTokens"')
r = json.loads(s)
r['url'] = 'https://www.youtube.com/watch?v=' + r['videoId']
os.makedirs(run, exist_ok=True)
with open(os.path.join(run, r['videoId'] + '.json'), 'w') as f:
    json.dump(r, f, indent=2, ensure_ascii=False)
    f.write('\n')
print('saved', r['videoId'])
