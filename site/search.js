'use strict';
function normalize(s) {
  return s.normalize('NFKC').replace(/\s/g,'').replace(/^〒?\d{3}[-ー−]?\d{4}/,'')
    .replaceAll('四條畷','四条畷').replaceAll('ヶ','ケ').replaceAll('龍','竜').toLowerCase();
}
function localDay(d=new Date()) {
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
}
function expandMedia(m,data) {
  const issues=(m.rows||[]).flatMap(id=>{
    const row=data.rows[id];
    return Object.entries(row.issues).filter(([month])=>month<=(m.until?.[id]||'9999-12'))
      .map(([month,e])=>({month,label:row.label,status:'scheduled',flags:[],missing:{},
        deadline:null,close:null,start:null,publish:null,...e}));
  }).sort((a,b)=>a.month.localeCompare(b.month));
  return {notes:[],...m,issues};
}
function seriesName(m) {
  return m.name.match(/^(ちいき新聞|くれよん|ARIFT|ぱど|ふりっぱー|mydo|フリモＵＰ|びわこと)/)?.[1];
}
// 版はまとめず、1誌ずつ表示する。
function groupEditions(results) {
  return results.map(m=>[m]);
}
const mediaPalette=['#1F5C63','#E07A5F','#3D6FB6','#8A5BA6','#5B9A3C','#C2477F','#B7791F','#2AA5A0','#7A4B32','#6B7280'];
function labelInk(color){
  const [r,g,b]=color.slice(1).match(/../g).map(h=>parseInt(h,16)/255)
    .map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  return .2126*r+.7152*g+.0722*b>.179?'#000000':'#FFFFFF';
}
function assignColors(groups,previous=new Map()){
  const used=new Set();
  // Reserve surviving groups before filling any gaps.
  const rows=groups.map(group=>{
    const keys=group.map(mediaKey);
    const number=keys.map(k=>previous.get(k)).find(n=>Number.isInteger(n)&&n>0&&n<=50&&!used.has(n));
    if(number)used.add(number);
    return {keys,number,title:headingFor(group)};
  });
  let next=1;
  for(const row of rows){
    if(!row.number){
      while(used.has(next))next++;
      used.add(row.number=next);
    }
    row.color=mediaPalette[(row.number-1)%mediaPalette.length];
    row.band=Math.floor((row.number-1)/mediaPalette.length);
  }
  return rows;
}
function priceOptions(m,p){
  if(m.kind==='VC'||!m.rank)return [];
  const prefix=Object.keys(p.editionRanks).find(k=>m.name.startsWith(k));
  const options=prefix?p.editionRanks[prefix]:{[m.name]:m.rank};
  return Object.entries(options).map(([label,rank])=>({
    label,rank,values:p.ranks[rank].map(row=>row.map((n,i)=>
      label.includes('表周りなし')&&p.columns[i].startsWith('表')?'設定なし':n))
  }));
}
function schedule(m,today) {
  const groups=new Map(), reviews=[];
  for(const e of m.issues) {
    if(e.status!=='scheduled') continue;
    if((e.close||e.publish||'')<today) {
      if(e.flags.length && e.publish>=today) reviews.push(e);
      continue;
    }
    if(!groups.has(e.month)) groups.set(e.month,[]);
    groups.get(e.month).push({...e,expired:!!e.deadline && e.deadline<today});
  }
  const allMonths=Array.from(groups,([month,rows])=>({month,rows})).sort((a,b)=>a.month.localeCompare(b.month));
  const months=allMonths.slice(0,3);
  return {months,allMonths,reviews,short:months.length<3};
}
function search(query,data,today=localDay()) {
  if(today instanceof Date) today=localDay(today);
  const input=normalize(query);
  const all=data.media.flatMap(m=>m.areas.map(a=>({...a,m})));
  const unique=items=>[...new Set(items)];
  const pref=unique(all.map(a=>a.pref)).find(p=>input.startsWith(p)) ||
    input.match(/^(?:北海道|東京都|大阪府|京都府|[一-龥]{2,3}県)/)?.[0] || '';
  const pool=all.filter(a=>!pref||a.pref===pref);
  const q=input.slice(pref.length);
  const full=a=>a.pref+a.city+(a.ward||'');
  const choose=(notice,choices)=>({notice,choices:unique(choices),results:[],title:pref});
  const none=p=>choose('該当する情報誌はありません'+(p?'':'。例：愛知県一宮市'),p?all.filter(a=>a.pref===p).map(full):[]);
  if(!q) return pref&&pool.length?choose('市区町村を選んでください',pool.map(full)):none(pref);
  const longest=(list,key)=>{
    const n=Math.max(0,...list.map(x=>normalize(key(x)).length));
    return list.filter(x=>normalize(key(x)).length===n);
  };
  let hits=pool.filter(a=>q.startsWith(normalize(a.city)));
  if(!hits.length && /^.+?郡/.test(q)) {
    const town=q.replace(/^.+?郡/,'');
    hits=pool.filter(a=>/[町村]$/.test(a.city)&&town.startsWith(normalize(a.city)));
  }
  hits=longest(hits,a=>a.city);
  let title=query.trim(),notice='',media;
  if(hits.length) {
    const cities=unique(hits.map(a=>a.pref+a.city));
    if(cities.length>1) return choose('都道府県を選んでください',cities);
    title=cities[0];
    const city=hits[0].city;
    if(hits.some(a=>a.ward)) {
      const ward=q.slice(normalize(city).length).match(/^[^区\d]+区/)?.[0];
      if(ward) {
        title+=ward;
        hits=hits.filter(a=>!a.ward||normalize(a.ward)===ward);
        if(!hits.length) return none(cities[0].slice(0,-city.length));
      } else notice='区まで入れると絞り込めます';
    }
    media=unique(hits.map(a=>a.m));
  } else {
    const wards=pool.some(a=>normalize(a.m.name)===q)?[]:longest(pool.filter(a=>a.ward&&q.startsWith(normalize(a.ward))),a=>a.ward);
    if(wards.length) return choose('市を選んでください',wards.map(full));
    media=unique(pool.map(a=>a.m)).filter(m=>normalize(m.name).includes(q)||
      (m.name==='北知多フリモ'&&'おおぶフリモ'.includes(q)));
    if(!media.length){
      const gone=(data.closed||[]).find(c=>q.length>1&&normalize(c.name).includes(q));
      return gone?choose(gone.text,[]):none(pref);
    }
  }
  const series=media.map(seriesName).filter(Boolean);
  if(hits.length && unique(series).length<series.length)
    notice+=(notice?'。':'')+'町名までは判別できないため、版は要確認';
  const results=media.map(original=>expandMedia(original,data)).map(m=>({...m,...schedule(m,today),
    partial:unique(hits.filter(a=>a.m.name===m.name&&a.partial).map(a=>a.note))}));
  return {title,notice,results,groups:groupEditions(results),choices:[],address:!!hits.length};
}
function mediaKey(m){return m.pref+'|'+m.name}
function headingFor(group){
  return group.length===1?group[0].name:group.length+'誌';
}
function resolveMedia(keys,index,data,today){
  return keys.filter(k=>index.has(k)).map(k=>{
    const m=expandMedia(index.get(k),data);
    return {...m,...schedule(m,today),partial:m.areas.filter(a=>a.partial).map(a=>a.note)};
  });
}
function format(iso){
  const d=new Date(iso+'T00:00:00Z');
  return (d.getUTCMonth()+1)+'/'+d.getUTCDate()+'（'+'日月火水木金土'[d.getUTCDay()]+'）';
}
function compactDate(iso){
  return format(iso).replace('（','(').replace('）',')');
}
function headingSize(available,measure,size=18,minimum=13){
  while(size>minimum&&measure(size)>available)size--;
  return size;
}
function rawDates(e){
  return e.raw.filter(Boolean).map(v=>String(v).replace(/T00:00:00$/,'')).join(' / ');
}
function dateText(e,key){
  if(e[key])return format(e[key]);
  const v=e.missing[key];
  return v==='未'?'未定':v||(key==='deadline'?(e.deadlineRule==='なし'?'なし':'※要確認'):'未記入');
}
function regionText(v){
  return v.name.startsWith('Wao!Club')||v.region.includes('加茂郡')?v.areas.map(a=>a.city).join('・'):v.region;
}
function currentKind(m){
  return m.name.startsWith('ゆいまる')&&m.months[0]?.month>='2027-02'?'VC':m.kind;
}
function reviewText(e,closed=false){
  return closed?'要確認　'+e.month.replace(/-0?/,'/')+'月号（校了済み） '+e.flags.join('、')+'　原文 '+rawDates(e):
    '要確認　'+e.flags.join('、')+'（原文 '+rawDates(e)+'）';
}
function rankCaption(rank,p){
  return 'ランク'+rank+'：'+(rank==='F'?'25,000部未満':p.thresholds[rank].toLocaleString('ja-JP')+'部以上');
}
const tierLabels=['1回','3〜5回','6〜8回','9〜11回','12回以上'];
const tierNote='※回数は掲載誌数にも換算できます。12回以上は年間契約';
function vcOptions(name,data){
  const options=[];
  for(const source of data.vcPrices||[]){
    if(!source.media.includes(name))continue;
    const variants=new Map();
    source.tables.forEach((table,i)=>{
      let label=name;
      if(name.startsWith('ふりっぱー'))label=table.group;
      else if(source.media.length===1&&table.editions.length)label=table.editions[0];
      else if(table.editions.length&&!table.editions.some(e=>name.includes(e)))return;
      if(!variants.has(label))variants.set(label,{name,label,source,tables:[]});
      variants.get(label).tables.push(table);
    });
    options.push(...variants.values());
  }
  return options.sort((a,b)=>Number(name.endsWith(b.label))-Number(name.endsWith(a.label)));
}
function vcKey(option,table,row){
  if(row.common){
    const first=option.tables.find(t=>t.kind===table.kind&&t.rows.some(r=>r.common===row.common));
    if(first===table)return table.kind+':'+row.common;
  }
  return JSON.stringify([option.name,option.label,table.kind,table.group,row.size]);
}
function vcAmount(value){
  return value==null?'設定なし':value.toLocaleString('ja-JP');
}
function vcMatch(option,key){
  for(const table of option.tables){
    const row=table.rows.find(r=>vcKey(option,table,r)===key);
    if(row)return {row,table};
  }
}
const noSize='この媒体に同じサイズの料金はありません';
// 料金表は税別(一部の資料は税込)。もう一方は消費税10%で計算する。
function withTax(value,tax){
  if(typeof value!=='number')return {ex:null,inc:null};
  return tax==='税込'?{ex:Math.round(value*10/11),inc:value}:{ex:value,inc:Math.floor(value*11/10)};
}
function taxRows(values,tax){
  const pairs=values.map(v=>withTax(v,tax));
  return [{cells:pairs.map(p=>vcAmount(p.ex))},{cells:pairs.map(p=>vcAmount(p.inc)),taxed:true}];
}
const taxTitle='（円・上段 税別／下段 税込）';
const taxNote='※税込の資料のため、税別は税込から計算';
function tierStart(tier){
  const text=tier.normalize('NFKC');
  return /\d/.test(text)?Number(text.match(/\d+/)[0]):/年間/.test(text)?12:1;
}
// まとめた情報誌の料金を、選んだサイズと掲載回数で1誌1行にし、合計する。
// 回数はcountが全誌共通で、ownCountsに1誌ごとの指定があればそちらを使う。
// combinedなら全誌の回数を足した合計回数で、各誌の料金表の回数区分を選ぶ。
function quote(media,data,size,count=1,choices=new Map(),own=new Map(),combined=false,ownCounts=new Map()){
  const shared=size&&(size.key??size.type+':'+(size.type==='job'?data.machijob:data.prices).columns[size.index]);
  const found=media.map(m=>{
    const item={key:mediaKey(m),name:m.name,count:ownCounts.get(m.name)||count,variants:[],variant:'',sizes:[],size:''};
    const vc=vcOptions(m.name,data);
    const variants=vc.length?vc:currentKind(m)==='VC'?[]:priceOptions(m,data.prices);
    if(!variants.length)return {...item,reason:'料金は担当者に確認'};
    const chosen=variants.find(v=>v.label===choices.get(m.name))||variants[0];
    if(variants.length>1){item.variants=variants.map(v=>v.label);item.variant=chosen.label}
    const wanted=[own.get(m.name),size?.preferred,shared].filter(Boolean);
    let tiers=tierLabels,tax='税別',values;
    if(vc.length){
      item.sizes=chosen.tables.flatMap(t=>t.rows.map(r=>({value:vcKey(chosen,t,r),label:(t.kind==='job'?'求人 ':'')+r.size})));
      const match=wanted.map(k=>vcMatch(chosen,k)).find(Boolean);
      if(match){
        ({tiers}=match.table);({values}=match.row);({tax}=chosen.source);
        item.size=vcKey(chosen,match.table,match.row);
      }
    }else{
      const band='DEF'.includes(chosen.rank)?'DEF':chosen.rank;
      for(const [type,plan] of [['ad',data.prices],['job',data.machijob]])plan.columns.forEach((column,i)=>{
        const value=type+':'+column;
        item.sizes.push({value,label:(type==='job'?'まちJOB ':'')+column});
        if(value===wanted.find(k=>/^(ad|job):/.test(k)))
          [item.size,values]=[value,(type==='job'?plan.ranks[band]:chosen.values).map(row=>row[i])];
      });
    }
    if(!values)return {...item,reason:'サイズを選んでください'};
    item.label=item.sizes.find(s=>s.value===item.size).label;
    return {...item,rate:{values,tiers,tax,serial:!!chosen.source?.notes.some(n=>n.includes('12回は連載の回数'))}};
  });
  const units=found.filter(i=>i.rate),all=units.reduce((n,i)=>n+i.count,0);
  const items=found.map(({rate,...item})=>{
    if(!rate)return item;
    const {values,tiers,tax,serial}=rate,times=combined?all:item.count;
    let index=0;
    tiers.forEach((tier,i)=>{if(tierStart(tier)<=times)index=i});
    item.tier=tiers[index];
    item.single=tiers.length===1&&times>1;
    item.serial=serial&&item.count<12&&tierStart(tiers[index])>=12;
    item.tax=tax;
    Object.assign(item,withTax(values[index],tax));
    return item.ex==null?{...item,reason:'この回数・版では設定なし'}:item;
  });
  const priced=items.filter(i=>!i.reason),sum=k=>priced.reduce((n,i)=>n+i[k],0);
  const every=k=>priced.reduce((n,i)=>n+i[k]*i.count,0);
  return {items,combined,units:units.length,times:all,priced:priced.length,ex:sum('ex'),inc:sum('inc'),
    allEx:every('ex'),allInc:every('inc'),
    // 全誌同じ回数ならその回数、違えば0
    even:units.every(i=>i.count===units[0].count)?units[0]?.count||count:0};
}
function quoteTable(q){
  const yen=n=>n.toLocaleString('ja-JP');
  const rows=q.items.map(i=>{
    const name=[i.name,i.variant].filter(Boolean).join('　'),size=i.label?.replace('／対向裏',''),count=i.count+'回';
    if(!i.reason)return {item:i,cells:[name,size,count+(i.tier===count?'':'（'+i.tier+'）'),yen(i.ex),yen(i.inc)],spans:[1,1,1,1,1]};
    return {item:i,muted:true,...(i.label?{cells:[name,size,count,i.reason],spans:[1,1,1,2]}:{cells:[name,i.reason],spans:[1,4]})};
  });
  rows.push({cells:['合計（'+q.priced+'誌・1回あたり）',yen(q.ex),yen(q.inc)],spans:[3,1,1],total:true});
  const pricedCount=q.items.reduce((n,i)=>n+(i.reason?0:i.count),0);
  rows.push({cells:['回数合計（'+q.priced+'誌'+(q.even?'×'+q.even+'回':'・計'+pricedCount+'回')+'）',yen(q.allEx),yen(q.allInc)],spans:[3,1,1],total:true});
  const names=list=>list.map(i=>i.name).join('、');
  const skipped=q.items.filter(i=>i.reason),serial=q.items.filter(i=>!i.reason&&i.serial),taxed=q.items.filter(i=>!i.reason&&i.tax==='税込'),single=q.items.filter(i=>!i.reason&&i.single);
  return {title:'料金のまとめ（円）',headers:['情報誌','サイズ','回数','税別','税込'],rows,notes:[
    ...(q.combined?['※複数誌割引：'+(q.even?q.units+'誌×'+q.even+'回＝合計':q.units+'誌の回数の合計')+q.times+'回の区分で計算']:[]),
    ...(q.items.some(i=>!i.reason&&i.tier!==i.count+'回')?['※回数に添えた「3〜5回」などは、単価に使った料金表の区分']:[]),
    ...(skipped.length?['※合計に含まない情報誌：'+names(skipped)]:[]),
    ...(taxed.length?['※'+names(taxed)+'は税込の資料のため、税別は税込から計算']:[]),
    ...(single.length?['※'+names(single)+'は回数別の料金表がないため、1回の料金で計算']:[]),
    ...(serial.length?['※'+(serial.length>3?serial.length+'誌（'+serial[0].name+'など）':names(serial))+'の12回料金は、資料では同じ版の12回連載が条件。適用できるか要確認']:[]),
    '※税込は消費税10%で計算。制作費・取材費・撮影費などが別にかかる場合があります'
  ]};
}
function priceTable(group,data,size,choices){
  if(!size)return null;
  const key=size.key??size.type+':'+(size.type==='job'?data.machijob:data.prices).columns[size.index];
  const sections=[];
  for(const {name} of group){
    const variants=vcOptions(name,data);
    if(!variants.length)continue;
    const option=variants.find(v=>v.label===choices?.get(name))||variants[0];
    const match=vcMatch(option,size.preferred||key)||vcMatch(option,key);
    const prefix=group.length>1||variants.length>1?option.label+'　':'';
    if(!match){sections.push({notice:noSize});continue}
    const {row,table}=match;
    const tax=option.source.tax;
    sections.push({title:prefix+row.size+taxTitle,headers:table.tiers,
      rows:taxRows(row.values,tax),notes:tax==='税込'?[taxNote]:[]});
  }
  if(sections.length){
    const matches=sections.filter(s=>!s.notice);
    if(!matches.length)return {notice:noSize};
    if(matches.length<sections.length){
      matches.push({notice:'その他の版（'+(sections.length-matches.length)+'版）　'+noSize});
      return {sections:matches};
    }
    return sections.length===1?sections[0]:{sections};
  }
  const options=group.flatMap(v=>currentKind(v)==='VC'?[]:priceOptions(v,data.prices));
  if(!options.length)return {notice:'料金は担当者に確認'};
  if(size.key)return {notice:noSize};
  const {type,index}=size,job=type==='job',plan=job?data.machijob:data.prices;
  const title=(job?'まちJOB ':'')+plan.columns[index]+'の料金'+taxTitle;
  const rows=[];
  for(const {label,rank,values} of options){
    if(options.length>1)rows.push({section:label+'（ランク'+rank+'）'});
    const prices=job?plan.ranks['DEF'.includes(rank)?'DEF':rank]:values;
    rows.push(...(prices[0][index]==='設定なし'?[{section:'この版では設定なし'}]:taxRows(prices.map(row=>row[index]),'税別')));
  }
  return {title,headers:tierLabels,rows,notes:[tierNote]};
}
function scheduleTable(m,today){
  const entries=m.months.flatMap(g=>g.rows);
  const multi=m.months.some(g=>g.rows.length>1);
  const start=entries.some(e=>e.start&&e.start!==e.publish);
  const keys=['deadline','close',...(start?['start']:[]),'publish'];
  const headers=[multi?'区分':'月号','申込締切','校了日',...(start?['配布開始']:[]),'発行日'];
  const years=[...new Set(m.months.map(g=>g.month.slice(0,4)+'年'))];
  const rows=[],expired=[],reviews=[],notes=new Set(),labels=new Map();
  let next=0;
  function short(name){
    if(labels.has(name))return labels.get(name);
    const week=name.match(/^ちいき新聞\s+(\d+w)$/);
    let value;
    if(week)value=week[1];
    else if(/^まるごと生活情報[①②]$/.test(name))value=name.at(-1);
    else if(name.normalize('NFKC').endsWith('第2または第3木曜'))value='木曜';
    else if(name.endsWith('最終火曜'))value='火曜';
    else if(name==='HANAMARUポスティング版')value='ポスト';
    else if(name==='はなまる設置版')value='設置';
    else value=Array.from(name).length<=6?name:String.fromCharCode(65+next++);
    labels.set(name,value);
    return value;
  }
  for(const {month,rows:issues} of m.months){
    const title=(years.length>1?month.slice(2,4)+'/':'')+Number(month.slice(5))+'月号';
    if(multi)rows.push({section:title,monthStart:true});
    for(const e of issues){
      const label=multi?short(e.label):title;
      const dates=keys.map(k=>{
        if(e[k])return compactDate(e[k]);
        const text=dateText(e,k);
        return ['※要確認','未定','なし','未記入'].includes(text)?text:'未記入';
      });
      const row={cells:[label,...dates],expired:e.expired,monthStart:!multi};
      if(today)row.soon=[false,...keys.map(k=>{
        const days=(Date.parse(e[k])-Date.parse(today))/86400000;
        return days>=0&&days<=7;
      })];
      rows.push(row);
      if(e.expired)expired.push(title+(multi?' '+label:''));
      if(e.deadline&&e.deadlineRule)notes.add('※申込締切は'+e.deadlineRule+'で計算');
      if(dates[0]==='※要確認')notes.add('※申込締切の「※要確認」は、カレンダーに記載がありません');
      if(e.flags.length)reviews.push(reviewText(e));
    }
  }
  if(labels.size){
    const meanings=[...labels].filter(([,value])=>!/^\d+w$/.test(value)).map(([name,value])=>{
      if(value==='木曜')return '木曜＝第2または第3木曜の発行（'+name+'）';
      if(value==='火曜')return '火曜＝最終火曜の発行（'+name+'）';
      return value+'＝'+name;
    });
    const legend=meanings.join('、').replace('ポスト＝HANAMARUポスティング版','ポスト＝ポスティング版');
    if(legend)notes.add('※'+legend+(labels.has('HANAMARUポスティング版')?'（ポストの原表記はHANAMARUポスティング版）':''));

  }
  if(expired.length)notes.add('※'+expired.join('、')+'の申込締切は過ぎています');
  if(currentKind(m)==='VC'||(m.name.startsWith('ゆいまる')&&entries.some(e=>e.month>='2027-02')))
    notes.add('※校了日はデータ入稿の締切日です');
  if(m.short)notes.add('※この先は未掲載');
  return {title:years.join('〜'),headers,rows,notes:[...notes],
    reviews:reviews.concat(m.reviews.map(e=>reviewText(e,true)))};
}
function summaryGroup(group,data,size,choices){
  const m=group[0],kind=currentKind(m);
  const editions=group.map(v=>({
    key:mediaKey(v),name:v.name,copies:v.copies.toLocaleString('ja-JP')+'部',
    region:'配布地域　'+regionText(v),
    notes:[...(v.name.startsWith('Wao!Club')?['ガイド原文　'+v.region]:[]),
      ...(v.partial.length?['一部地域のみ　'+v.partial.join('、')]:[])]
  }));
  const notes=[...new Set(group.flatMap(v=>v.notes))];
  return {heading:headingFor(group),kind,editions,notes,calendar:scheduleTable(m),rates:priceTable(group,data,size,choices)};
}
// まとめた情報誌の日程を、1誌1行・月号を横並びの表にする。
// startの月号から最大3か月が選べる範囲で、wantedはそのうち表示する月号(なければ範囲の全部)。
// 1つの月に何度も出る情報誌は、日程が同じものを1つの見出しに並べて週ごとの行にする。
function planTable(media,wanted,start){
  media=media.map(m=>({...m,months:m.allMonths}));
  const all=[...new Set(media.flatMap(m=>m.months.map(g=>g.month)))].sort();
  const first=Math.max(0,all.indexOf(start)),range=all.slice(first,first+3);
  const kept=range.filter(k=>wanted?.includes(k)),shown=kept.length?kept:range;
  const label=(k,i,list)=>(i&&list[i-1].slice(0,4)===k.slice(0,4)?'':k.slice(0,4)+'年')+Number(k.slice(5))+'月号';
  const blank={text:'―'},notes=[],single=[],grouped=new Map(),facts=new Map();
  const fact=(text,name)=>facts.set(text,(facts.get(text)||new Set()).add(name));
  let expired=false,missing=false,suspended=false,unknown=false,flagged=[],vc=false;
  for(const m of media){
    const table=scheduleTable(m),dated=table.rows.filter(r=>r.cells),byMonth=new Map();
    let n=0;
    for(const g of m.months)byMonth.set(g.month,g.rows.map(e=>({e,row:dated[n++]})));
    const cells=({e,row})=>[row.cells[1],row.cells[2],row.cells.at(-1)].map((text,i)=>({text,expired:!i&&e.expired}));
    const visible=shown.flatMap(k=>byMonth.get(k)||[]);
    if(visible.some(v=>v.e.expired))expired=true;
    if(visible.some(v=>v.row.cells[1]==='※要確認'))unknown=true;
    if(visible.some(v=>v.e.flags.length))flagged.push(m.name);
    if(visible.length&&currentKind(m)==='VC')vc=true;
    for(const v of visible){
      if(v.e.deadline&&v.e.deadlineRule)fact('申込締切は'+v.e.deadlineRule+'で計算',m.name);
      if(v.e.start&&v.e.start!==v.e.publish)fact('発行日と別に配布開始日あり',m.name);
    }
    if(visible.length&&m.months.some(g=>g.rows.length>1)){
      const labels=[...new Set(visible.map(v=>v.row.cells[0]))].sort();
      const rows=labels.map(name=>({name,cells:shown.flatMap(k=>{
        const hit=(byMonth.get(k)||[]).find(v=>v.row.cells[0]===name);
        return hit?cells(hit):[blank,blank,blank];
      })}));
      for(const note of table.notes)if(note.includes('＝')&&!notes.includes(note))notes.push(note);
      const key=JSON.stringify(rows),group=grouped.get(key)||{names:[],rows};
      group.names.push(m.name);
      grouped.set(key,group);
    }else single.push({name:m.name,start:true,cells:shown.flatMap(k=>{
      const hit=byMonth.get(k)?.[0];
      if(hit)return cells(hit);
      if(m.issues.some(e=>e.month===k&&e.status==='suspended')){
        suspended=true;
        return Array(3).fill({text:'休刊'});
      }
      missing=true;
      return [blank,blank,blank];
    })});
  }
  const list=names=>names.length>3?names.slice(0,3).join('、')+'など'+names.length+'誌':names.join('、');
  if(expired)notes.push('※灰色の申込締切は過ぎています');
  if(unknown)notes.push('※「※要確認」は、カレンダーに申込締切の記載がありません');
  for(const [text,names] of facts)notes.push('※'+list([...names])+'：'+text);
  if(vc)notes.push('※VC誌の校了日はデータ入稿の締切日です');
  if(flagged.length)notes.push('※日程に要確認の注記あり（各誌の表を参照）：'+flagged.join('、'));
  if(suspended)notes.push('※「休刊」の月号は発行されません');
  if(missing)notes.push('※「―」は未掲載、または校了済みの月号');
  return {start:all[first],starts:all.map((key,i)=>({key,label:all[0].slice(0,4)===all.at(-1).slice(0,4)?Number(key.slice(5))+'月号':label(key,i,all)})),
    months:range.map((key,i)=>({key,label:label(key,i,range),on:shown.includes(key)})),heads:shown.map(label),
    rows:[...single,...[...grouped.values()].flatMap(g=>[{section:g.names.join('、'),start:true},...g.rows])],notes};
}
if(typeof module!=='undefined')module.exports={vcOptions,tierStart,planTable,quote,quoteTable,withTax,assignColors,labelInk,search,normalize,schedule,localDay,groupEditions,priceOptions,expandMedia,mediaKey,resolveMedia,summaryGroup};
