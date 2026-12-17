import unittest,tempfile,os
from pathlib import Path
from unittest.mock import patch
import worker as w

class Test(unittest.TestCase):
 def setUp(self):
    w.pending.clear()
    self.p=dict(key='sonarr1',title='Demo',count=1,size=10,torrents={},requests=[],library={'a':1})
    self.body=dict(action='prepare',key='sonarr1',title='Demo',count=1,size=10)
 def test_tokens(self):
    with patch.object(w,'plan',return_value=self.p) as plan,patch.object(w,'execute') as run,patch.object(w.time,'monotonic') as clock,patch('pathlib.Path.open',return_value=tempfile.TemporaryFile('w')):
        clock.return_value=0
        def start():return dict(action='confirm',key='sonarr1',token=w.process('a',self.body)['token'])
        body=start()
        with self.assertRaises(w.Conflict):w.process('b',body)
        clock.return_value=4.99
        with self.assertRaises(w.Conflict):w.process('a',body)
        body=start()
        clock.return_value=100
        with self.assertRaises(w.Conflict):w.process('a',body)
        body=start()
        clock.return_value=105
        plan.return_value=dict(self.p,size=9)
        with self.assertRaises(w.Conflict):w.process('a',body)
        run.assert_not_called()
        plan.return_value=self.p
        body=start()
        clock.return_value=110
        self.assertTrue(w.process('a',body)['done'])
        with self.assertRaises(w.Conflict):w.process('a',body)
        run.assert_called_once()
 def test_temp(self):
    with tempfile.TemporaryDirectory() as tmp:
        folder=Path(tmp)/'demo'
        folder.mkdir()
        asset=folder/'1.mkv'
        asset.write_bytes(b'1234567890')
        download=Path(tmp)/'torrent.mkv'
        os.link(asset,download)
        outside=Path(tmp)/'other.mkv'
        outside.write_bytes(b'untouched')
        h='a'*40
        p=dict(self.p,app='sonarr',endpoint='/series/1',folder=str(folder),library=w.files_under(folder),torrents={h:w.files_under(download)},requests=[(7,9,0,1)])
        calls=[]
        def mock(app,path,method='GET',form=None):
            if method=='GET':
                if app=='qb':return [{'hash':h,'content_path':str(download)}] if download.exists() else []
                if app=='sonarr':return {'path':str(folder),'title':'Demo'} if asset.exists() else None
                if app=='seerr':return None if 'seerr' in calls else {'media':{'id':9}}
            calls.append(app)
            if app=='qb':
                self.assertEqual(form,dict(hashes=h,deleteFiles='true'))
                download.unlink()
            if app=='sonarr':
                self.assertEqual(path,'/series/1?deleteFiles=true')
                asset.unlink()
            if app=='seerr':self.assertEqual(path,'/request/7')
        with patch.object(w,'api',side_effect=mock):w.execute(p)
        self.assertEqual(calls,['qb','sonarr','seerr'])
        self.assertEqual(outside.read_bytes(),b'untouched')
        asset.symlink_to(outside)
        with self.assertRaises(w.Conflict):w.files_under(folder)

if __name__=='__main__':unittest.main()
