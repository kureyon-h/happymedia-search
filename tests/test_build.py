import sys
import json
import unittest
from datetime import date
from pathlib import Path
from uuid import uuid4
from shutil import rmtree
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import build as b

data=json.loads(b.read(ROOT/'site/data.json'))
checks=json.loads(b.read(ROOT/'reports/checks.json'))
media=data['media']
by_name={m['name']:m for m in media}


class BuildTests(unittest.TestCase):
    def test_checks(self):
        self.assertEqual(len(checks),36)
        self.assertEqual(len(by_name),170)
        self.assertEqual(set(checks),{m['pref'] for m in media})
        for pref,expected in checks.items():
            copies=[m['copies'] for m in media if m['pref']==pref]
            print(pref,len(copies),sum(copies),expected)
            self.assertEqual([len(copies),sum(copies)],expected)
        self.assertEqual(sum(any(a['city']=='名古屋市' for a in m['areas']) for m in media),5)

    def test_dates(self):
        anchor=date(2027,1,20)
        flags=[]
        for value,want in [('12/25','2026-12-25'),('1/8)','2027-01-08'),('1020','2026-10-20'),('9//18','2026-09-18')]:
            self.assertEqual(str(b.parse_day(value,anchor,flags)),want)
        self.assertEqual(len(flags),3)
        self.assertIsNone(b.parse_day('11/31',anchor,flags))
        def entry(*v):
            return b.issue(v,'2027-02',anchor,'test',None,'2027-01-01')
        self.assertEqual(entry(1020,None,None)['close'],'2026-10-20')
        self.assertEqual(entry('未(12/25)',None,None)['deadline'],'2026-12-25')
        self.assertEqual(entry(None,None,None)['status'],'empty')
        self.assertEqual(entry('-','―','-')['status'],'none')
        self.assertEqual(len(entry('1/5(1/8）','1/20','1/1')['flags']),4)

    def test_mapping(self):
        for m in media:
            self.assertTrue(m['frequency'] and m['areas'])
            self.assertEqual(bool(b.expand(m,data)),m['name']!='ちいき新聞取手・守谷版')
            self.assertFalse(any(0x46d1<=ord(c)<=0x4726 for c in str(m)))
        self.assertIn('mydo三島市・清水町・長泉町・裾野市版',by_name)
        self.assertIn('オウティ近江八幡・竜王版・東近江版',by_name)
        self.assertEqual(by_name['ARIFT川崎東・大田区版']['pref'],'神奈川県')
        self.assertTrue(by_name['ARIFT川崎東・大田区版']['notes'])
        self.assertTrue(all('諏訪' in e['label'] for e in b.expand(by_name['月刊ぷらざ諏訪'],data)))
        hana=b.expand(by_name['HANAMARUポスティング版'],data)
        feb=[e for e in hana if e['month']=='2027-02']
        self.assertEqual(len(feb),2)
        self.assertEqual([feb[0][k] for k in ('close','start','publish')],[feb[1][k] for k in ('close','start','publish')])
        self.assertEqual(by_name['HANAMARUポスティング版']['notes'],['2027/4月号（3月26日発行）で休刊。はなまる設置版は継続'])
        self.assertEqual(data['prices'],json.loads(b.read(ROOT/'config/prices_2027.json')))

    def test_notices(self):
        # カレンダーに先の月号が載っても、ポスティング版だけ休刊・設置版は継続
        def entry(month,label,publish=None):
            return dict(month=month,label=label,status='scheduled',flags=[],missing={},raw=[publish],
                        deadline=None,close=None,start=None,publish=publish,deadlineRule=None)
        def magazine(name,labels,months):
            return dict(pref='県',name=name,copies=100,areas=[],notes=[],region='',
                        issues=[entry(m,l,'2027-01-01') for m in months for l in labels])
        months=['2027-04','2027-05']
        items=[magazine('HANAMARUポスティング版',['HANAMARUポスティング版','はなまる設置版'],months),
               magazine('まるごと新潟！',['まるごと新潟！'],['2027-02','2027-03']+months),
               magazine('月刊すかっと',['月刊すかっと'],months),magazine('月刊セトナミ',['月刊セトナミ'],months)]
        checked,warnings={'県':[4,400]},[]
        notices=json.loads(b.read(ROOT/'config/notices.json'))
        b.apply_notices(items,checked,notices,warnings)
        self.assertEqual([(e['month'],e['label']) for e in items[0]['issues'] if e['status']=='suspended'],[('2027-05','HANAMARUポスティング版')])
        niigata={e['month']:e for e in items[1]['issues']}
        self.assertEqual([k for k,e in niigata.items() if e['status']=='suspended'],['2027-02','2027-03'])
        # カレンダーと違う日付はカレンダーを残して警告する
        self.assertEqual(niigata['2027-05']['publish'],'2027-01-01')
        self.assertTrue(any('まるごと新潟！ 2027-05 publish' in w for w in warnings))
        self.assertEqual(niigata['2027-06']['close'],'2027-05-19')
        self.assertEqual([m['name'] for m in items],['HANAMARUポスティング版','まるごと新潟！','月刊すかっと'])
        self.assertEqual(checked['県'],[3,100+110000+64500])
        with self.assertRaises(ValueError):
            b.apply_notices([],{},notices,[])

    def test_vc_prices(self):
        warnings=[]
        self.assertEqual(b.vc_prices(media,warnings),data['vcPrices'])
        missing={'ぱど埼玉西版','まるごと県央！','月刊マルータ','てくてくぷらす'}
        missing.update(name for name in by_name if name.startswith('ARIFT'))
        self.assertCountEqual(warnings,['料金なしのまま '+name for name in missing])
        with self.assertRaisesRegex(ValueError,'月刊こじゃんと'):
            b.vc_prices([m for m in media if m['name']!='月刊こじゃんと'],[])

    def test_validation_and_diff(self):
        root=ROOT/'tests'/uuid4().hex
        root.mkdir()
        try:
            dest=root/'site/data.json'
            dest.parent.mkdir()
            dest.write_bytes((ROOT/'site/data.json').read_bytes())
            before=dest.read_bytes()
            with patch.object(b,'guide',return_value=(media,{'北海道':[1,2]})):
                with self.assertRaises(ValueError):
                    b.build(None,None,'2026-12-23',root)
            self.assertEqual(dest.read_bytes(),before)
            self.assertIn('北海道',b.read(root/'reports/warnings.md'))
            old=json.loads(before)
            old['rows'][old['media'][0]['rows'][0]]['issues']['2026-11']['close']='test-old'
            changes=b.diff(old,data)
            self.assertEqual(len(changes),1)
            self.assertIn('SORA 2026-11 校了日 test-old →',changes[0])
        finally:
            rmtree(root)

    def test_compact(self):
        self.assertNotIn('unmatched',data)
        self.assertLessEqual((ROOT/'site/data.json').stat().st_size,200000)
        for m in media:
            self.assertNotIn('issues',m)
        for row in data['rows'].values():
            for entry in row['issues'].values():
                self.assertTrue(entry)
                self.assertNotEqual(entry.get('status'),'empty')
                self.assertEqual('raw' in entry,bool(entry.get('flags')))
        rows=[m['rows'] for m in media if m['name'].startswith('ちいき新聞') and m['pref']=='千葉県']
        self.assertEqual(len(rows),39)
        self.assertTrue(all(ids==rows[0] for ids in rows))
        self.assertEqual(len(rows[0]),5)

    def test_rank_change(self):
        prices=data['prices']
        for rank,threshold in prices['thresholds'].items():
            self.assertEqual(b.circulation_rank(threshold,prices),rank)
        sample=[dict(name='くれよん新地域版',rank=None,copies=85000,issues=[],areas=[]),
                dict(name='検算用',rank='D',copies=120000,issues=[],areas=[])]
        warnings=[]
        b.compact(sample,prices,warnings)
        self.assertEqual(sample[0]['rank'],'B')
        self.assertEqual(sample[1]['rank'],'D')
        self.assertEqual(len(warnings),1)
        self.assertIn('ランク相違',warnings[0])

if __name__=='__main__':
    unittest.main()

