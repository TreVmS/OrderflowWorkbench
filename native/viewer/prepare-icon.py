"""Create the original neutral 32x32 plot mark required by the local WebView build. No vendor images used."""
import pathlib,struct,zlib
p=pathlib.Path(__file__).resolve().parent/'icons'/'icon.png'
p.parent.mkdir(exist_ok=True)
def chunk(tag,b):return struct.pack('>I',len(b))+tag+b+struct.pack('>I',zlib.crc32(tag+b)&0xffffffff)
scan=b''.join(b'\x00'+b''.join(bytes((124,215,193,255)) if (6<=x<=25 and (y==24 or y==23-(x-6)//2 or (x in (9,15,21) and 24-(x-2)//2<=y<=24))) else bytes((14,27,41,255)) for x in range(32)) for y in range(32))
data=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',32,32,8,6,0,0,0))+chunk(b'IDAT',zlib.compress(scan))+chunk(b'IEND',b'')
if p.exists() and p.read_bytes()!=data:raise SystemExit('Existing icon differs; not overwritten.')
if not p.exists():p.write_bytes(data)
