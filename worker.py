"""Private Unix-socket worker. Only provider APIs can change the library."""
import hashlib, http.client, json, os, re, secrets, socketserver, sqlite3, sys, time
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlencode
from xml.etree import ElementTree

class Conflict(Exception): pass

def require(condition):
    if not condition: raise Conflict()

def api(app, path, method='GET', form=None):
    if app=='qb':
        host,port,prefix,headers='127.0.0.1',int(os.getenv('QB_PORT','8080')),'/api/v2',{}
    elif app=='seerr':
        key=json.loads(Path('/auth/settings.json').read_text())['main']['apiKey']
        host,port,prefix,headers=os.getenv('SEERR_HOST','seerr'),5055,'/api/v1',{'X-Api-Key':key}
    else:
        require(app in ('sonarr','radarr'))
        key=ElementTree.parse('/auth/'+app+'.xml').findtext('ApiKey')
        host,port,prefix,headers=os.getenv(app.upper()+'_HOST',app),8989 if app=='sonarr' else 7878,'/api/v3',{'X-Api-Key':key}
    conn=http.client.HTTPConnection(host,port,timeout=10)
    if form: headers['Content-Type']='application/x-www-form-urlencoded'
    try:
        conn.request(method,prefix+path,urlencode(form) if form else None,headers)
        res=conn.getresponse()
        if res.status==404 and method=='GET' and re.fullmatch(r'/(movie|series|request)/[0-9]+',path):return None
        if res.status not in (200,201,202,204):raise RuntimeError(app)
        if method=='GET':return json.loads(res.read())
    finally:conn.close()

def fingerprint(p):
    require(p.is_file() and p.resolve()==p)
    s=p.stat()
    return s.st_dev,s.st_ino,s.st_size,s.st_mtime_ns,s.st_nlink

def files_under(folder):
    require(folder.resolve()==folder)
    if folder.is_file():return {str(folder):fingerprint(folder)}
    require(folder.is_dir())
    result={}
    for p in folder.iterdir():
        require(not p.is_symlink())
        result.update(files_under(p))
    return result

def requests_for(tv,item):
    tmdb=item.get('tmdbId') or 0
    tvdb=item.get('tvdbId') or 0 if tv else 0
    require(tmdb or tvdb)
    db=sqlite3.connect('file:/requests/db.sqlite3?mode=ro',uri=True)
    try:
        rows=db.execute("""select r.id,m.id,m.tmdbId,m.tvdbId from media_request r join media m on r.mediaId=m.id
          where m.mediaType=? and ((m.tmdbId=? and m.tmdbId>0) or (m.tvdbId=? and m.tvdbId>0)) order by r.id""",
          ('tv' if tv else 'movie',tmdb,tvdb)).fetchall()
    finally:db.close()
    for rid,mid,m,t in rows:
        require(not (tmdb and m and tmdb!=m) and not (tvdb and t and tvdb!=t))
        require(api('seerr',f'/request/{rid}')['media']['id']==mid)
    return rows

def plan(key):
    app,num=re.fullmatch(r'(radarr|sonarr)([1-9][0-9]{0,8})',key).groups()
    tv=app=='sonarr'
    kind='series' if tv else 'movie'
    endpoint=f'/{kind}/{num}'
    item=api(app,endpoint)
    require(item and item['id']==int(num))
    sub='Series' if tv else 'Movies'
    root=Path('/data/MediaServer')/sub
    folder=Path(item['path'])
    require(folder.parent==root and folder.resolve()==folder and folder.is_dir())
    for sibling in api(app,'/'+kind):
        if sibling['id']!=int(num):
            other=Path(sibling['path']).resolve()
            require(not (other.is_relative_to(folder) or folder.is_relative_to(other)))
    library=files_under(folder)
    query=kind+'Id='+num
    records=api(app,('/episodefile?' if tv else '/moviefile?')+query)
    paths={f['path'] for f in records}
    require(paths and paths<=library.keys())
    suffixes={'.nfo','.srt','.ass','.ssa','.sub','.idx','.vtt','.jpg','.png','.webp','.jpeg','.smi'}
    require(all(Path(p).suffix.lower() in suffixes for p in library.keys()-paths))
    inodes={library[p][:2] for p in paths}
    events=api(app,'/history/'+kind+'?'+query)
    history={str(h.get('downloadId')).lower() for h in events}
    torrents={}
    all_t=api('qb','/torrents/info')
    base=Path('/data/Downloads')/sub
    for t in all_t:
        h=t['hash'].lower()
        content=Path(t['content_path'])
        if content.parent!=base:
            require(h not in history)
            continue
        data=files_under(content)
        matched={p for p,v in data.items() if v[:2] in inodes}
        if not matched and h not in history:continue
        if not matched:
            # Previous single-file import, corroborated by the grab and import events.
            relevant=[e for e in events if str(e.get('downloadId')).lower()==h]
            require(tv and len(data)==1 and content.is_file() and any(e.get('data',{}).get('droppedPath')==str(content) for e in relevant))
            require(all(e['seriesId']==int(num) and e['sourceTitle']==t['name'] for e in relevant))
            require({'grabbed','downloadFolderImported'}<={e['eventType'] for e in relevant})
            require(len({e['episodeId'] for e in relevant})==1)
        require(t['category']==app and re.fullmatch('[a-f0-9]{40,64}',h) and t['progress']==1)
        require(all(Path(p).suffix.lower() in suffixes for p in data.keys()-matched) or not matched)
        require(all(v[4]==(2 if p in matched else 1) for p,v in data.items()))
        require(all(t2['hash']==t['hash'] or not (Path(t2['content_path']).is_relative_to(content) or content.is_relative_to(Path(t2['content_path']))) for t2 in all_t))
        torrent_files=api('qb','/torrents/files?hash='+h)
        require({str(Path(t['save_path'])/f['name']) for f in torrent_files}==data.keys())
        torrents[h]=data
    covered={v[:2] for data in torrents.values() for v in data.values()}
    require(all(v[4]==1 or (v[4]==2 and v[:2] in covered) for v in library.values()))
    return dict(key=key,title=item['title'],app=app,endpoint=endpoint,folder=str(folder),library=library,
                count=len(paths),size=sum(library[p][2] for p in paths),torrents=torrents,requests=requests_for(tv,item))

