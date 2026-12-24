import argparse
import json
import re
import unicodedata
from datetime import date, timedelta
from pathlib import Path

import openpyxl
import pdfplumber

ROOT = Path(__file__).resolve().parent
CONFIG = ROOT / 'config'


def read(path):
    return path.read_text(encoding='utf-8-sig')


def norm(s):
    return ''.join(unicodedata.normalize('NFKC', s).lower().split())


def areas(raw, pref, name, overrides):
    result = []
    city = ''
    parts = ['Wao!Club'] if name.startswith('Wao!Club') else re.split('[・·、]', raw)
    for part in parts:
        if part in overrides:
            for town in overrides[part]:
                result.append(dict(pref=pref, city=town, partial=False, note=raw))
            continue
        if m := re.match('(東京都|京都府|大阪府|..県)', part):
            pref, part, city = m[1], part[m.end():], ''
        part = re.sub('^.+?郡(?=.+[町村])', '', part)
        base = re.split('[（(]', part)[0]
        ward = None
        if m := re.match('(.+市|.+[町村](?=他?$))', base):
            city = m[1]
            base = base[m.end():]
        if pref=='東京都' and base.endswith('区'):
            city, base = base, ''
        if not base.endswith('地区') and (m := re.match('(.+?区)', base)):
            ward = m[1]
            base = base[m.end():]
        if not city or (base == part and part != '他'):
            raise ValueError((name, raw, part))
        partial = bool(base.replace('他','') or re.search('[（(]', part))
        item = dict(pref=pref, city=city, partial=partial, note=part if partial or '他' in part else '')
        if ward:
            item['ward'] = ward
        result.append(item)
    return result


def guide(path):
    overrides = json.loads(read(CONFIG/'area_overrides.json'))
    table = {k:k-0x1690 for k in range(0x46d1,0x4727)}
    media, checks = [], {}
    with pdfplumber.open(path) as pdf:
        for page in pdf.pages[1:]:
            words = [(w['x0'], w['top'], w['text'].translate(table))
                     for w in page.extract_words(x_tolerance=1,y_tolerance=2)]
            # 各段の右端「部」を基準に、左端の直営/VCまでを切り出す
            ends = sorted(set(round(x) for x,y,t in words if t=='部'))
            pref = None
            for right in ends:
                left = min(x for x,y,t in words if t in ('直営','VC') and 200<right-x<305)
                col = [(x,y,t) for x,y,t in words if left-10<x<right+10]
                def line(top, radius):
                    return [t for x,y,t in sorted(col,key=lambda w:(w[1]>top+3,w[0]))
                            if abs(y-top)<radius]
                for x,y,t in sorted(col,key=lambda w:w[1]):
                    if t=='誌':
                        head = line(y,4)
                        pref = head[0]
                        total = line(y+13,4)
                        checks[pref] = [int(head[-2]),int(total[-2].replace(',',''))]
                    if t!='部' or '総発行部数' in line(y,4):
                        continue
                    row = line(y,6)
                    rank = row.pop(0) if re.fullmatch('[A-F]',row[0]) else None
                    row.remove('部')
                    number = row.pop(0)
                    count = next(z for z in row if re.fullmatch(r'[\d,]+',z) and ',' in z)
                    row.remove(count)
                    name = ''.join(row)
                    detail = line(y+13,5)
                    kind = detail.pop(0)
                    region,sep,freq = ''.join(detail).partition('発行：')
                    if not (sep and pref and number.isdigit() and kind in ('直営','VC')):
                        raise ValueError((pref, row, number,kind, detail))
                    media.append(dict(pref=pref,name=name,rank=rank,kind=kind,
                                      copies=int(count.replace(',','')),region=region,frequency=freq,
                                      areas=areas(region,pref,name,overrides),notes=[],issues=[]))
    return media, checks


def parse_day(value, anchor, flags):
    if not value or value in ('-', '―', '未', 'なし'):
        return None
    if '//' in value or re.fullmatch(r'\d{4}',value) or value.endswith(')'):
        flags.append('崩れた表記 '+value)
        value = re.sub(r'^(\d\d)(\d\d)$', r'\1/\2', value.rstrip(')').replace('//','/'))
    try:
        month,day = map(int,value.split('/'))
        year = min(range(anchor.year-1,anchor.year+2),
                   key=lambda y: abs((date(y,month,1)+timedelta(days=day-1)-anchor).days))
        return date(year,month,day)
    except (ValueError,OverflowError):
        flags.append('存在しない日付 '+value)
        return None


