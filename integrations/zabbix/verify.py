"""Integration test against a fresh, isolated Zabbix database in test.yaml."""
import json
from pathlib import Path
from time import sleep, monotonic
from urllib.request import Request, urlopen

token = None

def rpc(method, **params):
    body = dict(jsonrpc='2.0', method=method, params=params, id=1)
    headers = {'Content-Type': 'application/json-rpc'}
    if token:
        headers['Authorization'] = 'Bearer ' + token
    req = Request('http://zweb:8080/api_jsonrpc.php', json.dumps(body).encode(), headers)
    with urlopen(req, timeout=6) as res:
        reply = json.load(res)
    if 'error' in reply:
        raise RuntimeError(method, reply['error']['data'])
    return reply['result']

def action(name):
    with urlopen(Request('http://127.0.0.1:8787/api/'+name, method='POST',
                         headers={'X-Nightshift':'demo'}), timeout=5) as res:
        assert res.status == 202

for n in range(90):
    try:
        version = rpc('apiinfo.version')
        print('Zabbix API', version)
        break
    except (OSError, ValueError, RuntimeError):
        sleep(2)
else:
    raise SystemExit('Zabbix is not ready')

# Stock account only in the unpublished throwaway web container.
token = rpc('user.login',username='Admin',password='zabbix')
rules = {k:{'createMissing': True} for k in ('template_groups','templates','items','triggers')}
rpc('configuration.import',format='json',rules=rules,source=Path('/test/nightshift.json').read_text())
tid = rpc('template.get',filter={'host':'Night Shift MySQL SNMP'})[0]['templateid']
print('PASS template import')
group = rpc('hostgroup.create', name='Night Shift test')['groupids'][0]
snmp = dict(type=2,main=1,useip=0,ip='',dns='source',port='11161',
            details=dict(version=2,bulk=0,community=Path('/control/poll').read_text().strip()))
host = rpc('host.create',host='nightshift-source',groups=[{'groupid':group}],
           templates=[{'templateid':tid}],interfaces=[snmp])['hostids'][0]

def wait(reason, code):
    start=monotonic()
    snapshot = 0
    while monotonic()-start < 100:
        rows=rpc('item.get',hostids=[host],output=['key_','lastvalue','lastclock','error'])
        values={r['key_'].split('.')[-1]:r['lastvalue'] for r in rows if int(r['lastclock']) and not r['error']}
        alarms=rpc('trigger.get',hostids=[host],output=['description','value'])
        problem=any(t['description']=='Night Shift: backup failed' and t['value']=='1' for t in alarms)
        if (len(values)==7 and values['reason']==reason and values['code']==str(code)
                and values['ok']==str(int(code==0)) and problem==bool(code)):
            # Independent OIDs can be collected in different seconds.
            # Only print a complete poll after the transition.
            if not snapshot:
                snapshot = max(int(r['lastclock']) for r in rows)
            if min(int(r['lastclock']) for r in rows) <= snapshot:
                sleep(1)
                continue
            print('PASS Zabbix SNMP GET',json.dumps(values,sort_keys=True),
                  'trigger', 'PROBLEM' if problem else 'OK')
            return values
        sleep(2)
    raise RuntimeError('No matching result',values,alarms)
first=wait('SUCCESS',0)
try:
    action('outage')
    failed=wait('MYSQL_CONNECT',20)
    assert first['last_success']==failed['last_success']
finally:
    action('resume')
final=wait('SUCCESS',0)
assert int(final['last_success'])>int(first['last_success'])
print('PASS Zabbix integration')