def execute(p):
    for h,data in p['torrents'].items():
        require(all(fingerprint(Path(k))==v for k,v in data.items()))
        current=api('qb','/torrents/info?hashes='+h)
        require(len(current)==1 and current[0]['hash']==h and files_under(Path(current[0]['content_path']))==data)
        api('qb','/torrents/delete','POST',{'hashes':h,'deleteFiles':'true'})
        for _ in range(25):
            if not api('qb','/torrents/info?hashes='+h) and not any(Path(k).exists() for k in data):break
            time.sleep(.2)
        else:raise Conflict()
    now=files_under(Path(p['folder']))
    require(now.keys()==p['library'].keys() and all(v[:4]==p['library'][k][:4] and v[4]==1 for k,v in now.items()))
    app,path=p['app'],p['endpoint']
    live=api(app,path)
    require(live and live['path']==p['folder'] and live['title']==p['title'])
    api(app,path+'?deleteFiles=true','DELETE')
    for _ in range(25):
        if api(app,path) is None and not any(Path(k).exists() for k in now):break
        time.sleep(.2)
    else:raise Conflict()
    for rid,mid,_,_ in p['requests']:
        route=f'/request/{rid}'
        request=api('seerr',route)
        if request is not None:
            require(request['media']['id']==mid)
            api('seerr',route,'DELETE')
            require(api('seerr',route) is None)

pending={}
def process(user,body):
    require(user and isinstance(user,str))
    now=time.monotonic()
    for k in list(pending):
        if now-pending[k][0]>90:del pending[k]
    if body['action']=='prepare':
        pending.pop(user,None)
        p=plan(body['key'])
        require((body['title'],body['count'],body['size'])==(p['title'],p['count'],p['size']))
        token=secrets.token_urlsafe(32)
        pending[user]=(time.monotonic(),token,p)
        return dict(token=token,torrents=len(p['torrents']),requests=len(p['requests']),extras=len(p['library'])-p['count'])
    require(body['action']=='confirm' and user in pending)
    start,token,p=pending[user]
    require(secrets.compare_digest(token,body['token']) and p['key']==body['key'])
    del pending[user]
    require(5<=now-start<=90 and plan(p['key'])==p)
    log=Path('/state/jobs')
    with log.open('a') as f:
        def record(status):
            f.write(json.dumps([int(time.time()),hashlib.sha256(user.encode()).hexdigest(),p['key'],list(p['torrents']),p['requests'],status])+'\n')
            f.flush()
            os.fsync(f.fileno())
        record('started')
        try:execute(p)
        except Exception:
            record('incomplete')
            return {'error':'partial'}
        record('done')
    return {'done':True}

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def do_POST(self):
        try:
            n=int(self.headers['Content-Length'])
            require(0<n<=4096)
            data=json.loads(self.rfile.read(n))
            result=process(data['user'],data['body'])
        except Conflict:result={'error':'conflict'}
        except Exception as e:
            print(type(e).__name__,flush=True)
            result={'error':'unavailable'}
        if result.get('done') or result.get('error')=='partial':
            try:Path('/ipc/refresh').touch()
            except OSError:print('refresh signal failed',flush=True)
        self.send_response(200)
        self.end_headers()
        self.wfile.write(json.dumps(result).encode())

if __name__=='__main__':
    if '--check' in sys.argv:
        for x in json.loads(Path('/out/catalog.json').read_text())['items']:
            try:
                p=plan(x['key'])
                print(x['key'],p['count'],len(p['torrents']),len(p['requests']),p['title']==x['title'])
            except Exception as e:
                import traceback
                print(x['key'],type(e).__name__,traceback.extract_tb(e.__traceback__)[-2].lineno)
        sys.exit()
    sock=Path('/ipc/action.sock')
    sock.unlink(missing_ok=True)
    with socketserver.UnixStreamServer(str(sock),Handler) as server:
        sock.chmod(0o660)
        server.serve_forever()