def issue(values, month, anchor, label, rule, prev):
    flags = []
    raw = [v.isoformat() if isinstance(v,date) else v for v in values]
    def clean(v):
        if isinstance(v,date):
            return f'{v.month}/{v.day}'
        return norm(str(v)) if v is not None else ''
    close, start, pub = map(clean,values)
    close,sep,app = close.partition('(')
    app = app.removesuffix(')')
    c,s,p,a = [parse_day(v,anchor,flags) for v in (close,start,pub,app)]
    if c and not sep and rule and rule!='なし':
        a = c-timedelta(days=int(re.search(r'\d+',rule)[0]))
    if a and c and a>c:
        flags.append('申込締切が校了日より後')
    if c and p and c>p:
        flags.append('校了日が発行日より後')
    if c and p and abs((p-c).days)>45:
        flags.append('校了と発行の間が45日超')
    if p and str(p)==prev:
        flags.append('前号と同じ発行日')
    if s and p and abs((s-p).days)>10:
        flags.append('配布開始と発行の差が10日超')
    status = 'scheduled'
    if not any((close,start,pub,app)):
        status = 'empty'
    elif pub in ('-','―') or (not pub and close in ('-','―')):
        status = 'none'
    return dict(month=month,label=label,status=status,raw=raw,flags=flags,deadlineRule=rule,
                **{k:str(d) if d else None for k,d in zip(('deadline','close','start','publish'),(a,c,s,p))},
                missing={k:v for k,v,d in zip(('deadline','close','start','publish'),(app,close,start,pub),(a,c,s,p)) if not d and v})


def calendar(path, media, warnings):
    rules = []
    for line in read(CONFIG/'mapping.txt').splitlines():
        if '=>' in line and not line.startswith('#'):
            key,val = line.split('=>')
            targets,_,note = val.partition('?')
            rules.append((norm(key),tuple(map(norm,targets.split('|'))),note.strip()))
    rules.sort(key=lambda r:-len(r[0]))
    previous = {}
    unmatched = []
    arift = set()
    book = openpyxl.load_workbook(path,data_only=True)
    for sheet in sorted(book,key=lambda s:s.title.replace('上','1').replace('下','2')):
        if sheet.sheet_state!='visible' or not re.fullmatch(r'\d{4}[上下]',sheet.title):
            continue
        grid = [list(r) for r in sheet.iter_rows(max_col=20,values_only=True)]
        for span in sheet.merged_cells.ranges:
            for r,c in span.cells:
                if c<=20:
                    grid[r-1][c-1]=grid[span.min_row-1][span.min_col-1]
        headers = []
        for j in range(2,20,3):
            y,m,f = map(int,re.findall(r'\d+',grid[3][j]))
            headers.append((j,f'{y}-{m:02}',date(y-(f>m),f,20)))
        for i,row in enumerate(grid[5:],6):
            pref,name = row[:2]
            if not name:
                if str(row[2]).startswith('※ARIFT'):
                    arift.add(row[2])
                continue
            match = next((r for r in rules if norm(name).startswith(r[0])),None)
            targets = [m for m in media if match and pref==m['pref'] and norm(m['name']).startswith(match[1])]
            if not targets:
                warnings.append(f'未対応 {sheet.title} {i}行 {pref} {name}')
                dest = dict(name=name,pref=pref,issues=[],notes=[])
                unmatched.append(dest)
                targets=[dest]
            rule = re.search(r'\((校了日の?\d+日前|なし)\)',norm(name))
            rule = rule[1] if rule else None
            notes = re.findall(r'[(（【]([^()（）】]*(?:入稿|休刊|創刊|配布|ポスティング)[^()（）】]*)[)）】]|(＊.*)',name)
            label = re.split('[（(【＊]',name)[0].strip()
            if name.startswith('ゆいまる'):
                label = 'ゆいまる（1月号まで直営）' if '直営' in name else 'ゆいまる（VC誌）'
            for media_item in targets:
                title = media_item['name']
                if title.startswith('ゆいまる') and '直営' in name:
                    limit='2027-01'
                     
                else:
                    limit=None
                for note in [''.join(n) for n in notes]+[match[2] if match else '']:
                    if re.search(r'入稿.*\d{1,2}:\d{2}',norm(note)):
                        continue
                    if note and note not in media_item['notes']:
                        media_item['notes'].append(note)
                key = (title,label)
                for j,month,anchor in headers:
                    entry=issue(row[j:j+3],month,anchor,label,rule,previous.get(key))
                    entry['source']=pref+' '+(match[0] if match else name)+' '+label
                    previous[key]=entry['publish']
                    if limit and month>limit:
                        entry['status']='inactive'
                    if title.startswith(('Step','月刊こみっと')) and month>='2026-12':
                        entry['status']='suspended'
                    if entry['flags']:
                        warnings.append(f"{title} {label} {month} {'、'.join(entry['flags'])} {entry['raw']}")
                    media_item['issues'].append(entry)
    for m in media:
        title=m['name']
        m['issues'].sort(key=lambda e:e['month'])
        if not any(e['status']=='scheduled' for e in m['issues']):
            warnings.append('日程なし '+m['pref']+' '+title)
        if title.startswith('ARIFT'):
            m['notes'].extend(sorted(arift))
        if title=='北知多フリモ':
            m['notes'].append('2027/2月号より「おおぶフリモ」')
        if title.startswith('ゆいまる'):
            m['notes'].append('2027/2月号よりVC誌')
    return unmatched


