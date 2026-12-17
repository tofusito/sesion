"""Serve a separate, fictional snapshot on loopback only."""
import secrets, base64, json, time, shutil
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from tempfile import TemporaryDirectory
from functools import partial

titles='ORBITA MAREA UMBRAL POLAR ARENA ECO LUMEN SIERRA NADIR BRUMA CENIT DELTA'.split()
removed=set()
pending={}
def catalog():
    items=[]
    for i,name in enumerate(titles):
        series=i%3==1
        n=8 if series else 1
        items.append(dict(key=str(i),title=name.capitalize(),series=series,year=2025-i,
            quality=['2160p' if i%2==0 else '1080p'],size=(93-i*7)*10**9,files=n,
            art=base64.b64encode(Path('demo',name+'.jpg').read_bytes()).decode(),
            linked=n,shared=n,jelly=n,requests=1,torrents=1,missing=0))
    free=824*10**9+sum(x['size'] for x in items if x['key'] in removed)
    return dict(demo=True,cleanup=True,at=int(time.time()),total=2*10**12,free=free,
                items=[x for x in items if x['key'] not in removed])

class Demo(SimpleHTTPRequestHandler):
    def do_POST(self):
        if self.path!='/action' or self.headers.get('X-Sesion')!='1':
            return self.send_error(403)
        body=json.loads(self.rfile.read(min(4096,int(self.headers['Content-Length']))))
        key=body['key']
        result={'error':'conflict'}
        if key in {str(i) for i in range(len(titles))}-removed:
            if body['action']=='prepare':
                token=secrets.token_hex(16)
                pending[key]=(token,time.monotonic())
                result=dict(token=token,torrents=1,requests=1,extras=0)
            elif body['action']=='confirm' and key in pending:
                token,start=pending[key]
                if body.get('token')==token and 5<=time.monotonic()-start<=90:
                    removed.add(key)
                    result=dict(done=True)
        self.send_response(200)
        self.send_header('Content-Type','application/json')
        self.end_headers()
        self.wfile.write(json.dumps(result).encode())

    def do_GET(self):
        if self.path!='/catalog.json':
            return super().do_GET()
        body=json.dumps(catalog()).encode()
        self.send_response(200)
        self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(body)))
        self.end_headers()
        self.wfile.write(body)

if __name__=='__main__':
    with TemporaryDirectory() as site:
        shutil.copytree('dist',site,dirs_exist_ok=True)
        print('Demo: http://127.0.0.1:8798',flush=True)
        ThreadingHTTPServer(('127.0.0.1',8798),partial(Demo,directory=site)).serve_forever()
