"""Wait until the dashboard is serving, including the first cold start on macOS."""
import json
import time
from urllib.request import urlopen

for _ in range(90):
    try:
        with urlopen('http://127.0.0.1:8787/api/state', timeout=3) as reply:
            s = json.load(reply)
        latest, result = s['latest'], s['result']
        # Wait for the new source's first validated copy on startup. Reopening an
        # already running incident must still let the presenter access recovery.
        checked = (latest and result and result['id'] == latest['id'] and
                   s['archives'] and s['archives'][0].get('check') == result)
        if (s['source'] and s['restore'] and s['sampled'] >= s['started']
                and (checked or s['now'] - s['started'] >= 30)):
            print('Night Shift online. ALT',s['os'], '/ MySQL',s['mysqlVersion'])
            break
    except OSError:
        pass
    time.sleep(2)
else:
    raise SystemExit('Not ready. Check docker compose logs --tail 30')
