import json,time,sys
from pathlib import Path
data=dict(total=1000000000000,free=170000000000,at=int(time.time()),items=[])
for i in range(10):
 data['items'].append(dict(key=str(i),title='Un viaje de invierno '+str(i),year=2020+i,series=i%2==1,size=10**9*(i+1),quality=['1080p'],files=1,missing=0,jelly=1,requests=1,shared=1,torrents=1,linked=1,art=None,added=0,es={},zh={}))
Path(sys.argv[1]).write_text(json.dumps(data))
