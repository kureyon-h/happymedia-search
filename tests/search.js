'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {search,normalize}=require('../site/search');
const data=require('../site/data.json');
const find=(q,t='2026-12-23')=>search(q,data,t);
function only(q,name){
  const r=find(q);
  assert.equal(r.results.length,1,q);
  const m=r.results[0];
  assert.equal(m.name,name,q);
  return m;
}
const first=(m,i=0)=>m.months[i].rows[0];
const dates=e=>[e.month,e.deadline,e.close,e.publish];
let m=only('愛知県一宮市','くれよん一宮・稲沢版');
assert.equal(m.copies,208900);
assert.deepEqual(dates(first(m)),['2027-02','2026-12-18','2026-12-25','2027-01-19']);
assert.ok(first(m).expired);
assert.deepEqual(dates(first(m,1)).slice(0,3),['2027-03','2027-01-20','2027-02-02']);
assert.deepEqual(dates(first(only('愛知県江南市','くれよん江南・大口・扶桑版'))),['2027-02','2026-12-25','2027-01-15','2027-01-31']);
m=only('埼玉県所沢市','ぱど埼玉西版');
assert.deepEqual(m.months.map(g=>[g.month,g.rows[0].close]),[['2027-02','2026-12-23'],['2027-03','2027-01-28'],['2027-04','2027-02-25']]);
m=only('福岡県宗像市','むなふ');
assert.deepEqual(dates(first(m)).slice(0,3),['2027-02','2027-01-08','2027-01-13']);
assert.equal(first(m).deadlineRule,'校了日の5日前');
only('岐阜県岐阜市大野町','GiFUTO南部版・北部版');
only('岐阜県揖斐郡大野町','mintoup');
only('岐阜県海津市','Wao!Club南東版・北西版');
assert.equal(find('名古屋市千種区').results.length,0);
assert.match(find('名古屋市千種区').notice,/該当する情報誌はありません/);
assert.ok(find('名古屋市千種区').choices.includes('愛知県一宮市'));
only('名古屋市北区','くれよん西区・北区版');
for(const q of ['港区','旭区']){
  assert.equal(find(q).results.length,0);
  assert.ok(find(q).choices.length);
}
assert.equal(find('旭区').choices.length,2);
const f=find('千葉県船橋市');
assert.ok(f.results.length>1 && f.results.every(m=>m.name.startsWith('ちいき新聞')&&m.months.length===3&&m.months[0].rows.length>1));
assert.match(f.notice,/町名までは判別できないため、版は要確認/);
m=only('沖縄県宮古島市','宮古ストーリー');
const jan=m.reviews.find(e=>e.month==='2027-01');
assert.equal(jan.missing.deadline,'11/31');
assert.match(jan.flags.join(),/存在しない日付 11\/31/);
assert.equal(first(m).month,'2027-02');
assert.equal(first(m).close,null);
assert.equal(find('名古屋市').results.length,5);
assert.match(find('名古屋市').notice,/区まで/);
assert.equal(find('〒４９１－００００ 愛知県 一宮市').results.length,1);
assert.ok(find('愛知県').choices.includes('愛知県一宮市'));
assert.ok(find('くれよん').results.length>1);
assert.equal(find('ＧｉＦＵＴＯ').results.length,1);
assert.ok(find('一宮市','2030-01-01').results[0].short);
for(const q of ['東京都大田区','栃木県野木町','京都府木津川市','島根県安来市','加茂郡七宗町','額田郡幸田町','名古屋市中村区'])assert.ok(find(q).results.length,q);
for(const q of ['札幌市中央区','四條畷市','さいたま市','大津市','江別市','大分市'])assert.ok(find(q).results.some(m=>m.partial.length),q);
for(const s of ['保土ヶ谷','鎌ヶ谷','袖ヶ浦','関ヶ原','七ヶ浜'])assert.equal(normalize(s),normalize(s.replace('ヶ','ケ')));
assert.equal(normalize('龍'),normalize('竜'));
for(const [p,v] of Object.entries(require('../reports/checks.json'))){
  const list=data.media.filter(m=>m.pref===p);
  assert.deepEqual([list.length,list.reduce((n,m)=>n+m.copies,0)],v);
}
const html=fs.readFileSync(__dirname+'/../site/index.html','utf8');
new Function(html.split('<script>')[1].split('</script>')[0]);
assert.doesNotMatch(html,/innerHTML|alert\(|confirm\(|print\(/);
console.log('Node OK: 受入検索・日程・地域・県別検算・HTML内JS構文');

for(const m of data.media) for(const a of m.areas){
  const q=a.pref+a.city+(a.ward||'');
  assert.ok(find(q).results.some(v=>v.name===m.name),q+' '+m.name);
}
console.log('Node OK: 全配布地域から媒体への逆引き');
const {priceOptions,groupEditions}=require('../site/search');
const price=q=>priceOptions(find(q).results[0],data.prices)[0];
for(const [q,rank] of [['一宮市','A'],['江南市','D'],['岩倉市','D'],['清須市','C'],['津島市','D'],['名古屋市北区','C'],['宗像市','D']])
  assert.equal(price(q).rank,rank,q);
for(const [q,i,col,n] of [['一宮市',0,'本文1P',639000],['江南市',0,'本文1/2P',233000],['清須市',4,'表4',533000],['名古屋市西区',0,'1/8枠',73000]])
  assert.equal(price(q).values[i][data.prices.columns.indexOf(col)],n,q);
for(const v of data.media.filter(m=>m.kind==='VC'||/^(ARIFT|ぱど)/.test(m.name)))assert.deepEqual(priceOptions(v,data.prices),[]);
for(const [prefix,ranks] of Object.entries(data.prices.editionRanks)){
  const v=data.media.find(m=>m.name.startsWith(prefix));
  assert.deepEqual(priceOptions(v,data.prices).map(o=>[o.label,o.rank]),Object.entries(ranks));
}
assert.equal(f.groups.length,8);
assert.ok(f.groups.every(g=>g.length===1));
const changed=structuredClone(f.results[0]);
changed.issues[0].close='2026-09-17';
assert.equal(groupEditions([changed,f.results[1]]).length,2);
console.log('Node OK: 2027年料金・6誌のランク・版切替・1誌ずつの表示');
// VC誌のお知らせ(2026年12月)
{
  const q=(text,day='2026-12-24')=>search(text,data,day);
  const niigata=q('まるごと新潟').results[0];
  assert.equal(niigata.copies,110000);
  assert.deepEqual(niigata.months.map(g=>g.month),['2027-04','2027-05','2027-06']);
  const april=niigata.months[0].rows[0];
  assert.deepEqual([april.deadline,april.close,april.start,april.publish],['2027-03-05','2027-03-17','2027-03-27','2027-03-26']);
  for(const ward of ['中央区','東区','西区','西蒲区','南区','江南区','秋葉区'])
    assert.ok(q('新潟市'+ward).results.some(m=>m.name==='まるごと新潟！'),ward);
  assert.ok(!q('新潟市北区').results.some(m=>m.name==='まるごと新潟！'));
  for(const city of ['郡山市','白河市','西郷村','泉崎村','中島村','棚倉町']){
    const [m]=q('福島県'+city).results;
    assert.equal(m.name,'月刊すかっと');
    assert.deepEqual(m.partial,[city+'（設置のみ）']);
  }
  assert.ok(!data.media.some(m=>m.name.includes('セトナミ')));
  assert.match(q('セトナミ').notice,/2027年1月号で休刊/);
  assert.match(q('こみっと').notice,/月刊すかっとに統合/);
  assert.deepEqual(q('香川県さぬき市').results,[]);
  const {planTable,resolveMedia,mediaKey,quote}=require('../site/search');
  const index=new Map(data.media.map(m=>[mediaKey(m),m]));
  const pick=['新潟県|まるごと新潟！','新潟県|まるごと下越！'];
  const list=resolveMedia(pick,index,data,'2026-12-24');
  const plan=planTable(list,['2027-02','2027-04']);
  assert.deepEqual(plan.rows[0].cells.slice(0,3).map(c=>c.text),['休刊','休刊','休刊']);
  assert.equal(plan.rows[0].cells[5].text,'3/26(金)');
  assert.ok(plan.rows[1].cells.every(c=>c.text!=='休刊'));
  // 料金は直営の「85,000部以上」と同じ
  const at=n=>quote(list.slice(0,1),data,{type:'ad',index:data.prices.columns.indexOf('本文1P')},n).ex;
  assert.deepEqual([1,3,6,9,12].map(at),[523000,414000,393000,371000,317000]);
}
console.log('Node OK: VC誌のお知らせ(まるごと新潟！・すかっと・セトナミ)');
