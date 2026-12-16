"""Start a new temporary Compose project, test the template and clean it up."""
from pathlib import Path
import os
import secrets
import subprocess as sp

root = Path(__file__).resolve().parents[2]
project = 'nightshift-ztest-' + secrets.token_hex(6)
env = dict(os.environ, TEST_DB_PASSWORD=secrets.token_hex(24), NIGHT_PORT='0')
cmd = ['docker','compose','-p',project,'-f','compose.yaml','-f','integrations/zabbix/test.yaml']

def compose(*args):
    sp.run([*cmd,*args], cwd=root, env=env, check=True)

try:
    compose('up','-d','--no-build')
    compose('exec','-T','monitor','python3','/app/live/ready.py')
    compose('run','--rm','--no-deps','zcheck')
finally:
    # Only the randomly named disposable project above, never the main demo.
    compose('down','--volumes')
