'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const s=require('../site/search'),data=require('../site/data.json');
const day='2026-12-23',index=new Map(data.media.map(m=>[s.mediaKey(m),m]));
const live=list=>s.resolveMedia(list.map(s.mediaKey),index,data,day);
const pick=(...names)=>live(names.flatMap(n=>data.media.filter(m=>m.name.startsWith(n))));
const full={type:'ad',index:data.prices.columns.indexOf('本文1P')};
const sum=q=>[q.priced,q.ex,q.inc];
assert.deepEqual(s.withTax(639000,'税別'),{ex:639000,inc:702900});
assert.deepEqual(s.withTax(110000,'税込'),{ex:100000,inc:110000});
assert.deepEqual(s.withTax(null,'税別'),{ex:null,inc:null});
// 直営2誌: 639,000+384,000、6回は480,000+288,000
const two=pick('くれよん一宮','くれよん江南');
assert.deepEqual(sum(s.quote(two,data,full,1)),[2,1023000,1125300]);
assert.deepEqual(sum(s.quote(two,data,full,6)),[2,768000,844800]);
const eight=pick('くれよん一宮','くれよん江南','むなふ','ふじえ','ちいき新聞船橋東','GiFUTO','月刊マルータ','mydo沼津');
const q=s.quote(eight,data,full,1);
assert.deepEqual(sum(q),[6,2631000,2894100]);
const t=s.quoteTable(q);
assert.ok(t.notes[0].startsWith('※合計に含まない情報誌：')&&t.notes[0].includes('月刊マルータ'));
assert.ok(t.notes.some(n=>n.includes('ふじえ～らは税込の資料')));
assert.deepEqual(t.rows.at(-1).cells,['回数合計（6誌×1回）','2,631,000','2,894,100']);
assert.equal(t.rows.length,eight.length+2);
assert.ok(t.rows.every(r=>r.cells.length===r.spans.length&&r.spans.reduce((a,b)=>a+b)===5));
assert.deepEqual(s.quoteTable(s.quote(two,data,full,6)).rows.at(-1).cells,['回数合計（2誌×6回）','4,608,000','5,068,800']);
// 複数誌割引: 1誌×12回、12誌×1回、3誌×4回はどれも12回の単価になる
const own=new Map(),deal=(m,n)=>s.quote(m,data,full,n,new Map(),own,true);
const direct=live(data.media.filter(m=>m.kind==='直営'&&!s.quote(live([m]),data,full).items[0].reason)).slice(0,12);
const last=m=>s.quote([m],data,full,12).ex;
for(const [m,n] of [[direct.slice(0,1),12],[direct,1],[direct.slice(0,3),4]]){
  const r=deal(m,n);
  assert.equal(r.times,12);
  assert.deepEqual(r.items.map(i=>i.ex),m.map(last));
  assert.ok(r.items.every(i=>i.tier.startsWith('12回')));
}
assert.deepEqual(sum(deal(two,1)),[2,1023000,1125300]);
assert.equal(deal(direct.slice(0,3),1).ex,s.quote(direct.slice(0,3),data,full,3).ex);
// 1誌ごとの回数: 割引なしは各誌の回数、割引ありは合計(1+3+8=12回)の区分
{
  const trio=direct.slice(0,3),each=new Map(trio.map((m,i)=>[m.name,[1,3,8][i]]));
  const at=(m,n)=>s.quote([m],data,full,n).ex;
  const plain=s.quote(trio,data,full,1,new Map(),new Map(),false,each);
  assert.deepEqual(plain.items.map(i=>i.ex),trio.map((m,i)=>at(m,[1,3,8][i])));
  assert.equal(plain.allEx,trio.reduce((n,m,i)=>n+at(m,[1,3,8][i])*[1,3,8][i],0));
  const set=s.quote(trio,data,full,1,new Map(),new Map(),true,each);
  assert.equal(set.times,12);
  assert.deepEqual(set.items.map(i=>i.ex),trio.map(last));
  assert.equal(set.allEx,trio.reduce((n,m,i)=>n+last(m)*[1,3,8][i],0));
  assert.equal(set.allInc,set.items.reduce((n,i)=>n+i.inc*i.count,0));
  const t=s.quoteTable(set);
  assert.deepEqual(t.rows.slice(0,3).map(r=>r.cells[2]),['1回（12回以上）','3回（12回以上）','8回（12回以上）']);
  assert.ok(t.rows.at(-1).cells[0]==='回数合計（3誌・計12回）'&&t.notes[0].includes('合計12回'));
  // 指定のない情報誌は共通の回数のまま
  assert.deepEqual(s.quote(trio,data,full,2,new Map(),new Map(),false,new Map([[trio[1].name,5]])).items.map(i=>i.count),[2,5,2]);
}
// 料金のない情報誌は誌数に数えない。直営とVC誌を合わせて数える
const mixed=deal(eight,2);
assert.deepEqual([mixed.units,mixed.times],[6,12]);
assert.equal(mixed.items.find(i=>i.name==='月刊マルータ').reason,'料金は担当者に確認');
assert.ok(s.quoteTable(mixed).notes[0].includes('6誌×2回＝合計12回'));
assert.ok(!s.quoteTable(s.quote(two,data,full,6)).notes.some(n=>n.includes('複数誌割引')));
// 版と個別サイズの選択
const gifuto=pick('GiFUTO'),v=s.quote(gifuto,data,full).items[0].variants;
assert.deepEqual(v.map(x=>s.quote(gifuto,data,full,1,new Map([[gifuto[0].name,x]])).ex),[639000,523000,480000]);
const chiiki=pick('ちいき新聞船橋東'),item=s.quote(chiiki,data,full).items[0];
assert.equal(item.reason,'サイズを選んでください');
const page=item.sizes.find(x=>x.label==='全面').value;
own.set(chiiki[0].name,page);
const news=deal([...chiiki,...direct.slice(0,2)],4);
assert.equal(news.items[0].tier,'12回');
assert.ok(s.quoteTable(news).notes.some(n=>n.includes('12回連載が条件')));
assert.ok(!s.quoteTable(deal(chiiki,12)).notes.some(n=>n.includes('12回連載が条件')));
assert.equal(s.quote(chiiki,data,full,1,new Map(),new Map([[chiiki[0].name,page]])).ex,428000);
// 全誌×全サイズ×回数: 合計が明細の和になり、回数の区分が掲載回数を超えない
const all=live(data.media);let cases=0;
const sizes=['prices','machijob'].flatMap((k,j)=>data[k].columns.map((_,i)=>({type:j?'job':'ad',index:i})));
for(const size of sizes)for(const count of [1,3,6,9,12]){
  const r=s.quote(all,data,size,count),ok=r.items.filter(i=>!i.reason);
  assert.equal(r.items.length,all.length);
  assert.equal(r.priced,ok.length);
  assert.equal(r.ex,ok.reduce((n,i)=>n+i.ex,0));
  assert.equal(r.inc,ok.reduce((n,i)=>n+i.inc,0));
  for(const i of ok){
    assert.ok(Number.isInteger(i.ex)&&Number.isInteger(i.inc)&&i.inc>i.ex,i.name);
    const start=Number(i.tier.normalize('NFKC').match(/\d+/)?.[0]??1);
    if(!i.single)assert.ok(start<=count||i.tier===undefined,i.name+i.tier+count);
    cases++;
  }
}
// 画像にも明細と合計が入り、50誌でも1枚4000px以下
const ctx=vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../site/export.js'),'utf8')+';this.x=mediaExport',ctx);
const model=s.quoteTable(s.quote(all.slice(0,50),data,full,6)),rows=ctx.x.rowsFor({quote:model});
const twelve=ctx.x.rowsFor({quote:s.quoteTable(deal(direct,1))});
assert.ok(ctx.x.paginate([twelve])[0].height<=1160);
const text=Array.from(rows).flatMap(r=>Array.from(r.runs,p=>p.text));
assert.equal(text[0],'料金のまとめ（円）');
for(const cell of model.rows.flatMap(r=>r.cells))assert.ok(text.includes(cell),cell);
const pages=ctx.x.paginate([rows]);
assert.ok(Array.from(pages).every(p=>p.height<=4000));
console.log('Node OK: 料金のまとめ '+cases+'件・合計・税込・回数・版・画像'+pages.length+'枚');
