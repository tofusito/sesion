import hashlib,tempfile,unittest
from pathlib import Path
import scan

class Subtitles(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory();self.addCleanup(tmp.cleanup)
        self.video=Path(tmp.name)/'A Film.mkv'
    def add(self,suffix,text='x'):
        p=self.video.with_name('A Film'+suffix);p.write_text(text);return p
    def found(self,streams=(),checks={}):return sorted(scan.tracks(self.video,streams,checks))

    def test_embedded(self):
        rows=[('spa','Spanish (Latin America)',0),('spa','Castellano',0),('spa','Español',0),('chi','中文',0),('spa','Forced',0),('spa',None,1),('eng','Spain',0)]
        self.assertEqual(self.found(rows),[('es','castilian','embedded'),('es','latin','embedded'),('es','other','embedded'),('zh','other','embedded')])
    def test_check_belongs_to_the_exact_text(self):
        p=self.add('.es.hi.srt');check={str(p):dict(sha256=hashlib.sha256(b'x').hexdigest(),aligned=True,variant='castilian')}
        self.assertEqual(self.found(checks=check),[('es','castilian','checked')])
        p.write_text('changed')
        self.assertEqual(self.found(checks=check),[('es','other','unchecked')])
    def test_ignored_files(self):
        for s in ('.es.forced.srt','.en.srt','.srt','.zh.nfo',' 2.es.srt'):self.add(s)
        self.assertEqual(self.found(),[])
    def test_best(self):
        f=lambda *o:scan.best([('es',*x) for x in o],'es')
        self.assertEqual(f(('latin','checked'),('castilian','embedded')),('castilian','embedded'))
        self.assertEqual(f(('castilian','off'),('latin','embedded')),('latin','embedded'))
        self.assertIsNone(scan.best([],'zh'))
    def test_stamp(self):
        self.assertEqual(scan.stamp('1970-01-02 00:00:00Z'),86400);self.assertEqual(scan.stamp('1970-01-02 00:00:00.5'),86400);self.assertEqual(scan.stamp(None),0)

if __name__=='__main__':unittest.main()