def apply_notices(media,checks,notices,warnings):
    """休刊・リニューアルなどのお知らせを、検算済みのガイドとカレンダーに重ねる。"""
    def find(name):
        m=next((m for m in media if m['name']==name),None)
        if not m:
            raise ValueError('お知らせの媒体名が未対応 '+name)
        return m
    for n in notices['media']:
        m=find(n['name'])
        checks[m['pref']][1]+=n.get('copies',m['copies'])-m['copies']
        for k in ('copies','region','areas','notes'):
            if k in n:
                m[k]=n[k]
        have={(a['city'],a.get('ward')) for a in m['areas']}
        m['areas'].extend(a for a in n.get('addAreas',[]) if (a['city'],a.get('ward')) not in have)
        for rule in n.get('suspend',[]):
            for e in m['issues']:
                if rule.get('label',e['label'])==e['label'] and (e['month'] in rule.get('months',[]) or e['month']>rule.get('after','9999')):
                    e['status']='suspended'
        for month,dates in n.get('issues',{}).items():
            entry=next((e for e in m['issues'] if e['month']==month),None)
            if not entry:
                entry=dict(m['issues'][0],month=month,flags=[],missing={},deadlineRule=None,**dict.fromkeys(dates))
                m['issues'].append(entry)
            for k,v in dates.items():
                if entry[k] and entry[k]!=v:
                    warnings.append(f"お知らせと相違 {m['name']} {month} {k} カレンダー {entry[k]} お知らせ {v}")
                entry[k]=entry[k] or v
            entry['status']='scheduled'
            entry['raw']=entry['raw'] if any(entry['raw']) else list(dates.values())
        m['issues'].sort(key=lambda e:e['month'])
    for c in notices['closed']:
        for m in [m for m in media if m['name']==c['name']]:
            media.remove(m)
            checks[m['pref']][0]-=1
            checks[m['pref']][1]-=m['copies']


def circulation_rank(copies, prices):
    return max(prices['thresholds'], key=lambda r:
               prices['thresholds'][r] if copies >= prices['thresholds'][r] else -1)


def compact(media,prices,warnings):
    rows={}
    ids={}
    for m in media:
        expected=circulation_rank(m['copies'],prices)
        if m['rank'] and m['rank']!=expected:
            warnings.append(f"ランク相違 {m['name']} {m['copies']}部 ガイド {m['rank']} 部数基準 {expected}")
        if not m['rank'] and m['name'].startswith(tuple(prices['rankByCirculation'])):
            m['rank']=expected
        refs=[]
        for e in m.pop('issues'):
            source=e.pop('source')
            if e['status']=='inactive':
                if source in ids and ids[source] in refs:
                    m.setdefault('until',{})[ids[source]]='2027-01'
                continue
            if e['status']=='empty' or not any(v is not None and v!='' for v in e['raw']):
                continue
            rid=ids.setdefault(source,str(len(ids)+1))
            if rid not in refs:
                refs.append(rid)
            row=rows.setdefault(rid,dict(label=e['label'],issues={}))
            if not e['flags']:
                del e['raw']
            if e['status']=='scheduled':
                del e['status']
            item={k:v for k,v in e.items() if v and k not in ('month','label')}
            if row['issues'].setdefault(e['month'],item)!=item:
                raise ValueError('共有日程の不一致 '+source)
        m['rows']=refs
        for a in m['areas']:
            if not a['note']:
                del a['note']
        for k in list(m):
            if not m[k]:
                del m[k]
    return rows


def expand(m,data):
    if 'issues' in m:
        return [e for e in m['issues'] if e['status'] not in ('empty','inactive') and any(e['raw'])]
    return [dict(status='scheduled',month=month,label=data['rows'][rid]['label']) | e
            for rid in m.get('rows',[]) for month,e in data['rows'][rid]['issues'].items()
            if month<=m.get('until',{}).get(rid,'9999-12')]


