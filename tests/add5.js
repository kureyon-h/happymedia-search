'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const data=require('../site/data.json'),s=require('../site/search'),x=require('../site/export');
const day='2026-12-23',keys=data.media.map(s.mediaKey),index=new Map(data.media.map(m=>[s.mediaKey(m),m]));
const media=s.resolveMedia(keys,index,data,day);
const read=f=>fs.readFileSync(__dirname+'/../site/'+f,'utf8');
class Element{
  constructor(tag){this.tag=tag;this.replaceChildren()}
  append(el){this.children.push(el)}
  replaceChildren(){this.children=[];this.textContent=''}
  setAttribute(k,v){this[k]=v}
  focus(){this.focused=true}
  scrollIntoView(){}
  scrollTo(x,y){this.scrollTop=y}
  getBoundingClientRect(){return {top:0}}

  all(tag){return [...(this.tag===tag?[this]:[]),...this.children.flatMap(e=>e.all(tag))]}
  get innerText(){return [this.textContent,...this.children.map(e=>e.innerText)].join(' ')}
  getContext(){return {measureText:t=>({width:Array.from(t).length*30}),fillText(){},fillRect(){}}}
  toBlob(fn,type){assert.equal(type,'image/png');assert.equal(this.width,1080);assert.ok(this.height<=4000);fn(new Blob(['mock']))}
}
async function boot(saved={},download=null){
  // checkedMediaは試験用に、開いた後で選んだことにする情報誌。
  const picked=saved.checkedMedia;
  const nodes={},form=new Element('form'),revoked=[];
  const classes=new Set();
  const document={body:{classList:{toggle(name,on){if(on)classes.add(name);else classes.delete(name)}}},getElementById:id=>nodes[id]??=new Element(id),createElement:t=>new Element(t),querySelector:()=>form};
  let snapshot,ready,calls=0;
  const wide={matches:true,addEventListener(event,fn){this.resize=fn}};
  const window={matchMedia:()=>wide,scrollY:123,scrollTo(x,y){this.scrollY=y},claude:{hot:{snapshot:f=>snapshot=f,ready:f=>ready=f},
    use(name){assert.equal(name,'downloads');calls++;return download}}};
  const ctx=vm.createContext({document,window,fetch:async()=>({json:async()=>data}),navigator:{},
    localStorage:{getItem:k=>saved[k],removeItem:k=>{delete saved[k]},setItem:(k,v)=>saved[k]=v},clearTimeout,setTimeout,
    URL:{createObjectURL:()=> 'blob:test',revokeObjectURL:u=>revoked.push(u)}});
  const run=code=>vm.runInContext(code,ctx);
  run(read('search.js'));run(read('export.js'));run("localDay=()=> '2026-12-23'");
  run(read('index.html').split('<script>')[1].split('</script>')[0]);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls,1);
  // 開いた直後は、前回の検索語も選択も残っていない。
  assert.ok(!nodes.q.value&&run('checked.length')===0&&!nodes.results.all('article').length);
  assert.ok(!('lastQuery' in saved)&&!('checkedMedia' in saved));
  if(picked?.startsWith('['))run('changeChecked(valid('+picked+').slice(0,50))');
  return {...nodes,classes,wide,window,snapshot,ready,run,revoked,search(q){nodes.q.value=q;form.onsubmit({preventDefault(){}})}};
}
const button=(el,t)=>el.all('button').find(b=>b.textContent===t||b.children.some(c=>c.className==='wideText'&&c.textContent===t));
function check(el){el.checked=true;el.onchange()}
function checkPhone(card,m,normal){
  const has=(el,cls)=>el.className?.split(' ').includes(cls);
  const months=card.all('section').filter(el=>has(el,'month'));
  assert.equal(months.length,m.months.length,m.name);
  const found=[];
  months.forEach((month,i)=>{
    const group=m.months[i];
    const rows=month.all('div').filter(el=>has(el,'row'));
    assert.equal(rows.length,group.rows.length);
    const weekly=has(month,'weekly');
    const columns=month.children.find(el=>has(el,'columns'));
    rows.forEach((row,j)=>{
      const issue=group.rows[j];
      const lines=row.children.filter(el=>has(el,'date'));
      const start=weekly?columns.children.length===5:issue.start&&issue.start!==issue.publish;
      assert.equal(lines.length,start?4:3,m.name);
      const keys=['deadline','close','publish'];
      if(start)keys.splice(weekly?2:3,0,'start');
      assert.deepEqual(lines.map(line=>line.children[0].children[1].textContent),
        keys.map(k=>({deadline:'申込締切',close:'校了日',start:'配布開始',publish:'発行日'})[k]));
      lines.forEach((line,k)=>{
        const val=line.children.find(el=>has(el,'value')).textContent;
        const iso=issue[keys[k]];
        if(!iso)return;
        assert.match(val,/^\d+\/\d+\(.\)$/);
        found.push(val.replace('(','（').replace(')','）'));
        const days=(Date.parse(iso)-Date.parse(day))/86400000;
        if(weekly)assert.equal(!!has(line,'soon'),days>=0&&days<=7);
        if(!k&&days<0)assert.ok(line.children.some(el=>el['aria-label']==='申込締切済み'));
      });
    });
  });
  assert.deepEqual(found.sort(),normal,m.name);
  const notes=card.all('p').filter(el=>has(el,'phoneText')).map(el=>el.textContent);
  const calendar=s.summaryGroup([m],data).calendar;
  for(const phrase of ['校了日はデータ入稿の締切日です','校了日の5日前で計算']){
    assert.equal(notes.filter(t=>t.includes(phrase)).length,Number(calendar.notes.some(t=>t.includes(phrase))),m.name);
  }
}
async function main(){
  const saved={recentMedia:'{',checkedMedia:'bad',lastQuery:'一宮市'};
  let ui=await boot(saved);
  assert.ok(ui.recent.hidden);
  for(let n=12;n<=19;n++)assert.equal(ui.run('headingSize('+n+'*16,size=>16*size)'),Math.max(13,Math.min(18,n)));
  const long=media.find(m=>m.name==='mydo三島市・清水町・長泉町・裾野市版');
  const em=Array.from(long.name).reduce((w,c)=>w+(/[a-z]/.test(c)?0.6:1),0);
  for(const width of [320,375,390,600]){
    const available=width-24-44;
    const size=ui.run('headingSize('+available+',n=>n*'+em+')');
    assert.ok(size>=13&&size<=18);
    assert.ok(size===13||size*em<=available);
    assert.ok(size===18||(size+1)*em>available);
  }
  for(let n=14;n<=22;n++){
    assert.equal(ui.run('headingSize('+n+'*16,size=>16*size,20,16)'),Math.max(16,Math.min(20,n)));
  }
  const sample=await boot();
  sample.search('千葉県船橋市');
  const cards=sample.results.all('article');
  assert.equal(cards.length,8);
  assert.equal(sample.results.all('div').filter(el=>el.className==='edition').length,0);
  const child=(node,name)=>node.children.find(e=>e.className===name);
  for(const band of cards){
    assert.equal(band.className,'band tabular');
    assert.match(band.all('h3')[0].textContent,/^ちいき新聞.+版$/);
    assert.equal(child(child(band,'schedule'),'grid').children.length,3);
    assert.ok(child(band,'rates'));
    assert.equal(child(band,'lists').all('details').length,2);
    assert.equal(band.all('input').length,1);
  }
  sample.search('くれよん');
  assert.equal(sample.results.all('article').length,6);
  for(const card of sample.results.all('article')){
    assert.equal(card.className,'band');
    assert.ok(child(card,'rates'));
    assert.equal(child(card,'lists').all('details').length,2);
    assert.ok(child(card,'information')&&child(card,'schedule'));
  }
  for(const q of ['一宮市','大垣市','一宮市'])ui.search(q);
  const history=()=>JSON.parse(saved.recentMedia);
  assert.deepEqual(history(),[['愛知県|くれよん一宮・稲沢版'],['岐阜県|Wao!Club南東版・北西版']]);
  ui.search('くれよん');
  assert.equal(history().length,2);
  const details=ui.results.all('details').find(d=>d.all('table').length);
  details.open=true;details.ontoggle();
  assert.equal(history()[0].length,1);
  assert.equal(history().length,3);
  const chip=ui.recent.all('button')[2];
  chip.onclick();
  assert.equal(ui.q.value,'くれよん');
  assert.equal(ui.recent.all('button')[2],chip);
  assert.equal(ui.results.all('h2')[0].textContent,chip.textContent);
  for(const m of media.slice(0,13))ui.search(m.name);
  assert.equal(history().length,10);
  assert.ok(!history().flat().includes(keys[0]));
  for(const q of ['一宮市','むなふ','ちいき新聞船橋東版','ちいき新聞船橋北版']){
    ui.search(q);check(ui.results.all('input')[0]);
  }
  assert.equal(ui.run('checked.length'),4);
  const before=saved.recentMedia;
  // 開き直すと空、画面更新(hot)では選択を引き継ぐ。
  const kept=ui.snapshot();
  ui=await boot(saved);
  assert.ok(ui.bar.hidden);
  ui.ready({checked:kept.checked});
  assert.equal(saved.recentMedia,before);
  button(ui.bar,'まとめを見る').onclick();
  assert.equal(ui.bundle.all('article').length,4);
  assert.deepEqual(child(ui.bundle,'summaryCards').children,ui.bundle.all('article'));
  assert.ok(child(child(ui.bundle,'price-size'),'preview'));
  assert.equal(ui.bundle.all('h2')[0].textContent,'まとめ　4誌');
  assert.ok(ui.bundle.all('h2')[0].focused);
  const picker=ui.bundle.all('select')[0];
  assert.equal(picker.value,'ad:本文1P');
  const quoteBox=child(ui.bundle,'quote');
  assert.match(quoteBox.innerText,/合計（2誌・1回あたり） 1,023,000 1,125,300/);
  const named=t=>quoteBox.all('select').find(e=>e['aria-label']===t);
  const counts=named('掲載回数');
  counts.value='6';counts.onchange();
  assert.match(quoteBox.innerText,/ 768,000 844,800.*回数合計（2誌×6回） 4,608,000 5,068,800/);
  const combine=()=>quoteBox.all('input')[0];
  assert.ok(!combine().checked);
  combine().checked=true;combine().onchange();
  assert.match(quoteBox.innerText,/合計（2誌・1回あたり） 621,000 .*2誌×6回＝合計12回/);
  assert.equal(ui.snapshot().quoteCombined,true);
  combine().checked=false;combine().onchange();
  assert.match(quoteBox.innerText,/ 768,000 844,800/);
  // 枠内のサイズ切り替えは、上の選択欄と料金表にも反映する。
  const inner=named('全誌のサイズを一括で変更');
  assert.equal(inner.value,'ad:本文1P');
  inner.value='ad:表4';inner.onchange();
  assert.equal(picker.value,'ad:表4');
  assert.equal(named('全誌のサイズを一括で変更').value,'ad:表4');
  assert.match(quoteBox.innerText,/くれよん一宮・稲沢版 表4/);
  named('全誌のサイズを一括で変更').value='ad:本文1P';named('全誌のサイズを一括で変更').onchange();
  assert.match(quoteBox.innerText,/ 768,000 844,800/);
  const own=quoteBox.all('select').find(e=>e['aria-label']==='ちいき新聞船橋東版のサイズ');
  own.value=own.children.find(o=>o.textContent==='全面').value;own.onchange();
  assert.match(quoteBox.innerText,/合計（4誌/);
  // 1誌だけ回数を変えられ、一括の回数を選ぶと揃う。
  const times=()=>named('くれよん一宮・稲沢版の回数');
  assert.equal(times().value,named('掲載回数').value);
  times().value='3';times().onchange();
  assert.equal(times().value,'3');
  assert.match(quoteBox.innerText,/くれよん一宮・稲沢版 本文1P.*? 3回 3〜5回 [^,]* 506,000 556,600/);
  assert.match(quoteBox.innerText,/回数合計（4誌・計21回）/);
  combine().checked=true;combine().onchange();
  assert.match(quoteBox.innerText,/くれよん一宮・稲沢版 本文1P.*? 3回 12回以上 [^,]* 388,000 426,800/);
  assert.match(quoteBox.innerText,/4誌の回数の合計21回の区分/);
  combine().checked=false;combine().onchange();
  named('掲載回数').value='6';named('掲載回数').onchange();
  assert.equal(times().value,'6');
  // スケジュールのまとめは月号を選べ、最後の1つは外せない。
  const planBox=child(ui.bundle,'plan'),boxesOf=()=>planBox.all('input');
  assert.deepEqual(boxesOf().map(b=>b.checked),[true,true,true]);
  for(const i of [1,2]){boxesOf()[i].checked=false;boxesOf()[i].onchange()}
  assert.deepEqual(boxesOf().map(b=>[b.checked,b.disabled]),[[true,true],[false,false],[false,false]]);
  assert.doesNotMatch(planBox.all('table')[0].innerText,/3月号|4月号/);
  assert.deepEqual([...ui.snapshot().planMonths],['2027-02']);
  // 開始の月号を変えると、そこから3か月分になる。
  const from=planBox.all('select')[0];
  from.value='2027-05';from.onchange();
  assert.deepEqual(boxesOf().map(b=>b.checked),[true,true,true]);
  assert.match(planBox.all('table')[0].innerText,/5月号.*6月号.*7月号/);
  assert.equal(ui.snapshot().planStart,'2027-05');
  // 1誌だけサイズを変えると、その行と上のカードだけが変わる。一括で変えると揃う。
  const one=()=>named('くれよん一宮・稲沢版のサイズ');
  assert.equal(one().value,'ad:本文1P');
  one().value='ad:本文1/2P';one().onchange();
  assert.match(quoteBox.innerText,/くれよん一宮・稲沢版 本文1\/2P/);
  assert.match(quoteBox.innerText,/むなふ 本文1P/);
  assert.match(ui.bundle.all('article')[0].innerText,/本文1\/2Pの料金/);
  assert.match(ui.bundle.all('article')[1].innerText,/本文1Pの料金/);
  const all=named('全誌のサイズを一括で変更');
  all.value='ad:本文1P';all.onchange();
  assert.match(quoteBox.innerText,/くれよん一宮・稲沢版 本文1P/);
  assert.equal(named('ちいき新聞船橋東版のサイズ').children.find(o=>o.value===named('ちいき新聞船橋東版のサイズ').value).textContent,'全面');
  picker.value='ad:本文1P';picker.onchange();
  assert.match(ui.bundle.innerText,/639,000.*388,000.*384,000.*全面（円/);
  assert.equal(ui.snapshot().summary,true);
  const article=ui.bundle.all('article')[0];
  ui.mobile.onclick();
  assert.ok(ui.classes.has('phone'));
  assert.equal(ui.mobile['aria-pressed'],'true');
  assert.equal(ui.viewport.scrollTop,123);
  ui.viewport.scrollTop=245;
  ui.desktop.onclick();
  assert.equal(ui.window.scrollY,245);
  assert.equal(ui.bundle.all('article')[0],article);
  assert.equal(ui.bundle.all('select')[0],picker);
  ui.mobile.onclick();
  assert.equal(ui.snapshot().mobile,true);
  ui.wide.matches=false;
  ui.wide.resize();
  assert.ok(!ui.classes.has('phone'));
  ui.wide.matches=true;
  ui.wide.resize();
  assert.ok(ui.classes.has('phone'));
  ui.viewport.scrollTop=123;
  ui.ready(ui.snapshot());
  assert.equal(ui.bundle.hidden,false);
  assert.ok(ui.classes.has('phone'));
  ui.desktop.onclick();
  ui.window.scrollY=0;
  button(ui.bundle,'検索結果に戻る').onclick();
  assert.equal(ui.window.scrollY,123);
  button(ui.bar,'全部外す').onclick();
  button(ui.bar,'元に戻す').onclick();
  assert.equal(ui.run('checked.length'),4);
  ui=await boot();
  ui.search('千葉県船橋市');
  const boxes=ui.results.all('input');
  assert.equal(boxes.length,8);
  assert.ok(!ui.bar.hidden);
  // ボタンは検索結果の見出しと同じ行に置く。
  assert.ok(ui.results.all('div').find(d=>d.className==='headLine').children.includes(ui.bar));
  button(ui.bar,'全部追加').onclick();
  assert.ok(boxes.every(b=>b.checked));
  assert.equal(button(ui.bar,'全部追加'),undefined);
  button(ui.bar,'全部外す').onclick();
  assert.ok(button(ui.bar,'元に戻す')&&button(ui.bar,'全部追加'));
  assert.ok(boxes.every(b=>!b.checked));
  for(const box of boxes)check(box);
  assert.ok(boxes.every(b=>b.checked));
  boxes[2].checked=false;
  boxes[2].onchange();
  button(ui.bar,'まとめを見る').onclick();
  assert.equal(ui.bundle.all('article').length,7);
  assert.equal(ui.bundle.all('table').length,9);
  assert.equal(ui.bundle.all('button').filter(b=>b.textContent==='外す').length,7);
  button(ui.bundle,'外す').onclick();
  assert.match(ui.bundle.innerText,/まとめ　6誌/);
  ui=await boot({recentMedia:JSON.stringify([['愛知県|くれよん江南・大口・扶桑版','愛知県|くれよん岩倉・北名古屋版']])});
  assert.ok(button(ui.recent,'くれよん江南・大口・扶桑版')&&button(ui.recent,'くれよん岩倉・北名古屋版'));
  ui=await boot({checkedMedia:JSON.stringify(['gone',...keys.slice(0,50)])});
  ui.search(media.at(-1).name);check(ui.results.all('input')[0]);
  assert.match(ui.results.innerText,/50誌まで/);
  console.log('Node OK: 履歴・破損値・4誌4枠・料金・hot・復元・50誌上限');
  ui=await boot({priceSize:'ad:本文1P',checkedMedia:JSON.stringify(['愛知県|くれよん一宮・稲沢版'])});
  button(ui.bar,'まとめを見る').onclick();
  assert.equal(button(ui.bar,'まとめを見る'),undefined);
  assert.equal(ui.bundle.all('select')[0].value,'ad:本文1P');
  assert.match(ui.bundle.innerText,/639,000.*388,000/);
  button(ui.bundle,'検索結果に戻る').onclick();
  assert.ok(button(ui.bar,'まとめを見る'));
  assert.equal(media.length,170);
  checkModels(ui);
  const blocks=[];
  const warnings=el=>['div','p','small'].flatMap(tag=>el.all(tag).filter(n=>n.textContent.startsWith('要確認　')).map(n=>n.textContent)).sort();
  const tokens=t=>t.match(/[!-~]+/g)||[];
  for(const word of ['11/7(11/31)','1,278,000','120,000']){
    const wrapped=x.lines('あいうえお'+word+'、続き。',180,24,false);
    assert.ok(wrapped.some(t=>t.includes(word)));
    assert.ok(wrapped.every(t=>! /^[、。）・]/.test(t)));
  }
  for(const m of media){
    ui.search(m.name);
    const card=ui.results.all('article').find(a=>a.all('h3')[0].textContent===m.name||a.all('b').some(b=>b.textContent===m.name));
    const normal=child(card,'schedule').all('strong').map(e=>e.textContent);
    const g=s.summaryGroup([m],data,{type:'ad',index:data.prices.columns.indexOf('本文1P')});
    const rows=x.rowsFor(g);
    blocks.push(rows);
    const runs=rows.flatMap(r=>r.runs);
    const text=runs.map(r=>r.text).join('');
    assert.equal(rows.filter(r=>r.type==='schedule').length,1,m.name);
    assert.equal(runs.filter(t=>t.text==='申込締切').length,1,m.name);
    assert.ok(runs.every(t=>t.size>=24&&!/^[、。）・]/.test(t.text)),m.name);
    const numeric=t=>tokens(t).filter(w=>/\d/.test(w));
    for(const row of rows){
      const parts=row.runs.map(t=>t.text);
      if(['edition','review','info','price'].includes(row.type))
        assert.deepEqual(parts.flatMap(numeric),numeric(parts.join('')),m.name);
    }
    const issues=rows.filter(r=>r.type==='issue');
    const expected=g.calendar.rows.filter(r=>r.cells);
    assert.deepEqual(issues.map(r=>r.runs.map(t=>t.text)),expected.map(r=>r.cells));
    assert.equal(rows.filter(r=>r.type==='tiers').length,g.rates.rows?1:0);
    const amounts=g.rates.rows?.flatMap(r=>r.cells||[])||[];
    assert.deepEqual(rows.filter(r=>r.type==='amount').flatMap(r=>r.runs.map(t=>t.text)),amounts);
    for(const v of g.editions)assert.ok(runs.some(t=>t.text.includes(v.copies.slice(0,-1))),m.name);
    if(m.name==='むなふ'){
      const height=x.paginate([rows])[0].height;
      assert.ok(height<=960,String(height));
      console.log('Node OK: むなふ 本文1P '+height+'px');
    }
    if(m.name.startsWith('ちいき新聞'))assert.doesNotMatch(text,/9\/\/18/);
    assert.doesNotMatch(text,/undefined|null|NaN/);
    for(const [name,word] of [['宮古ストーリー','未定'],['GiFUTO','※要確認']])
      if(m.name.startsWith(name))assert.ok(text.includes(word),name);
    if(m.name==='んだっちゃ！'){
      assert.doesNotMatch(text,/要確認/);
      // フラグのある号が表示対象だった時点でも画像を検証する。
      const issue=m.issues.find(e=>e.flags.length);
      const earlier={...m,...s.schedule(m,issue.deadline)};
      const prior=x.rowsFor(s.summaryGroup([earlier],data));
      assert.ok(prior.some(r=>r.type==='review'&&r.runs.map(t=>t.text).join('').includes(issue.flags[0])));
    }
    ui.run('changeChecked('+JSON.stringify([s.mediaKey(m)])+');showSummary()');
    const dates=values=>values.filter(v=>/^\d+\/\d+\(.\)$/.test(v)).map(v=>v.replace('(','（').replace(')','）')).sort();
    const starts=card.all('small').map(e=>e.textContent).filter(v=>v.startsWith('配布開始 ')).map(v=>v.slice(5));
    const allDates=normal.concat(starts).sort();
    checkPhone(card,m,allDates);
    assert.deepEqual(dates(ui.bundle.all('td').map(e=>e.textContent)),allDates,m.name);
    assert.deepEqual(dates(runs.map(t=>t.text)),allDates,m.name);
    assert.deepEqual(warnings(ui.bundle),warnings(card),m.name);
    assert.deepEqual(rows.filter(r=>r.type==='review').map(r=>r.runs.map(t=>t.text).join('')).sort(),warnings(card),m.name);
    for(const note of ['申込締切は過ぎています','この先は未掲載','一部地域のみ','要確認','未定','※要確認']){
      if(ui.bundle.innerText.includes(note))assert.ok(text.includes(note),m.name+note);
    }
  }
  const pages=x.paginate(blocks.slice(0,50));
  assert.ok(pages.length>1&&pages.every(p=>p.height<=4000));
  for(const page of pages){
    const count=page.rows.filter(r=>r.type==='heading').length;
    assert.equal(page.height,136+48*count+page.rows.reduce((h,r)=>h+r.height,0));
  }
  assert.deepEqual(pages.flatMap(p=>p.rows),blocks.slice(0,50).flat());
  for(const group of s.groupEditions(media)){
    const rows=x.rowsFor(s.summaryGroup(group,data));
    assert.ok(x.paginate([rows]).every(p=>p.height<=4000));
  }
  console.log('Node OK: '+media.length+'誌の通常・まとめ・画像の日付と要確認、見出し・折り返し、50誌 '+pages.length+'枚');
  for(const [result,message] of [[{saved:true},'保存しました'],[{code:'declined'},'保存を取りやめました'],
    [{code:'rate_limited'},'少し待ってからもう一度押してください'],[{code:'unavailable'},''],[null,'']]){
    const calls=[];
    ui=await boot({checkedMedia:JSON.stringify([keys[0]])},result&&{save:async args=>{calls.push(args);return result}});
    button(ui.bar,'まとめを見る').onclick();
    const generate=button(ui.bundle,'画像で保存');
    await Promise.all([generate.onclick(),generate.onclick()]);
    assert.equal(calls.length,result?1:0);
    if(result)assert.equal(calls[0].filename,'情報誌スケジュール_2026-12-23.png');
    assert.ok(ui.bundle.innerText.includes(message));
    assert.match(ui.bundle.innerText,/画像を長押し/);
    assert.equal(button(ui.bundle,'この画像を保存').hidden,!message);
    ui.search('一宮市');
    assert.deepEqual(ui.revoked,['blob:test']);
  }
  // 料金とスケジュールは、それぞれ別の画像として保存する。
  const saved2=[];
  ui=await boot({checkedMedia:JSON.stringify(keys.slice(0,3))},{save:async args=>{saved2.push(args.filename);return {saved:true}}});
  button(ui.bar,'まとめを見る').onclick();
  for(const name of ['quote','plan']){
    const box=child(ui.bundle,name),go=button(box,'画像保存');
    await go.onclick();
    assert.equal(box.all('img').length,1);
    assert.equal(ui.bundle.all('img').length,1);
    assert.equal(go.textContent,'画像保存');
    assert.ok(!go.disabled);
  }
  assert.deepEqual(saved2,['料金のまとめ_2026-12-23.png','スケジュールのまとめ_2026-12-23.png']);
  // ×は入力だけを消し、検索結果とまとめの選択は残す。
  ui=await boot({checkedMedia:JSON.stringify(keys.slice(0,3))});
  ui.search('千葉県船橋市');
  ui.clear.onclick();
  assert.equal(ui.q.value,'');
  assert.ok(ui.q.focused);
  assert.equal(ui.results.all('article').length,8);
  assert.equal(ui.run('checked.length'),3);
  // まとめの表は、文字色が切り替わるダークモードで背景だけ明るく固定しない。
  for(const [rule] of read('index.html').matchAll(/\.(?:plan|quote)Table[^{}]*\{[^}]*background:#[^}]*\}/g))
    assert.match(rule,/[;{]color:#/,rule);
  let auto=0;
  ui=await boot({checkedMedia:JSON.stringify(keys.slice(0,50))},{save:async()=>{auto++}});
  button(ui.bar,'まとめを見る').onclick();
  await button(ui.bundle,'画像で保存').onclick();
  assert.equal(auto,0);
  const previews=ui.bundle.all('img');
  assert.ok(previews.length>1&&previews.every(img=>img.alt&&img.src.startsWith('blob:')));
  const files=await ui.run("mediaExport.images(resolveMedia(checked,index,data,today).map(m=>summaryGroup([m],data)),today,data.asOf)");
  assert.ok(files.length>1);
  files.forEach((file,i)=>assert.equal(file.filename,'情報誌スケジュール_2026-12-23_'+(i+1)+'.png'));
  const large=[{text:'title',height:48},...Array.from({length:3},(_,i)=>({monthStart:true,text:String(i),height:1700}))];
  const split=x.paginate([large]);
  assert.equal(split.length,2);
  assert.deepEqual(split.flatMap(p=>p.rows.filter(r=>r.monthStart)),large.slice(1));
  console.log('Node OK: スマホ170誌の日付・行数・直近日・注記、見出しの段階・版名と読み上げ');
  console.log('Node OK: 版の一括追加・個別解除・複数枚の手動保存と連番・月号分割');
  console.log('Node OK: downloads 5通り・二重押し防止・URL解放（模擬canvas）');
}
function checkModels(ui){
  const sizes=[null,...[data.prices,data.machijob].flatMap((plan,i)=>
    plan.columns.map((_,index)=>({type:i?'job':'ad',index})))];
  assert.equal(sizes.length,17);
  const base=media[0],issue=base.months[0].rows[0];
  const labels=['試験版','新しい区分その一','新しい区分その二'];
  const months=['2026-12','2027-01'].map(month=>({month,rows:labels.map(label=>({...issue,label,month}))}));
  const sample=s.summaryGroup([{...base,months}],data).calendar;
  assert.equal(sample.title,'2026年〜2027年');
  assert.deepEqual(sample.rows.filter(r=>r.section).map(r=>r.section),['26/12月号','27/1月号']);
  assert.deepEqual(sample.rows.filter(r=>r.cells).map(r=>r.cells[0]),['試験版','A','B','試験版','A','B']);
  for(const label of labels)assert.ok(sample.notes.some(n=>n.includes(label)));
  const html=read('index.html');
  assert.match(html,/table\{table-layout:fixed/);
  assert.match(html,/td,th\{height:44px;[^}]*white-space:nowrap/);
  assert.match(html,/container-type:inline-size/);
  assert.match(html,/position:sticky;left:0/);
  assert.doesNotMatch(html,/\dvw|<iframe/);
  const render=ui.run('(box,model)=>renderTable(box,model)');
  // 半角英数字は0.6em、半角の区切り記号は1/3em。
  const em=text=>Array.from(text).reduce((n,c)=>n+(/[a-z0-9]/i.test(c)?.6:/[(),/]/.test(c)?1/3:1),0);
  for(const m of media)for(const size of sizes){
    const g=s.summaryGroup([m],data,size);
    const rows=x.rowsFor(g);
    const vc=data.vcPrices.some(v=>v.media.includes(m.name));
    if(size&&g.rates.rows&&!vc){
      const plan=size.type==='ad'?data.prices:data.machijob;
      const amounts=s.priceOptions(m,data.prices).flatMap(o=>{
        const prices=size.type==='ad'?o.values:plan.ranks['DEF'.includes(o.rank)?'DEF':o.rank];
        return prices[0][size.index]==='設定なし'?[]:[prices.map(r=>r[size.index].toLocaleString('ja-JP')),prices.map(r=>Math.floor(r[size.index]*11/10).toLocaleString('ja-JP'))].flat();
      });
      assert.deepEqual(g.rates.rows.flatMap(r=>r.cells||[]),amounts);
    }
    const grid=rows.filter(r=>r.columns);
    const screen=new Element('article');
    const cal=g.calendar;
    if(cal.headers[0]==='区分'){
      for(const issue of m.months.flatMap(g=>g.rows))assert.ok(/\dw$/.test(issue.label)?!cal.notes.some(t=>t.includes(issue.label)):cal.notes.some(t=>t.includes(issue.label)),issue.label);
    }
    const entries=m.months.flatMap(g=>g.rows);
    assert.equal(cal.headers.length,entries.some(e=>e.start&&e.start!==e.publish)?5:4);
    for(const model of [cal,g.rates].filter(Boolean)){
      render(screen,model);
      if(model.notice)continue;
      const n=model.headers.length;
      if(model!==cal)assert.ok(vc?n>=1&&n<=5:n===5);
      for(const row of model.rows)if(row.cells)assert.equal(row.cells.length,n);
    }
    const trs=screen.all('tr');
    assert.equal(trs.length,grid.length);
    grid.forEach((r,i)=>{
      const values=trs[i].children.map(c=>c.textContent);
      assert.deepEqual(r.runs.map(t=>t.text),values);
      assert.equal(r.height,r.type==='section'?52:['tiers','schedule'].includes(r.type)?56:r.type==='amount'?60:76);
      r.runs.forEach((run,j)=>{
        assert.equal(run.x,(j+.5)*(984/values.length));
        assert.doesNotMatch(run.text,/[\r\n]/);
        assert.ok(run.text.length<=20);
        if(values.length>1){
          assert.ok(em(run.text)*13<=68,run.text);
          assert.ok(em(run.text)*30<=196,run.text);
        }
      });
    });
    const image=rows.flatMap(r=>r.runs.map(t=>t.text)).join('');
    assert.doesNotMatch(image+screen.innerText,/記載なし|undefined|null|NaN/);
    for(const note of [...cal.notes,...(g.rates?.notes||[])]){
      assert.ok(image.includes(note)&&screen.innerText.includes(note));
    }
  }
  console.log('Node OK: スマホ切替・170誌×17通りの画面と画像の表・等分・文字幅・区分注記');
}
main();
