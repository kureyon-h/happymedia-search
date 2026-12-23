'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const s=require('../site/search'),data=require('../site/data.json');
const day='2026-12-23',index=new Map(data.media.map(m=>[s.mediaKey(m),m]));
const all=s.resolveMedia([...index.keys()],index,data,day);
const pick=(...names)=>names.flatMap(n=>all.filter(m=>m.name.startsWith(n)));
const text=iso=>{const d=new Date(iso+'T00:00:00Z');return (d.getUTCMonth()+1)+'/'+d.getUTCDate()+'('+'日月火水木金土'[d.getUTCDay()]+')'};
const months=['2027-02','2027-03','2027-04'];
// 月号の選択: 1つ・離れた2つ・3つ。知らない月号や空は直近3か月に戻す
for(const wanted of [['2027-02'],['2027-04'],['2027-02','2027-04'],months]){
  const t=s.planTable(pick('くれよん'),wanted);
  assert.deepEqual(t.months.filter(m=>m.on).map(m=>m.key),wanted);
  assert.equal(t.heads.length,wanted.length);
  assert.equal(t.rows.length,6);
  assert.ok(t.rows.every(r=>r.cells.length===3*wanted.length));
}
for(const wanted of [null,undefined,[],['2020-01']])assert.equal(s.planTable(pick('くれよん'),wanted).heads.length,3);
assert.deepEqual(s.planTable(pick('くれよん'),months).heads,['2027年2月号','3月号','4月号']);
// 先の月号: 開始月から最大3か月。範囲の外の月号は選べない
{
  const list=pick('くれよん'),base=s.planTable(list);
  const keys=base.starts.map(x=>x.key);
  assert.ok(keys.includes('2027-05')&&keys.includes('2027-06'),keys.join());
  for(const [i,start] of keys.entries()){
    const t=s.planTable(list,null,start);
    assert.equal(t.start,start);
    assert.deepEqual(t.months.map(m=>m.key),keys.slice(i,i+3));
    assert.ok(t.heads.length<=3);
    assert.deepEqual(s.planTable(list,[start],start).months.map(m=>m.on),keys.slice(i,i+3).map(k=>k===start));
  }
  assert.equal(s.planTable(list,null,'1999-01').start,keys[0]);
}
// 全誌の全日付を元データと照合する
let dates=0;
for(const m of all)for(const start of m.allMonths.map(g=>g.month))for(const wanted of [[start],null]){
  const t=s.planTable([m],wanted,start),shown=t.months.filter(x=>x.on).map(x=>x.key);
  const got=t.rows.filter(r=>r.cells).flatMap(r=>r.cells.map((c,i)=>shown[Math.floor(i/3)]+c.text)).filter(x=>/\(/.test(x)).sort();
  const want=m.allMonths.filter(g=>shown.includes(g.month)).flatMap(g=>g.rows.flatMap(e=>[e.deadline,e.close,e.publish].filter(Boolean).map(x=>g.month+text(x)))).sort();
  assert.deepEqual(got,want,m.name);
  dates+=got.length;
}
// 週刊は同じ日程の版名を1つずつ並べ、週の行は1回だけ
const news=pick('ちいき新聞').filter(m=>m.months.length),w=s.planTable([...news,...pick('くれよん一宮')],months);
assert.equal(w.rows[0].name,'くれよん一宮・稲沢版');
assert.deepEqual(w.rows[1].section.split('、'),news.map(m=>m.name));
assert.deepEqual(w.rows.slice(2).map(r=>r.name),['1w','2w','3w','4w','5w']);
assert.ok(w.rows[0].cells[0].expired&&w.notes.some(n=>n.includes('灰色')));
// 先の月号がまだない情報誌は、週刊でも1誌1行で「―」にする
const later=s.planTable([...pick('くれよん一宮'),...news.slice(0,3)],null,'2027-05');
assert.deepEqual(later.rows.map(r=>r.name),['くれよん一宮・稲沢版',...news.slice(0,3).map(m=>m.name)]);
assert.ok(later.rows[1].cells.every(c=>c.text==='―')&&later.notes.some(n=>n.includes('「―」は未掲載')));
// 画像: 12誌は1枚に収まり、全誌でも各4000px以下。明細がすべて入る
const ctx=vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../site/export.js'),'utf8')+';this.x=mediaExport',ctx);
for(const wanted of [['2027-02'],['2027-02','2027-03'],months])for(const list of [all.slice(0,12),news.slice(0,12),all]){
  const plan=s.planTable(list,wanted),rows=Array.from(ctx.x.rowsFor({plan}));
  const pages=Array.from(ctx.x.paginate([rows]));
  assert.ok(pages.every(p=>p.height<=4000));
  if(list.length===12)assert.ok(pages.length===1&&pages[0].height<=1400,String(pages[0].height));
  const runs=rows.flatMap(r=>Array.from(r.runs));
  const have=runs.map(r=>r.text);
  for(const c of plan.rows.flatMap(r=>r.cells||[]))assert.ok(have.includes(c.text));
  assert.ok(runs.every(r=>r.x>=0&&r.x<=984&&Number.isFinite(r.y)));
}
console.log('Node OK: スケジュールのまとめ '+all.length+'誌・'+dates+'日付・月号の選択・週刊・画像');
