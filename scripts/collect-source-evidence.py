"""Record fetched publication identities/hashes and verify additional PDF links."""
import json, re, hashlib, urllib.request
from pathlib import Path
from html.parser import HTMLParser
from concurrent.futures import ThreadPoolExecutor
ROOT=Path(__file__).resolve().parents[1]
class Page(HTMLParser):
 def __init__(self): super().__init__(); self.pdf=None; self.number=None; self.capture=False; self.canonical=None; self.dates={}; self.codes=[]; self.code=False
 def handle_starttag(self,tag,attrs):
  a=dict(attrs)
  if tag=='link' and a.get('rel')=='canonical': self.canonical=a.get('href')
  if tag=='time' and a.get('itemprop') in ['filingDate','priorityDate','publicationDate'] and a.get('datetime'): self.dates.setdefault(a['itemprop'],a['datetime'])
  if tag=='span' and a.get('itemprop')=='Code': self.code=True
  if tag=='meta' and a.get('name')=='citation_pdf_url': self.pdf=a.get('content')
  if tag=='dd' and a.get('itemprop')=='publicationNumber': self.capture=True
 def handle_endtag(self,tag):
  if tag=='dd': self.capture=False
  if tag=='span': self.code=False
 def handle_data(self,s):
  if self.capture and s.strip(): self.number=s.strip()
  if self.code and s.strip(): self.codes.append(s.strip())

def verify(job):
 id,url=job
 if not url or not url.startswith('https://'): return None
 try:
  req=urllib.request.Request(url,method='HEAD')
  with urllib.request.urlopen(req,timeout=20) as response:
   if response.status==200 and 'pdf' in response.headers.get('Content-Type','').lower(): return (id,url)
 except Exception: return None

catalog=json.loads((ROOT/'backend/data/catalog.json').read_text()); records=[]; jobs=[]
for doc in catalog['documents']:
 candidates=list((ROOT/'.work').glob('*/'+doc['id']+'.html'))
 for p in candidates:
  raw=p.read_bytes(); page=Page();page.feed(raw.decode('utf-8',errors='replace'))
  if page.number!=doc['id']: continue
  record={'id':doc['id'],'publicationNumber':page.number,'source':page.canonical or doc['source'],'dates':page.dates,'classificationCodes':list(dict.fromkeys(page.codes)),'retrieved':'2026-12-10','htmlSha256':hashlib.sha256(raw).hexdigest(),'bytes':len(raw)}
  records.append(record)
  if page.pdf and not doc.get('pdf'): jobs.append((doc['id'],page.pdf))
  break
with ThreadPoolExecutor(max_workers=6) as ex: results=list(ex.map(verify,jobs))
pdfs={id:url for row in results if row for id,url in [row]}
output={'reviewed':'2026-12-10','note':'Хеши полученных HTML с совпавшим основным номером. Не доказывают полноту или истинность содержимого. PDF дополнительно проверены HTTP HEAD.','records':records,'verifiedAdditionalPdfs':pdfs}
(ROOT/'backend/data/source-evidence.json').write_text(json.dumps(output,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'identities':len(records),'additionalPdfs':len(pdfs)},ensure_ascii=False))
