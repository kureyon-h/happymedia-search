'use strict';
// 見積スプレッドシートの一覧(M列〜HQ列と同じ並び)を site/quote.csv に書き出す。
// 行の並びと表示名は config/quote_rows.json。部数・エリア・定価は site/data.json から作る。
const fs=require('node:fs'),path=require('node:path');
const {vcOptions,tierStart,withTax}=require('./site/search');
const root=__dirname,read=f=>JSON.parse(fs.readFileSync(path.join(root,f),'utf8'));
const unknown='要確認';
const sizes=['表4','表2・表3','表2・3対向','2P','1P','1/2P AD','1/4P AD','1/2P FO','1/4P FO','1/6P FO','1/8P FO','1P 求人','1/2P 求人','2/5P','1/5P','2/15P','1/15P'];
const shared={'表4':'表4','表2・表3':'表2・表3','表2・3対向':'表2・3対向／対向裏','2P':'本文2P','1P':'本文1P','1/2P AD':'本文1/2P','1/4P AD':'本文1/4P',
  '1/2P FO':'本文1/2P','1/4P FO':'本文1/4P','1/6P FO':'1/6枠','1/8P FO':'1/8枠'};
const jobs={'1P 求人':'1P オールフリー','1/2P 求人':'1/2枠 オールフリー','2/5P':'2/5枠 オールフリー','1/5P':'1/5枠 オールフリー','2/15P':'2/15枠 フォーマット','1/15P':'1/15枠 フォーマット'};
const ranks={A:'120,000部以上',B:'85,000部以上',C:'65,000部以上',D:'45,000部以上',E:'25,000部以上',F:'25,000部未満'};
// VC誌の資料のサイズ名を見積の枠に当てる。1つに決まらない時はnull(要確認)。
function vcRow(option,size){
  const all=option.tables.flatMap(table=>table.rows.map(row=>({table,row})));
  const one=list=>{
    const values=new Set(list.map(x=>JSON.stringify(x.row.values)));
    return values.size===1?list[0]:null;
  };
  const ads=all.filter(x=>x.table.kind==='ad'),is=re=>one(ads.filter(x=>re.test(x.row.size)));
  if(jobs[size]){
    const want=size.match(/^\d+\/\d+/)?.[0];
    return one(all.filter(({table,row})=>table.kind==='job'&&(row.size.match(/\d+\/\d+/)?.[0]??'')===(want??(/^本文/.test(row.size)?'1/1':''))&&(want||/1P|1\/1/.test(row.size))));
  }
  if(size==='表2・表3')return is(/^(表2・3|表2\.表3|表2・表3|表3・表2|表2・表3・目次対向|表2（表紙裏）・表3（裏表紙内側） 1ページ|表紙まわり［表2・表3］)$/);
  if(size==='表2・3対向')return is(/^(表2・3対向[ ・]対向裏|表2・表3対向・対向裏|表2対向・表3対向 1ページ|表3[・,]表2対向)$/);
  // 「フリー・フォーマット共通」の表は、どちらの枠にも使う。
  const fixed=x=>/フォーマット/.test(x.row.size)||/フォーマット/.test(x.table.group)&&!/フリー/.test(x.table.group);
  const common=ads.filter(x=>x.row.common===shared[size]);
  if(size.endsWith('FO')){
    const part=size.slice(0,3);
    const format=ads.filter(x=>x.row.size.startsWith(part)&&fixed(x)||part==='1/4'&&x.row.size==='2枠（1/4P）');
    if(format.length)return one(format);
  }else{
    const free=common.filter(x=>!fixed(x));
    return one(free);
  }
  return one(common);
}
function line(entry,index,data){
  const media=data.media.find(m=>m.name===entry.media);
  if(!media)throw Error('見積の媒体名が未対応 '+entry.media);
  const copies=entry.copies??media.copies,counts=Array.from({length:12},(_,i)=>i+1);
  const thresholds=data.prices.thresholds;
  let rank=Object.keys(ranks).find(r=>copies>=thresholds[r]);
  const prices=[];
  const options=vcOptions(media.name,data);
  if(options.length){
    const option=options.find(o=>o.label===(entry.edition??(media.name.startsWith('ふりっぱー')?'エリア版':options[0].label)));
    if(!option)throw Error('見積の版が未対応 '+entry.label);
    for(const size of sizes){
      const hit=vcRow(option,size);
      for(const n of counts){
        let tier=0;
        hit?.table.tiers.forEach((t,i)=>{if(tierStart(t)<=n)tier=i});
        prices.push(hit?withTax(hit.row.values[tier],option.source.tax).ex??unknown:unknown);
      }
    }
  }else if(media.kind==='VC'||media.name.startsWith('ゆいまる')||!media.rank)prices.push(...Array(sizes.length*12).fill(unknown));
  else{
    const plan=data.prices,key=Object.keys(plan.editionRanks).find(k=>media.name.startsWith(k));
    if(key){
      rank=plan.editionRanks[key][entry.edition];
      if(!rank)throw Error('見積の版が未対応 '+entry.label);
    }else rank=media.rank;
    const band='DEF'.includes(rank)?'DEF':rank;
    for(const size of sizes)for(const n of counts){
      let tier=0;
      plan.tiers.forEach((t,i)=>{if(tierStart(t)<=n)tier=i});
      const job=jobs[size];
      const value=job?data.machijob.ranks[band][tier][data.machijob.columns.indexOf(job)]:plan.ranks[rank][tier][plan.columns.indexOf(shared[size])];
      prices.push(entry.edition?.includes('表周りなし')&&size.startsWith('表')?unknown:value);
    }
  }
  return [index+1,entry.name,entry.child,entry.label,(entry.region??media.region).replaceAll('·','・'),copies,entry.frequency||media.frequency,ranks[rank],0,...prices];
}
function rows(data=read('site/data.json'),list=read('config/quote_rows.json')){
  const missing=data.media.filter(m=>!list.some(e=>e.media===m.name)).map(m=>m.name);
  if(missing.length)throw Error('見積の一覧に無い媒体 '+missing.join('、'));
  return list.map((e,i)=>line(e,i,data));
}
module.exports={rows,sizes,unknown};
if(require.main===module){
  const list=rows(),cell=v=>/[",\n]/.test(v)?'"'+String(v).replaceAll('"','""')+'"':v;
  fs.writeFileSync(path.join(root,'site/quote.csv'),list.map(r=>r.map(cell).join(',')).join('\n')+'\n');
  console.log(list.length+'行 '+list[0].length+'列');
}
