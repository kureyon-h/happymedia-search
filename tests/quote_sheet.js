'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {rows,sizes,unknown}=require('../quote_sheet');
const data=require('../site/data.json'),s=require('../site/search');
const list=rows(),of=label=>list.find(r=>r[3]===label),at=(label,size,n=1)=>of(label)[9+sizes.indexOf(size)*12+n-1];
assert.ok(list.every(r=>r.length===9+17*12&&Number.isInteger(r[5])&&r[4]&&r[6]&&r[7]));
assert.equal(new Set(list.map(r=>r[3])).size,list.length);
assert.ok(list.length<=189,'併配シートの参照範囲(194行)に※の行を足して収まること');
assert.ok(list.every(r=>r.slice(9).every(v=>v===unknown||Number.isInteger(v)&&v>0)));
// 直営: 新料金表の区分
assert.deepEqual([1,2,3,5,6,9,12].map(n=>at('くれよん 一宮・稲沢版','1P',n)),[639000,639000,506000,506000,480000,453000,388000]);
assert.deepEqual(['かにさんくらぶ かに版','GiFUTO 南部版','GiFUTO 北部版','GiFUTO','オウティ 東近江版','オウティ'].map(n=>at(n,'1P')),[288000,523000,480000,639000,288000,480000]);
assert.equal(at('かにさんくらぶ かも版','表4'),unknown);
assert.equal(at('むなふ','1/15P'),39000);
// VC誌: 各誌の資料。税込の資料は税別に直す
assert.equal(at('ふりっぱー 北区・東区版','1P'),359000);
assert.equal(at('まるごと新潟！','2P',12),634000);
assert.equal(at('はるる','1P'),475200);
assert.equal(at('ひたっち','1/8P FO'),62000);
assert.equal(at('はなまる','1/4P AD'),100000);
assert.equal(at('はなまる','1/4P FO'),65000);
assert.equal(at('あづま～る 西おきたま版','1P'),222900);
assert.equal(at('ふじえ～ら','1P',3),Math.round(275900*10/11));
assert.equal(at('ちいき新聞 船橋東版','1P'),unknown);
// サイトの見積(本文1P)と全誌・全回数で一致する
let checked=0;
const index=new Map(data.media.map(m=>[s.mediaKey(m),m]));
for(const e of require('../config/quote_rows.json')){
  if(e.edition||e.media.startsWith('ふりっぱー'))continue;
  const media=s.resolveMedia([...index.keys()].filter(k=>k.split('|')[1]===e.media),index,data,'2027-01-05');
  for(const [name,size] of [['本文1P','1P'],['本文1/2P','1/2P AD'],['表4','表4']])for(let n=1;n<=12;n++){
    const [item]=s.quote(media,data,{type:'ad',index:data.prices.columns.indexOf(name)},n).items;
    const got=at(e.label,size,n);
    if(got===unknown)assert.ok(item.reason||/フォーマット/.test(item.label),e.label+size);
    else assert.equal(got,item.ex,e.label+size+n);
    checked++;
  }
}
// 公開しているCSVが最新のデータから作られている
const csv=fs.readFileSync(path.join(__dirname,'../site/quote.csv'),'utf8').trim().split('\n');
assert.equal(csv.length,list.length);
csv.forEach((line,i)=>assert.ok(line.endsWith(list[i].slice(5).map(v=>/,/.test(v)?'"'+v+'"':v).join(',')),list[i][3]));
console.log('Node OK: 見積用の一覧 '+list.length+'行・'+checked+'件をサイトの料金と照合');
