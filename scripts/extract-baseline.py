"""Read PDF coordinates; never generate a rota sequence. Requires pdfplumber."""
import calendar, hashlib, json
from pathlib import Path
import pdfplumber
root=Path(__file__).resolve().parents[1]
source=root/'src/data/baseline/2027/source.pdf'
p=pdfplumber.open(source).pages[0]
words=p.extract_words()
months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
days=[]; cells=[]
for month,label in enumerate(months,1):
    y=next(w['top'] for w in words if w['text']==label)
    row=lambda lo,hi: sorted([w for w in words if y+lo<=w['top']<y+hi and w['x0']>72],key=lambda w:w['x0'])
    dates=row(-1,2); teams=row(33,38); primary=row(49,54); secondary=row(66,72)
    assert len(dates)==len(teams)==calendar.monthrange(2027,month)[1]
    assert len(primary)==len(secondary)
    for d,t in zip(dates,teams):
        assert t['text'] in ['A','B','C']
        x=(d['x0']+d['x1'])/2
        holiday=any(r['non_stroking_color']==(1,0,0) and r['x0']<x<r['x1'] and y+22>r['top'] and y+22<r['bottom'] for r in p.rects)
        days.append(dict(date=f"2027-{month:02}-{int(d['text']):02}",dutyTeam=t['text'],isPublicHoliday=holiday))
    for i,(a,b) in enumerate(zip(primary,secondary)):
        x=(a['x0']+a['x1'])/2; cy=a['top']+3
        edges=[e['x0'] for e in p.edges if e['orientation']=='v' and e['top']<cy<e['bottom']]
        left=max(e for e in edges if e<x);right=min(e for e in edges if e>x)
        span=[int(d['text']) for d in dates if left<(d['x0']+d['x1'])/2<right]
        assert span
        cells.append(dict(id=f'2027-{month:02}-cell-{i+1}',month=month,startDate=f'2027-{month:02}-{min(span):02}',endDate=f'2027-{month:02}-{max(span):02}',primary=a['text'],secondary=b['text'].upper(),rawSecondary=b['text'],page=1,bounds=[round(left,2),round(a['top'],2),round(right,2),round(b['bottom'],2)]))
assert len(days)==365
assert sum(d['isPublicHoliday'] for d in days)==17
output=dict(source=dict(title='2027年消防行動組輪值假組別表',sha256=hashlib.sha256(source.read_bytes()).hexdigest(),page=1,rotaMapping='pending-confirmation'),days=days,rotaCells=cells)
(root/'src/data/baseline/2027/baseline.json').write_text(json.dumps(output,ensure_ascii=False,indent=2)+'\n')
print(f'{len(days)} daily entries; {len(cells)} raw rota cells; 17 holiday markers')
print([d['date'] for d in days if d['isPublicHoliday']])
