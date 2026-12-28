import base64, hashlib, json, os, re, sqlite3, time, sys, shutil
from datetime import datetime, timezone
from pathlib import Path
from contextlib import closing, ExitStack
from collections import defaultdict

LANGUAGES={'es':'es','spa':'es','zh':'zh','chi':'zh','zho':'zh'}
VARIANTS=(('latin',re.compile(r'latin|latam|m[eé]xic|419',re.I)),('castilian',re.compile(r'castell|castil|spain|espa[nñ]a|europe',re.I)))
PARTIAL=re.compile(r'forced|forzad|comment|comentar|signs|songs',re.I)

def ledger():
    """Optional alignment checks written by a subtitle tool, keyed by subtitle path."""
    try:data=json.loads(Path('/subs/subtitulos.json').read_text())
    except FileNotFoundError:return {}
    return data if isinstance(data,dict) else {}

def tracks(path,streams,checks):
    """Every full Spanish or Chinese subtitle of one video: (language, variant, state)."""
    for language,title,forced in streams:
        language=LANGUAGES.get((language or '').lower())
        if language and not forced and not PARTIAL.search(title or ''):
            variant=next((name for name,rule in VARIANTS if rule.search(title or '')),'other')
            yield language,variant if language=='es' else 'other','embedded'
    for file in path.parent.iterdir():
        if not file.name.startswith(path.stem+'.') or file.suffix not in ('.srt','.ass','.ssa') or not file.is_file():continue
        tags=file.name[len(path.stem)+1:].lower().split('.')[:-1]
        language=LANGUAGES.get(tags[0]) if tags else None
        if not language or 'forced' in tags:continue
        check=checks.get(str(file))
        # A check only counts for the exact text it was made on.
        if not isinstance(check,dict) or check.get('sha256')!=hashlib.sha256(file.read_bytes()).hexdigest():check={}
        variant=check.get('variant')
        state={True:'checked',False:'off'}.get(check.get('aligned'),'unchecked')
        yield language,variant if language=='es' and variant in ('castilian','latin') else 'other',state

def best(found,language):
    """The track a viewer would pick: in time first, then Castilian, then the surest check."""
    options=[(variant,state) for l,variant,state in found if l==language]
    return max(options,key=lambda o:(o[1]!='off',('latin','other','castilian').index(o[0]),('off','unchecked','embedded','checked').index(o[1])),default=None)

def stamp(text):
    try:value=datetime.fromisoformat(str(text).replace('Z','+00:00'))
    except ValueError:return 0
    return int((value if value.tzinfo else value.replace(tzinfo=timezone.utc)).timestamp())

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
    checks=ledger()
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
        'radarr':"""select m.Id,t.Title,t.Year,m.Path,f.RelativePath,t.TmdbId,null,f.Quality,f.DateAdded
          from Movies m join MovieMetadata t on t.Id=m.MovieMetadataId join MovieFiles f on f.MovieId=m.Id""",
        'sonarr':"""select s.Id,s.Title,substr(s.FirstAired,1,4),s.Path,f.RelativePath,s.TmdbId,s.TvdbId,f.Quality,f.DateAdded
          from Series s join EpisodeFiles f on f.SeriesId=s.Id"""}
        for app,sql in queries.items():
            series=app=='sonarr'
            con=db(f'/{app}/{app}.db')
            field='SeriesId' if series else 'MovieId'
            for i,title,year,folder,relative,tmdb,tvdb,quality,added in con.execute(sql):
                key=app+str(i)
                if key not in items:
                    poster=Path('/'+app)/'MediaCover'/str(i)/'poster-250.jpg'
                    art=base64.b64encode(poster.read_bytes()).decode() if poster.is_file() and not poster.is_symlink() else None
                    ids={r[0].lower() for r in con.execute(f'select DownloadId from History where {field}=? and DownloadId is not null',(i,))}
                    count=requests.execute("""select count(*) from media_request r join media m on m.id=r.mediaId
                        where m.mediaType=? and ((m.tmdbId=? and m.tmdbId>0) or (m.tvdbId=? and m.tvdbId>0))""",
                        ('tv' if series else 'movie',tmdb,tvdb)).fetchone()[0]
                    items[key]=dict(key=key,title=title,year=year,series=series,art=art,size=0,files=0,shared=0,
                        requests=count,torrents=len(ids&torrents),linked=0,jelly=0,missing=0,quality=[],added=0,es=defaultdict(int),zh=defaultdict(int))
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
                item['added']=max(item['added'],stamp(added))
                entry=jelly.execute('select Id from BaseItems where Path=?',(str(path),)).fetchone()
                item['jelly']+=int(bool(entry))
                streams=jelly.execute('select Language,Title,IsForced from MediaStreamInfos where ItemId=? and StreamType=2 and IsExternal=0',entry).fetchall() if entry else []
                found=list(tracks(path,streams,checks))
                for language in ('es','zh'):
                    for part in best(found,language) or ():item[language][part]+=1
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
