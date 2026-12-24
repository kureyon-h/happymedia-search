const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const data=require('../site/data.json');
class Element {
  constructor(tag){this.tag=tag;this.children=[];this.textContent=''}
  append(el){this.children.push(el)}
  replaceChildren(){this.children=[];this.textContent=''}
  setAttribute(key,value){this[key]=value}
  select(){this.selected=true}
  get innerText(){return [this.textContent,...this.children.map(el=>el.innerText)].join('\n')}
  all(tag){return [...(this.tag===tag?[this]:[]),...this.children.flatMap(el=>el.all(tag))]}
}
const nodes={},form=new Element('form');
const document={getElementById:id=>nodes[id]??=new Element(id),createElement:tag=>new Element(tag),querySelector:()=>form};
const saved={priceSize:'unknown'};
let snapshot,ready;
const hot={snapshot(fn){snapshot=fn},ready(fn){ready=fn}};
const ctx=vm.createContext({window:{claude:{hot}},navigator:{},document,fetch:async()=>({json:async()=>data}),
  localStorage:{getItem:key=>saved[key],setItem:(key,v)=>saved[key]=v}});
const read=file=>fs.readFileSync(__dirname+'/../site/'+file,'utf8');
vm.runInContext(read('search.js'),ctx);
vm.runInContext("localDay=()=> '2026-12-23'",ctx);
vm.runInContext(read('index.html').split('<script>')[1].split('</script>')[0],ctx);
setImmediate(async()=>{
  const out=nodes.results;
  const rates=el=>el.all('details').filter(d=>d.className!=='phoneText areas');
  function run(q){nodes.q.value=q;form.onsubmit({preventDefault(){}});return out.innerText}
  assert.match(run('愛知県一宮市'),/愛知県一宮市に届く情報誌 1誌/);
  assert.match(out.innerText,/申込締切済み/);
  assert.match(out.innerText,/12\/25（金）/);
  await out.all('button')[0].onclick();
  const t=out.all('textarea')[0];
  assert.ok(t.selected&&t.value.includes('1/19（火）'));
  assert.match(run('岐阜市'),/2027年1月からの広告料金/);
  assert.equal(rates(out)[0].all('td').length,45);
  assert.equal(rates(out)[1].all('td').length,35);
  assert.match(run('宗像市'),/校了日の5日前で計算/);
  assert.match(run('宮古島市'),/要確認.*11\/31/);
  assert.match(run('古河市'),/校了日（データ入稿締切）/);
  assert.equal(saved.lastQuery,undefined);
  assert.match(run('千葉県船橋市'),/千葉県船橋市に届く情報誌 8誌/);
  assert.doesNotMatch(out.innerText,/（\d+版）/);
  assert.match(out.innerText,/ちいき新聞船橋東版/);
  assert.match(out.innerText,/校了日（データ入稿締切）/);
  assert.equal(out.all('article').length,8);
  assert.equal(out.all('h4').length,24);
  assert.doesNotMatch(out.innerText,/料金は担当者に確認/);
  assert.equal(out.all('table').length,16);
  assert.match(run('ARIFT仙台北版'),/2営業日前/);
  assert.doesNotMatch(out.innerText,/17:00|12:00/);
  assert.match(out.innerText,/料金は担当者に確認/);
  assert.match(run('ゆいまる'),/2027\/2月号よりVC誌/);
  assert.doesNotMatch(out.innerText,/1月号まで直営|ゆいまる（VC誌）/);
  assert.match(out.innerText,/校了日（データ入稿締切）/);
  assert.equal(out.all('table').length,0);
  assert.equal(run('HANAMARU').match(/休刊/g).length,1);
  assert.doesNotMatch(out.innerText,/はなまる設置版の日程/);
  assert.match(out.innerText,/はなまる設置版/);
  assert.match(run('江南市'),/2027年1月からの広告料金（ランクD：45,000部以上）/);
  assert.ok(out.innerText.includes(data.prices.note));
  assert.ok(out.innerText.includes('1P 30,000円'));
  function select(i){
    const el=out.all('select')[0];
    el.value=String(i);
    el.onchange();
  }
  run('くれよん');
  assert.equal(out.all('article').length,6);
  assert.match(out.all('article').find(a=>a.all('h3')[0].textContent.includes('清須')).innerText,/ランクC：65,000部以上/);
  run('かにさんくらぶ');
  select(1);
  assert.equal(out.all('td').filter(e=>e.textContent==='設定なし').length,15);
  select(0);
  assert.doesNotMatch(out.innerText,/設定なし/);
  function checkTables(article,rank){
    const [regular,jobs]=rates(article);
    const job=data.machijob;
    const band='DEF'.includes(rank)?'DEF':rank;
    assert.match(regular.innerText,new RegExp('ランク'+rank+'：'));
    assert.equal(jobs.all('summary')[0].children[0].textContent,'求人広告 まちJOBの料金（'+job.labels[band]+'）');
    assert.ok(jobs.innerText.includes(job.note));
    assert.deepEqual(jobs.all('td').map(c=>c.textContent),job.columns.flatMap((_,i)=>job.ranks[band].map(row=>row[i].toLocaleString('ja-JP'))));
  }
  assert.deepEqual(data.machijob,require('../config/machijob_2027.json'));
  for(const [query,tier,size,yen] of [
    ['一宮市',0,'1P','665,000'],['江南市',0,'1/15枠','39,000'],
    ['清須市',4,'2/5枠','167,000'],['つぅぴーす',0,'1/30枠','30,000'],['むなふ',1,'1/2枠','221,000']
  ]){
    run(query);
    const table=rates(out)[1].all('table')[0];
    const row=table.all('tr').find(r=>r.children[0].textContent===size);
    assert.equal(row.all('td')[tier].textContent,yen,query);
  }
  for(const [prefix,options] of Object.entries(data.prices.editionRanks)){
    run(prefix);
    Object.values(options).forEach((rank,i)=>{select(i);checkTables(out,rank)});
  }
  run('くれよん');
  for(const [name,rank] of [['一宮','A'],['江南','D'],['岩倉','D'],['清須','C'],['海部','D'],['西区','C']])
    checkTables(out.all('article').find(a=>a.all('h3')[0].textContent.startsWith('くれよん'+name)),rank);
  const times=/(?:17|12)[:：]00|記載なし/;
  let copied;
  ctx.navigator.clipboard={writeText:async text=>{copied=text}};
  const picker=article=>article.all('optgroup').length?article.all('select').at(-1):null;
  function change(el,value){el.value=value;el.onchange()}
  const comma=n=>n.toLocaleString('ja-JP');
  const num=t=>Number(t.replace(/[^\d]/g,''));
  // 併記した税込(税別)の金額も毎回確かめ、主の金額だけを返す。
  const amounts=article=>article.all('dd').map(el=>{
    const main=el.textContent,[,tax,other]=(el.all('small')[0]?.textContent||'').split(/(税込|税別)/);
    if(main==='設定なし')assert.equal(tax,undefined);
    else assert.equal(other,comma(tax==='税込'?Math.floor(num(main)*11/10):Math.round(num(main)*10/11)));
    return main;
  });
  run('江南市');
  assert.equal(picker(out).value,'');
  assert.equal(out.all('dl').length,0);
  change(picker(out),'ad:本文1P');
  assert.deepEqual(amounts(out),['384,000円','304,000円','288,000円','272,000円','233,000円']);
  assert.ok(out.innerText.includes('本文1Pの料金（ランクD：45,000部以上）'));
  assert.equal(saved.priceSize,'ad:本文1P');
  const state=snapshot();
  assert.equal(state.priceSize,'ad:本文1P');
  run('一宮市');
  assert.equal(amounts(out)[0],'639,000円');
  run('清須市');
  change(picker(out),'ad:表4');
  assert.equal(amounts(out)[4],'533,000円');
  run('かにさんくらぶ');
  select(1);
  assert.match(out.innerText,/この版では設定なし/);
  assert.deepEqual(amounts(out),[]);
  ready(state);
  assert.equal(amounts(out)[0],'384,000円');
  change(picker(out),'job:1/15枠 フォーマット');
  assert.equal(amounts(out)[0],'39,000円');
  assert.ok(out.innerText.includes('まちJOB 1/15枠 フォーマットの料金（65,000部未満）'));
  ready({q:'GiFUTO'});
  assert.equal(picker(out).value,'job:1/15枠 フォーマット');
  change(picker(out),'ad:本文1P');
  for(const [i,amount] of ['639,000円','523,000円','480,000円'].entries()){
    select(i);
    assert.equal(amounts(out)[0],amount);
  }
  run('くれよん');
  const cards=out.all('article');
  change(picker(cards.at(-1)),'ad:表4');
  cards.forEach((card,i)=>{
    assert.equal(out.all('article')[i],card);
    assert.equal(picker(card).value,'ad:表4');
    assert.equal(amounts(card)[0],card.all('td')[0].textContent+'円');
  });
  let editions=0;
  function checkSizes(article){
    const size=picker(article);
    const groups=size.all('optgroup');
    assert.deepEqual(groups.map(g=>g.label),['通常広告','求人広告 まちJOB']);
    assert.deepEqual(groups.map(g=>g.children.length),[9,7]);
    const live=article.all('div').find(el=>el['aria-live']==='polite');
    const edition=article.all('select').find(el=>el!==size);
    for(let i=0;i<(edition?.children.length??1);i++){
      if(edition)change(edition,String(i));
      editions++;
      rates(article).forEach((details,k)=>{
        const [head,...rows]=details.all('tr');
        const plan=k?data.machijob:data.prices;
        assert.deepEqual(head.children.map(c=>c.textContent),['サイズ','1回','3〜5回','6〜8回','9〜11回','12回以上']);
        const sizes=rows.filter(row=>row.children.length===6);
        assert.equal(sizes.length,plan.columns.length);
        assert.deepEqual(rows.filter(r=>r.children.length===1).map(r=>r.children[0].textContent),k?['オールフリー','フォーマット']:[]);
        sizes.forEach((row,j)=>{
          const value=(k?'job:':'ad:')+plan.columns[j];
          assert.equal(row.children[0].textContent,plan.columns[j].split(' ')[0].replace('／対向裏',''));
          assert.equal(groups[k].children[j].value,value);
          change(size,value);
          for(const cell of row.children){
            const text=cell.textContent;
            assert.ok(text.length<=20&&!/[\r\n]/.test(text));
            const width=Array.from(text).reduce((n,c)=>n+(/[a-z0-9]/i.test(c)?0.6:/[,/]/.test(c)?1/3:1),0);
            assert.ok(width*15<=92,text);
          }
          const expected=row.all('td').map(c=>c.textContent);
          if(expected.every(v=>v==='設定なし')){
            assert.match(live.innerText,/この版では設定なし/);
            assert.deepEqual(amounts(live),[]);
          }else{
            assert.deepEqual(amounts(live),expected.map(v=>v+'円'));
            assert.deepEqual(live.all('dt').map(el=>el.textContent),plan.tiers);
            assert.match(live.innerText,/1回掲載あたり・税別/);
          }
        });
      });
    }
  }
  for(const m of data.media){
    assert.ok(run(m.name).includes(m.name),m.name);
    assert.doesNotMatch(out.innerText,times);
    for(const article of out.all('article')){
      copied=null;
      await article.all('button')[0].onclick();
      assert.ok(copied);
      if(m.name.startsWith('GiFUTO'))assert.match(copied,/※要確認/);
      assert.doesNotMatch(copied,times);
      assert.doesNotMatch(copied,/サイズを選んで料金を見る|1回掲載あたり・税別|[0-9,]+円/);
      if(m.name.startsWith('ARIFT'))assert.match(copied,/2営業日前/);
    }
    if(data.vcPrices.some(v=>v.media.includes(m.name))){
      assert.ok(rates(out).length,m.name);
      continue;
    }
    if(m.kind==='VC'||!m.rank||m.name.startsWith('ゆいまる'))assert.equal(rates(out).length,0,m.name);
    else checkTables(out,m.rank);
    for(const article of out.all('article')){
      if(rates(article).length)checkSizes(article);
      else assert.equal(picker(article),null,m.name);
    }
  }
  console.log('Node OK: サイズ別料金・延べ'+editions+'版×16サイズ・全カード同期・検索とhot復元');
  console.log('Node OK: まちJOB 5件・全版連動・171誌の表示とコピーの時刻除外');
  console.log('Node OK: 簡易DOM・171誌・日付・料金表・コピー代替表示');
  const sources=require('../config/vc_prices.json');
  assert.deepEqual(data.vcPrices,sources.map(({id,...source})=>source));
  assert.doesNotMatch(JSON.stringify(data),/代理店|マージン|仕入/);
  const names=new Set(sources.flatMap(s=>s.media));
  assert.equal(names.size,84);
  const draw=vm.runInContext('(box,m)=>{priceViews.length=0;prices(box,[m],()=>{})}',ctx);
  const summaryFor=vm.runInContext('(m)=>summaryGroup(resolveMedia([mediaKey(m)],index,data,localDay()),data,sizes.get(priceSize),vcChoices)',ctx);
  const image=require('../site/export');
  let tables=0,count=0;
  for(const name of names){
    const m=data.media.find(m=>m.name===name);
    const box=new Element('div');
    draw(box,m);
    assert.doesNotMatch(box.innerText,/料金は担当者に確認/);
    const [edition]=box.all('select'),size=picker(box);
    const expected=sources.filter(s=>s.media.includes(name)).flatMap(source=>
      source.tables.filter(t=>source.media.length===1||name.startsWith('ふりっぱー')||
        t.editions.some(e=>name.endsWith(e))).map(table=>({source,table})));
    assert.ok(expected.length,name);
    const labels=edition===size?[name]:edition.children.map(o=>o.textContent);
    if(name==='月刊セトナミ')assert.deepEqual(labels,['デザイン有','デザイン無']);
    if(name.startsWith('HANAMARU'))assert.deepEqual(labels,['ポスティング版','設置版']);
    if(name.startsWith('ふりっぱー'))assert.deepEqual(labels,['全市版','エリア版']);
    if(name==='月刊あづま～る')assert.equal(labels.length,3);
    for(const [i,label] of labels.entries()){
      if(edition!==size)change(edition,String(i));
      const active=expected.filter(({source,table})=>labels.length===1||
        (name==='月刊セトナミ'?source.tables[i]===table:table.editions.includes(label)||table.group===label));
      const groups=size.all('optgroup');
      assert.equal(groups.length,active.length,name);
      assert.ok(active.length);
      const lists=box.all('details');
      assert.deepEqual(lists.map(d=>d.all('summary')[0].textContent),
        active.some(a=>a.table.kind==='job')?['料金一覧','求人広告の料金']:['料金一覧']);
      for(const [j,{source,table:t}] of active.entries()){
        assert.ok(box.innerText.includes('資料：'+source.label));
        for(const note of source.notes)assert.ok(box.innerText.includes(note));
        const group=groups[j];
        assert.equal(group.label,t.kind==='job'?'求人広告':t.group||name);
        const list=lists[t.kind==='job'?1:0];
        const pos=active.slice(0,j).filter(a=>a.table.kind===t.kind).length;
        const [head,section,...rows]=list.all('table')[pos].all('tr');
        assert.deepEqual(head.children.map(c=>c.textContent),['サイズ',...t.tiers]);
        assert.ok(section.innerText.includes(source.tax));
        assert.equal(rows.length,t.rows.length);
        assert.equal(group.children.length,rows.length);
        tables++;
        for(const [k,row] of t.rows.entries()){
          const values=row.values.map(n=>n===null?'設定なし':n.toLocaleString('ja-JP'));
          assert.equal(values.length,t.tiers.length);
          assert.deepEqual(rows[k].children.map(c=>c.textContent),[row.size,...values]);
          const opt=group.children[k];
          assert.equal(opt.textContent,row.size);
          if(row.common)assert.equal(vm.runInContext('sizes',ctx).get(opt.value).shared||opt.value,t.kind+':'+row.common);
          change(size,opt.value);
          assert.deepEqual(amounts(box),values.map(v=>v==='設定なし'?v:v+'円'),name);
          assert.deepEqual(box.all('dt').map(d=>d.textContent),t.tiers);
          assert.equal(box.all('h4')[0].innerText.replaceAll('\n',''),row.size+'・'+source.tax);
          if(source.tax==='税込')assert.equal(box.all('strong')[0].textContent,'税込');
          const g=summaryFor(m),runs=image.rowsFor(g);
          assert.ok(g.rates.title.includes('上段 税別／下段 税込'),name);
          assert.equal(g.rates.notes.some(n=>n.includes('税込の資料')),source.tax==='税込',name);
          assert.ok(runs.some(r=>r.type==='price'&&r.runs.some(p=>p.bold&&p.text.includes(source.tax))));
          assert.deepEqual(Array.from(g.rates.headers),t.tiers);
          const pair=runs.filter(r=>r.type==='amount').slice(0,2).map(r=>Array.from(r.runs,p=>p.text));
          assert.deepEqual(pair[source.tax==='税込'?1:0],values);
          assert.deepEqual(pair[source.tax==='税込'?0:1],row.values.map(n=>n===null?'設定なし':comma(source.tax==='税込'?Math.round(n*10/11):Math.floor(n*11/10))));
          count++;
        }
      }
    }
  }
  run('月刊こじゃんと');
  change(picker(out),'ad:本文1P');
  assert.equal(amounts(out)[0],'404,600円');
  assert.equal(amounts(out).at(-1),'268,800円');
  run('ちいき新聞船橋東版');
  assert.equal(picker(out).value,'');
  assert.equal(saved.priceSize,'ad:本文1P');
  run('んだっちゃ！');
  assert.equal(amounts(out)[0],'348,500円');
  for(const name of ['ふじえ～ら','月刊パームス'])assert.match(run(name),/税込/);
  for(const [edition,amount] of [['船橋東','428,000'],['東葉','590,000'],['富里・八街','310,000']]){
    run('ちいき新聞'+edition+'版');
    const row=out.all('tr').find(r=>r.children[0].textContent==='全面');
    assert.equal(row.children[1].textContent,amount);
  }
  run('ぱど守口');
  change(picker(out),'ad:表4');
  assert.equal(out.all('dt')[0].textContent,'年1回');
  assert.equal(amounts(out)[0],'554,400円');
  assert.match(run('月刊マルータ'),/料金は担当者に確認/);
  console.log('Node OK: VC等84誌・'+tables+'表・'+count+'行の全額、回数、版、税、注記、まとめ・保存画像');
});
