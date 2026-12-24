"""No delivered file may hold a folder path of the build machine. Run it where the files were built. usage: python check_paths.py [more words to search for]"""
import os,sys,io,zstandard
R=os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..')); words=[w.encode() for w in('/'.join(R.split(os.sep)[-2:])+'/',os.path.expanduser('~')+'/',os.environ.get('DRAGON_WORK') or R,*sys.argv[1:])]; bad=0
for d,_,fs in os.walk(R):
    if os.path.basename(d) in('__pycache__','.work'): continue
    for f in fs:
        b=open(os.path.join(d,f),'rb').read()
        if b[:4]==b'\x28\xb5\x2f\xfd': b=zstandard.ZstdDecompressor().stream_reader(io.BytesIO(b),read_across_frames=True).read()      # a compressed .blend
        n=sum(b.count(w) for w in words)
        if n: bad+=1; print('FAIL',os.path.relpath(os.path.join(d,f),R),n)
print('FAIL' if bad else 'PASS','files with a path of this machine:',bad); sys.exit(bool(bad))
