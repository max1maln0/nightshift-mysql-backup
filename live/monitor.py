"""Independent SNMP receiver and local dashboard. No access to MySQL, vault or Docker."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import secrets
import subprocess as sp
import threading
import time

web = Path('/app/live/web')
history = Path('/history/log.json')
lock = threading.RLock()
actions = {'backup', 'verify', 'outage', 'resume', 'silence', 'pause'}
started = int(time.time())
data = json.loads(history.read_text()) if history.exists() else {'events': [], 'archives': [], 'traps': []}
state = dict(snmp='waiting', metric=None, raw='', receiver=False, sampled=0, alert='', **data)
version = sp.check_output(['mysqld', '--version'], text=True).split('Ver ')[-1].split()[0]
netversion = sp.check_output(['snmpget', '-V'], stderr=sp.STDOUT, text=True).strip().split()[-1]
state.update(mysqlVersion=version, snmpVersion=netversion,
             os=Path('/etc/os-release').read_text().split('VERSION_ID=')[1].splitlines()[0].strip('"'))

def read(file):
    try:
        return Path(file).read_text().strip()
    except FileNotFoundError:
        return ''

def event(kind, title, detail='', level='ok'):
    row = dict(ts=int(time.time()), kind=kind, title=title, detail=detail, level=level)
    data['events'].insert(0, row)
    del data['events'][250:]
    tmp = history.with_suffix('.tmp')
    tmp.write_text(json.dumps(data, ensure_ascii=False))
    tmp.replace(history)
    print(row)

def receive():
    while True:
        proc = sp.Popen(['stdbuf', '-oL', 'snmptrapd', '-f', '-Lo', '-n', '-On', '-C',
                         '-c', 'receiver.conf', 'udp:0.0.0.0:11162'], stdout=sp.PIPE,
                        stderr=sp.STDOUT, text=True)
        state['receiver'] = True
        for line in proc.stdout:
            print(line.strip())
            if 'OID: .1.3.6.1.4.1.32473.4.0.1' not in line:
                continue
            code = re.search(r'INTEGER: (\d+)', line)
            reason = re.search(r'STRING: "?([A-Z_]+)', line)
            if code and reason:
                with lock:
                    trap = dict(ts=int(time.time()), code=int(code[1]), reason=reason[1], raw=line.strip())
                    data['traps'].insert(0, trap)
                    del data['traps'][30:]
                    event('trap', 'Получен SNMP-трап', f'{reason[1]} · код {code[1]}', 'bad')
        state['receiver'] = False
        proc.wait()
        time.sleep(2)

def workers():
    now = int(time.time())
    pulse = read('/control/pulse').split()
    alive = len(pulse) == 6 and max(started, now - 14) <= int(pulse[0]) <= now
    ready = max(started, now - 14) <= int(read('/reports/heartbeat') or '0') <= now
    result = read('/reports/result').split()
    last = read('/control/latest').split()
    pending = read('/control/action').split()
    busy = pending[0] if pending and int(pending[2]) >= now else ''
    checked = None
    if len(result) == 7:
        checked = dict(id=result[0], ok=result[1] == 'OK', count=int(result[2]), digest=result[3],
                       uuid=result[4], ts=int(result[5]), token=result[6])
    archive = None
    if len(last) in (6, 8):
        archive = dict(id=last[0], uuid=last[1], count=int(last[2]), digest=last[3], sha=last[4], stamp=int(last[5]))
        if len(last) == 8:
            archive.update(duration_ms=int(last[6]), bytes=int(last[7]))
    return dict(now=now, started=started, source=alive, db=alive and pulse[1]=='1',
                paused=alive and pulse[2]=='1', next=int(pulse[3]) if alive else 0,
                interval=int(pulse[4]) if alive else 300, restore=ready, result=checked,
                latest=archive, busy=busy, verifying=bool(read('/reports/progress')) and ready)

def poll():
    previous = None
    previous_alert = None
    previous_result = None
    skipped = read("/control/skipped")
    while True:
        w = workers()
        limit = 8 if w['paused'] else w['interval'] + 30
        try:
            proc = sp.run(['bash','/app/bin/check.sh'], env=dict(os.environ, MAX_AGE=str(limit)),
                          capture_output=True, timeout=5, text=True)
            out = proc.stdout.strip()
        except sp.TimeoutExpired:
            out = 'ALERT SNMP_UNREACHABLE'
        with lock:
            metric = None
            if 'SNMP GET' in out and 'INVALID_STATUS' not in out:
                fields = dict(re.findall(r'(\w+)=([A-Z_]+|\d+)', out.splitlines()[0]))
                metric = {k:int(v) if v.isdigit() else v for k,v in fields.items()}
            alert = ('unreachable' if 'SNMP_UNREACHABLE' in out else
                     'invalid' if not metric or 'CLOCK_SKEW' in out else
                     'failure' if not metric['ok'] else
                     'late' if 'DEADLINE_MISSED' in out else '')
            state.update(snmp='up' if metric else 'down', metric=metric, raw=out, limit=limit,
                         sampled=int(time.time()), alert=alert)
            w = workers()
            last = w['latest']
            current_skip = read('/control/skipped')
            if current_skip != skipped:
                skipped = current_skip
                event('demo','Плановый запуск пропущен','Расписание приостановлено','warn')
            if alert != previous_alert and (metric or previous is not None or w['now'] - started > 30):
                if alert == 'late':
                    event('snmp','Превышен срок копирования',f'Порог {limit} с · DEADLINE_MISSED','warn')
                if alert == 'unreachable':
                    event('snmp','SNMP не отвечает','SNMP_UNREACHABLE','bad')
                if previous_alert is None and metric:
                    event('snmp','Опрос SNMP запущен','Получены статус и время копирования')
                if previous_alert == 'unreachable' and metric:
                    event('snmp','Связь по SNMP восстановлена','GET · UDP 11161')
                previous_alert = alert
            if metric:
                if not metric['ok'] and previous != metric:
                    event('backup','Сбой копирования',f"{metric['reason']} · код {metric['code']}",'bad')
                    previous = metric
                elif metric['ok']:
                    previous = metric
            # Keep archive metadata separate from SNMP health, even during a polling outage.
            if last and not any(a['id'] == last['id'] for a in data['archives']):
                entry = None
                if 'bytes' in last:
                    entry = dict(last, finished=last['stamp'])
                elif metric and metric['ok'] and metric['finished'] == last['stamp']:
                    entry = dict(**last, **metric)  # pre-upgrade metadata
                if entry:
                    data['archives'].insert(0, entry)
                    del data['archives'][200:]
                    event('backup','Создана зашифрованная копия',f"shop · {entry['duration_ms']} мс · age")
            r = w['result']
            if r and r['token'] != previous_result:
                a = next((a for a in data['archives'] if a['id']==r['id']), None)
                if a:
                    if a.get('check',{}).get('token') != r['token']:
                        a['check'] = r
                        if r['ok']:
                            event('restore','Восстановление проверено',f"{r['count']:,} строк · SHA-256 совпал".replace(',',' '))
                        else:
                            event('restore','Ошибка восстановления',r['id'],'bad')
                    previous_result = r['token']
        time.sleep(.8)

class HTTP(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass
    def send(self, code, body, mime='application/json'):
        self.send_response(code)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(body)
    def do_GET(self):
        if self.path=='/api/state':
            with lock:
                payload=json.dumps(dict(**state, **workers()), ensure_ascii=False).encode()
            return self.send(200,payload)
        name='index.html' if self.path=='/' else self.path[1:]
        mime={'index.html':'text/html; charset=utf-8','ui.js':'text/javascript','style.css':'text/css',
              'night.jpeg':'image/jpeg','alert.jpeg':'image/jpeg','console.jpeg':'image/jpeg','mark.svg':'image/svg+xml'}
        for subset in ('latin', 'cyrillic'):
            mime[f'manrope-{subset}-wght-normal.woff2'] = 'font/woff2'
        if name in mime:
            return self.send(200,(web/name).read_bytes(),mime[name])
        self.send_error(404)
    def do_POST(self):
        action=self.path.removeprefix('/api/')
        host=self.headers.get('Host','')
        if (self.headers.get('X-Nightshift')!='demo' or not re.fullmatch(r'(127\.0\.0\.1|localhost)(:\d+)?',host)
            or self.headers.get('Origin', 'http://'+host) != 'http://'+host):
            return self.send_error(403)
        if action not in actions:
            return self.send_error(400)
        with lock:
            w=workers()
            if w['busy'] or not w['source'] or (action=='verify' and not w['latest']):
                return self.send(409,b'{}')
            tmp=Path('/control/task.tmp')
            ticket=secrets.token_hex(8)
            tmp.write_text(f"{action} {ticket} {w['now']+25}\n")
            tmp.replace('/control/action')
            names={'backup':'Запрошена копия','outage':'Остановка тестовой MySQL',
                   'resume':'Возврат в штатный режим','verify':'Запрошена проверка архива',
                   'pause':'Пауза расписания после копии','silence':'Остановка SNMP'}
            event('demo',names[action],'Команда оператора','info')
        self.send(202,b'{}')

if __name__ == '__main__':
    event('demo','Монитор запущен',f"Альт {state['os']} · Net-SNMP {netversion}",'info')
    for job in (receive,poll):
        threading.Thread(target=job,daemon=True).start()
    ThreadingHTTPServer(('0.0.0.0',8787),HTTP).serve_forever()
