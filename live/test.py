"""Black-box smoke test. Run inside monitor with python3 /app/live/test.py."""
import json
from time import sleep, monotonic
from urllib.request import Request, urlopen

api='http://127.0.0.1:8787/api/'
def call(action='state'):
    req=Request(api+action, method='GET' if action=='state' else 'POST',
                headers={'X-Nightshift':'demo'})
    with urlopen(req, timeout=5) as r:
        return json.load(r)

def wait(title, condition, limit=50):
    start=monotonic()
    while monotonic()-start < limit:
        s=call()
        if condition(s):
            print(f'PASS  {title} ({monotonic()-start:.1f}s)', flush=True)
            return s
        sleep(.4)
    raise RuntimeError(f"{title} - {s['raw']} / busy={s['busy']} / alert={s['alert']}")

def good(s):
    a,r=s['latest'],s['result']
    return (s['source'] and s['restore'] and s['db'] and not s['paused'] and s['receiver']
            and not s['busy'] and not s['verifying'] and not s['alert'] and a and r and r['ok']
            and a['uuid']!=r['uuid'] and a['id']==r['id'] and a['count']==r['count']==10000
            and a['digest']==r['digest'] and s['metric'] and s['metric']['ok']==1
            and s['metric']['finished']==a['stamp'] and s['archives'] and s['archives'][0]['id']==a['id'])

def resume():
    old=call()['latest']
    call('resume')
    return wait('New verified backup, schedule and SNMP online',
                lambda s: good(s) and old!=s['latest'],90)

s=wait('Containers ready',lambda s:s['source'] and s['restore'] and not s['busy'] and s['latest'],180)
print('ALT',s['os'],'MySQL',s['mysqlVersion'],'Net-SNMP',s['snmpVersion'])
if not good(s):
    s=resume()
try:
    call('backup')
    fresh=wait('New encrypted archive, SNMP GET and 10,000 matching rows',
               lambda t:good(t) and t['latest']!=s['latest'])
    print(fresh['raw'], fresh['result']['digest'], sep='\n')
    call('outage')
    failed=wait('MySQL offline, code 20, real trap, previous success retained',
                lambda t: not t['db'] and not t['busy'] and t['alert']=='failure'
                and t['metric']['code']==20 and t['metric']['last_success']==fresh['metric']['last_success']
                and t['traps'] and t['traps'][0]['ts']>=fresh['now']
                and t['traps'][0]['code']==20 and t['traps']!=fresh['traps'])
    print(failed['traps'][0]['raw'])
    call('verify')
    wait('Restore while source offline',lambda t: t['result']['token']!=fresh['result']['token']
         and t['result']['ok'] and t['result']['id']==fresh['latest']['id']
         and t['result']['digest']==fresh['latest']['digest'] and not t['db'] and not t['busy'])
    resume()
    call('pause')
    wait('Paused schedule, GET still up, DEADLINE_MISSED',
         lambda t:t['paused'] and t['snmp']=='up' and t['alert']=='late' and t['metric']['ok']==1)
    resume()
    call('silence')
    disconnected=wait('SNMP_UNREACHABLE distinct from deadline',
         lambda t:t['alert']=='unreachable' and t['db'] and not t['busy'])
    call('backup')
    wait('Archive and restore recorded independently during SNMP outage',
         lambda t: t['alert']=='unreachable' and not t['busy'] and not t['metric']
         and t['latest']!=disconnected['latest'] and t['archives'][0]['id']==t['latest']['id']
         and t['archives'][0].get('check',{}).get('ok') and t['archives'][0]['bytes']>0)
finally:
    resume()
print('PASS  NIGHT SHIFT  /  ALL SCENARIOS')
