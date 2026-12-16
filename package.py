"""Create a self-contained offline ZIP from the committed sources and built Docker image."""
import gzip
from pathlib import Path
import shutil
import subprocess as sp
import tempfile
import zipfile

root = Path(__file__).resolve().parent
output = root.parent / 'NightShift-offline.zip'
with tempfile.TemporaryDirectory() as work:
    package = Path(work) / 'NightShift.zip'
    sp.run(['git', 'archive', '--format=zip', '--prefix=NightShift/', '-o', str(package), 'HEAD'],
           check=True, cwd=root)
    with zipfile.ZipFile(package, 'a') as z:
        with sp.Popen(['docker','image','save','nightshift-alt:1.0'],stdout=sp.PIPE) as docker:
            with z.open('NightShift/nightshift-image.tar.gz','w') as stream:
                with gzip.GzipFile(fileobj=stream,mode='wb',compresslevel=2,mtime=0) as compressed:
                    shutil.copyfileobj(docker.stdout,compressed,1024*1024)
            if docker.wait():
                raise SystemExit('Build the monitor image first.')
    with zipfile.ZipFile(package) as z:
        if z.testzip() is not None:
            raise SystemExit('ZIP integrity check failed.')
    shutil.copyfile(package,output)
print(output)
