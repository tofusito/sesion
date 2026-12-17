import base64, json, os, sqlite3, time, sys, shutil
from pathlib import Path
from contextlib import closing, ExitStack
from collections import defaultdict

def scan():
    media=Path('/data/MediaServer')
    if not all((media/d).is_dir() for d in ('Movies','Series')):
        raise RuntimeError('mount')
    downloads=defaultdict(int)
    for folder in ('Movies','Series'):
        root=Path('/data/Downloads')/folder
        if not root.is_dir():raise RuntimeError('downloads')
        for directory,_,files in os.walk(root,onerror=fail):
            for name in files:
                s=(Path(directory)/name).lstat()
                downloads[s.st_dev,s.st_ino]+=1
    torrents={p.stem.lower() for p in Path('/bt').iterdir() if p.suffix=='.fastresume'}
    items={}
    with ExitStack() as stack:
        def db(path):
            con=stack.enter_context(closing(sqlite3.connect('file:'+path+'?mode=ro',uri=True)))
            con.execute('pragma query_only=ON')
            con.execute('begin')
            return con
        requests=db('/requests/db.sqlite3')
        jelly=db('/jf/jellyfin.db')
        queries={
        'radarr':"""select m.Id,t.Title,t.Year,m.Path,f.RelativePath,t.TmdbId,null,f.Quality
          from Movies m join MovieMetadata t on t.Id=m.MovieMetadataId join MovieFiles f on f.MovieId=m.Id""",
        'sonarr':"""select s.Id,s.Title,substr(s.FirstAired,1,4),s.Path,f.RelativePath,s.TmdbId,s.TvdbId,f.Quality
          from Series s join EpisodeFiles f on f.SeriesId=s.Id"""}
        for app,sql in queries.items():
            series=app=='sonarr'
            con=db(f'/{app}/{app}.db')
            field='SeriesId' if series else 'MovieId'
            for i,title,year,folder,relative,tmdb,tvdb,quality in con.execute(sql):
                key=app+str(i)
                if key not in items:
                    poster=Path('/'+app)/'MediaCover'/str(i)/'poster-250.jpg'
                    art=base64.b64encode(poster.read_bytes()).decode() if poster.is_file() and not poster.is_symlink() else None
                    ids={r[0].lower() for r in con.execute(f'select DownloadId from History where {field}=? and DownloadId is not null',(i,))}
                    count=requests.execute("""select count(*) from media_request r join media m on m.id=r.mediaId
                        where m.mediaType=? and ((m.tmdbId=? and m.tmdbId>0) or (m.tvdbId=? and m.tvdbId>0))""",
                        ('tv' if series else 'movie',tmdb,tvdb)).fetchone()[0]
                    items[key]=dict(key=key,title=title,year=year,series=series,art=art,size=0,files=0,shared=0,
                        requests=count,torrents=len(ids&torrents),linked=0,jelly=0,missing=0,quality=[])
                item=items[key]
                path=Path(folder)/relative
                root=media/('Series' if series else 'Movies')
                if not path.is_relative_to(root) or path.resolve()!=path or not path.is_file():
                    item['missing']+=1
                    continue
                stat=path.stat()
                item['size']+=stat.st_size
                item['files']+=1
                item['shared']+=int(stat.st_nlink>1)
                item['linked']+=int(downloads[stat.st_dev,stat.st_ino]>0)
                item['jelly']+=int(bool(jelly.execute('select 1 from BaseItems where Path=?',(str(path),)).fetchone()))
                q=json.loads(quality).get('quality')
                if isinstance(q,dict) and q.get('resolution'):
                    item['quality'].append(str(q['resolution'])+'p')
    for item in items.values():item['quality']=sorted(set(item['quality']))
    disk=shutil.disk_usage(media)
    return dict(cleanup=os.getenv('ALLOW_DELETE')=='true',items=list(items.values()),total=disk.total,free=disk.free,at=int(time.time()))

def fail(error):raise error

def revision():
    try:return Path('/ipc/refresh').stat().st_mtime_ns
    except OSError:return 0

if __name__=='__main__':
    while True:
        try:
            before=revision()
            result=scan()
            if '--check' in sys.argv:
                print({k:sum(x[k] for x in result['items']) for k in ('files','missing','linked','jelly','torrents','requests')},len(result['items']))
                break
            tmp=Path('/out/stage')
            tmp.write_text(json.dumps(result))
            tmp.replace('/out/catalog.json')
        except Exception as e:
            if '--check' in sys.argv:raise
            print('scan failed',type(e).__name__,flush=True)
            time.sleep(10)
        else:
            for _ in range(360):
                if revision()!=before:break
                time.sleep(.5)