def flatten(data):
    entries={}
    for m in data['media']:
        key=m['pref']+' '+m['name']
        for k in ('kind','copies','rank','region','frequency','notes','areas'):
            v=m.get(k)
            if k=='areas':
                v=[{x:y for x,y in a.items() if y} for a in v]
            if v:
                entries[key,'共通','',k]=v
        for e in expand(m,data):
            for k in ('deadline','close','start','publish','deadlineRule','status','flags'):
                value=e.get(k) or e.get('missing',{}).get(k)
                if value:
                    entries[key,e['month'],e['label'],k]=value
    return entries


def diff(old,new):
    before,after=flatten(old),flatten(new)
    groups={}
    fields=dict(close='校了日',deadline='申込締切',publish='発行日',start='配布開始日')
    for key in sorted(before.keys()|after.keys()):
        a,b=before.get(key,'未掲載'),after.get(key,'未掲載')
        if a==b:
            continue
        name,month,label,field=key
        earlier=field in fields and all(re.fullmatch(r'\d{4}-\d\d-\d\d',v) for v in (a,b)) and b<a
        text=f"{month} {fields.get(field,field)} {a} → {b}"+('（前倒し）' if earlier else '')
        groups.setdefault((label,text),[]).append(name)
    changes=[]
    for (label,text),names in groups.items():
        detail=' '+label if label and len(names)==1 and not names[0].endswith(label) else ''
        changes.append('、'.join(names)+detail+' '+text)
    return changes


def vc_prices(media,warnings):
    names={m['name'] for m in media}
    sources=json.loads(read(CONFIG/'vc_prices.json'))
    covered=set()
    for source in sources:
        source.pop('id',None)
        covered.update(source['media'])
    if covered-names:
        raise ValueError('料金資料の媒体名が未対応 '+ '、'.join(sorted(covered-names)))
    for m in media:
        if m['name'] not in covered and (m['kind']=='VC' or not m.get('rank')):
            warnings.append('料金なしのまま '+m['name'])
    return sources


def build(excel,guide_path,as_of,root=ROOT):
    report=root/'reports'
    report.mkdir(exist_ok=True)
    dest=root/'site'/'data.json'
    dest.parent.mkdir(exist_ok=True)
    warnings=[]
    try:
        media,checks=guide(guide_path)
        if not checks:
            raise ValueError('県見出しなし')
        for pref,expected in checks.items():
            copies=[m['copies'] for m in media if m['pref']==pref]
            if expected!=[len(copies),sum(copies)]:
                warnings.append(f'{pref} 見出し {expected} 読取 {[len(copies),sum(copies)]}')
        if warnings:
            raise ValueError('県別検算不一致')
        unmatched=calendar(excel,media,warnings)
        if not any(m['issues'] for m in media):
            raise ValueError('カレンダーに対応行なし')
        notices=json.loads(read(CONFIG/'notices.json'))
        apply_notices(media,checks,notices,warnings)
        prices=json.loads(read(CONFIG/'prices_2027.json'))
        rows=compact(media,prices,warnings)
        (report/'checks.json').write_text(json.dumps(checks,ensure_ascii=False,indent=2),encoding='utf8')
        machijob=json.loads(read(CONFIG/'machijob_2027.json'))
        data=dict(media=media,rows=rows,asOf=as_of,prices=prices,machijob=machijob,
                  vcPrices=vc_prices(media,warnings),closed=notices['closed'])
        (report/'unmatched.json').write_text(json.dumps(unmatched,ensure_ascii=False,indent=2),encoding='utf8')
        changes=[]
        if dest.exists():
            changes=diff(json.loads(read(dest)),data)
        (report/'diff.md').write_text('# 差分\n'+''.join('- '+c+'\n' for c in changes),encoding='utf8')
        tmp=dest.with_suffix('.tmp')
        tmp.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')),encoding='utf8')
        tmp.replace(dest)
        print(f'{len(checks)}都道府県 検算一致 / {len(media)}誌 / 警告 {len(warnings)}件 / 差分 {len(changes)}件')
    except Exception as err:
        warnings.append('エラー '+str(err))
        raise
    finally:
        (report/'warnings.md').write_text('# 警告\n'+''.join('- '+w+'\n' for w in warnings),encoding='utf8')


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--excel',required=True)
    parser.add_argument('--guide',required=True)
    parser.add_argument('--as-of-excel',type=date.fromisoformat,default='2026-12-23')
    args=parser.parse_args()
    build(args.excel,args.guide,str(args.as_of_excel))

