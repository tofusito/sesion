"""Serve a separate, fictional snapshot on loopback only."""
import secrets, base64, json, time, shutil
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from tempfile import TemporaryDirectory
from functools import partial

GB=10**9
# title, size in GB, year, quality, series
library=[('ORBITA',93,2025,'2160p'),('MAREA',71,2024,'2160p'),('UMBRAL',62,2023,'2160p'),('POLAR',54,2021,'1080p'),
    ('ARENA',47,2022,'2160p'),('ECO',41,2019,'1080p'),('LUMEN',36,2024,'1080p'),('SIERRA',31,2018,'1080p'),
    ('NADIR',27,2020,'1080p'),('BRUMA',22,2017,'1080p'),('CENIT',16,2023,'720p'),('DELTA',11,2016,'720p'),
    ('FARO',34,2024,'1080p'),('NIEBLA',19,2022,'1080p'),('VEGA',9,2021,'720p')]
# Subtitles per file as (variant, state): in time, inside the video, not checked or out of time.
SPANISH={'ORBITA':('latin','embedded'),'POLAR':('latin','checked'),'ECO':None,'BRUMA':('other','unchecked'),'NIEBLA':('castilian','embedded')}
CHINESE={'UMBRAL':None,'ARENA':('other','embedded'),'LUMEN':('other','off'),'BRUMA':('other','unchecked'),'VEGA':None}
SERIES={'FARO','NIEBLA','VEGA'}
CSP="default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
removed=set()
pending={}  # The real worker keeps one token per user, and there is one demo user.

def catalog():
    items=[]
    for i,(name,gb,year,quality) in enumerate(library):
        series=name in SERIES
        n=8 if series else 1
        def subs(track,n=n):return {part:n for part in track or ()}
        items.append(dict(key=str(i),title=name.capitalize(),series=series,year=year,quality=[quality],
            size=gb*GB,files=n,art=base64.b64encode(Path('demo',name+'.jpg').read_bytes()).decode(),
            linked=n,shared=n,jelly=0 if name=='ORBITA' else n,requests=1,torrents=1,missing=int(name=='SIERRA'),
            added=int(time.time())-86400*(i*i*3+(i>0)),es=subs(SPANISH.get(name,('castilian','checked'))),
            zh=subs(CHINESE.get(name,('other','checked')),n-2 if name=='FARO' else n)))
    free=1127*GB+sum(x['size'] for x in items if x['key'] in removed)
    return dict(demo=True,cleanup=True,at=int(time.time()),total=1968*GB,free=free,
                items=[x for x in items if x['key'] not in removed])

class Demo(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass

    def end_headers(self):
        self.send_header('Content-Security-Policy',CSP)
        super().end_headers()

    def reply(self,data):
        body=json.dumps(data).encode()
        self.send_response(200)
        self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if self.path!='/action' or self.headers.get('X-Sesion')!='1':
            return self.send_error(403)
        body=json.loads(self.rfile.read(min(4096,int(self.headers['Content-Length']))))
        key=body['key']
        result={'error':'conflict'}
        if key in {str(i) for i in range(len(library))}-removed:
            if body['action']=='prepare':
                token=secrets.token_hex(16)
                pending.clear()
                pending[key]=(token,time.monotonic())
                result=dict(token=token,torrents=1,requests=1,extras=2 if library[int(key)][0]=='MAREA' else 0)
            elif body['action']=='confirm' and key in pending:
                token,start=pending.pop(key)
                if body.get('token')==token and 5<=time.monotonic()-start<=90:
                    removed.add(key)
                    result=dict(done=True)
        self.reply(result)

    def do_GET(self):
        if self.path!='/catalog.json':
            return super().do_GET()
        self.reply(catalog())

if __name__=='__main__':
    with TemporaryDirectory() as site:
        shutil.copytree('dist',site,dirs_exist_ok=True)
        print('Demo: http://127.0.0.1:8798',flush=True)
        ThreadingHTTPServer(('127.0.0.1',8798),partial(Demo,directory=site)).serve_forever()
