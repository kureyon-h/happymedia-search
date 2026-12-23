'use strict';
// Classic scripts with an in-memory DOM. No browser or network.
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const read=name=>fs.readFileSync(__dirname+'/../site/'+name,'utf8');
const html=read('index.html');
let snapshot,ready,observing=false,requests=0,draw=null,paths=0;
const store={},nodes={};
const tiles=[],texts=[],strokes=[],paints=[];
let paintedZoom;
const context=new Proxy({
  scale(z){paintedZoom=z},
  fillRect(){paints.push(this.fillStyle)},
  fillText(text){texts.push(text)},
  stroke(){strokes.push([this.strokeStyle,this.lineWidth])},
  measureText:t=>({width:t.length*12}),createPattern:tile=>{tiles.push(tile.width);return {setTransform(){}}}
},{get:(obj,k)=>obj[k]??(()=>{})});
class Element{
  constructor(tag){this.tag=tag;this.replaceChildren();this.classList={toggle(){},add(){},remove(){}}}
  append(el){
    if(el.parent)el.parent.children=el.parent.children.filter(n=>n!==el);
    el.parent=this;
    this.children.push(el);
  }
  all(tag){return [...(this.tag===tag?[this]:[]),...this.children.flatMap(c=>c.all(tag))]}
  querySelectorAll(tag){return tag==='.later'?this.all('tr').filter(el=>el.className==='later'):this.all(tag)}
  replaceChildren(){this.children=[];this.textContent=''}
  setAttribute(k,v){this[k]=v}
  focus(){document.activeElement=this}
  scrollIntoView(){this.revealed=true}
  getContext(){return context}
  find(text){return this.textContent===text?this:this.children.map(child=>child.find(text)).find(Boolean)}
}
for(const [,id] of html.matchAll(/ id="([^"]+)"/g))nodes[id]=new Element(id);
nodes.mapLayer.hidden=true;
Object.assign(nodes.mapCanvas,{clientWidth:375,clientHeight:400});
const form=new Element('form');
const document={documentElement:new Element('html'),activeElement:nodes.mapMobile,
  getElementById:id=>nodes[id],createElement:tag=>new Element(tag),querySelector:()=>form};
const window={scrollY:183,scrollTo(x,y){this.scrollY=y},claude:{hot:{
  snapshot:f=>snapshot=f,ready:f=>ready=f}}};
let now=0;
const motion={matches:true};
const ctx=vm.createContext({document,window,devicePixelRatio:3,clearTimeout,setTimeout,performance:{now:()=>now},
  matchMedia:q=>q.includes('reduced-motion')?motion:{matches:true},localStorage:{getItem:k=>store[k],setItem:(k,v)=>store[k]=v},
  ResizeObserver:class{observe(){assert.ok(!observing);observing=true}disconnect(){observing=false}},
  Path2D:class{constructor(){paths++}lineTo(){}moveTo(){}closePath(){}},
  DOMMatrix:class{scale(){return this}},
  requestAnimationFrame:f=>{draw=f;return 1},cancelAnimationFrame:()=>{draw=null},
  async fetch(url){
    if(url==='map.json'&&++requests===1)return {ok:false};
    assert.ok(['map.json','data.json'].includes(url));
    return {ok:true,json:async()=>JSON.parse(read(url))};
  }});
for(const js of [read('search.js'),read('map.js'),html.split('<script>')[1].split('</script>')[0]])
  vm.runInContext(js,ctx);
const tick=()=>new Promise(resolve=>setImmediate(resolve));
(async()=>{
  await tick();
  vm.runInContext("localDay=()=> '2026-12-23'",ctx);
  ready({q:'千葉県船橋市'});
  assert.equal(requests,0);
  nodes.mapMobile.onclick();
  assert.equal(nodes.mapStatus.textContent,'地図を読み込んでいます');
  await tick();
  assert.equal(nodes.mapStatus.textContent,'地図を読み込めませんでした');
  await nodes.mapStatus.find('もう一度').onclick();
  assert.equal(nodes.mapTitle.textContent,'全国の配布エリア');
  assert.equal(document.activeElement,nodes.mapClose);
  assert.ok(nodes.viewport.inert&&observing);
  const count=paths;
  draw(0);
  assert.equal(nodes.mapCanvas.width,750);
  window.scrollY=0;
  nodes.mapLayer.onkeydown({key:'Escape',preventDefault(){}});
  assert.equal(window.scrollY,183);
  assert.equal(document.activeElement,nodes.mapMobile);
  assert.ok(!observing&&!draw&&!nodes.viewport.inert&&nodes.mapLayer.hidden);
  const action=nodes.results.find('地図で見る');
  function parent(el,child){
    if(el.children.includes(child))return el;
    return el.children.map(n=>parent(n,child)).find(Boolean);
  }
  parent(nodes.results,action).onclick();
  await tick();
  assert.equal(nodes.mapTitle.textContent,'ちいき新聞（8版）');
  draw(0);
  nodes.mapPlus.onclick();
  const state=snapshot();
  assert.equal(state.map.keys.length,8);
  nodes.mapClose.onclick();
  ready(state);
  await tick();
  assert.deepEqual(snapshot().map.view,state.map.view);
  nodes.mapContent.find('千葉県船橋市').onclick();
  assert.ok(nodes.mapContent.find('千葉県船橋市　1誌'));
  assert.ok(nodes.mapContent.find('版ごとの境目は地図では分かりません'));
  assert.ok(nodes.mapContent.find('8版を選ぶ'));
  const [all,one,...rest]=nodes.mapContent.all('input');
  assert.equal(rest.length,7);
  all.checked=true;
  all.onchange();
  assert.equal(nodes.colorList.all('button').length,1);
  assert.ok(nodes.colorList.find('ちいき新聞（8版）'));
  draw(0);
  assert.ok(rest.every(el=>el.checked)&&one.checked);
  one.checked=false;
  one.onchange();
  assert.ok(all.indeterminate&&nodes.results.all('input')[0].indeterminate);
  all.checked=false;
  all.onchange();
  assert.ok(nodes.bar.hidden);
  const later=nodes.mapContent.querySelectorAll('.later');
  assert.ok(later.length&&later.every(el=>el.hidden));
  const more=parent(nodes.mapContent,nodes.mapContent.find('3か月分を見る'));
  more.open=true;
  more.ontoggle();
  assert.ok(later.every(el=>!el.hidden));
  nodes.mapContent.find('エリアを表示').onclick();
  nodes.mapContent.find('千葉県船橋市').onclick();
  nodes.mapContent.find('日程を見る').onclick();
  assert.ok(nodes.results.revealed&&nodes.mapLayer.hidden);
  assert.equal(JSON.parse(store.recentMedia)[0].length,8);
  assert.equal(requests,2);
  assert.equal(paths,count);
  nodes.page.clientWidth=1280;
  ready({q:''});
  await tick();
  assert.equal(nodes.mapLayer.parent,nodes.dock);
  assert.equal(nodes.mapTitle.textContent,'地図の市区町村を押すと、届く情報誌が分かります');
  assert.equal(snapshot().map.keys.length,0);
  ready({q:'くれよん'});
  await tick();
  assert.ok(nodes.results.all('article').length>1);
  assert.ok(nodes.results.all('details').every(el=>!el.open));
  ready({q:'愛知県一宮市'});
  await tick();
  const regular=nodes.results.all('details')[0];
  assert.ok(regular.open);
  regular.open=false;
  regular.ontoggle();
  ready({q:'愛知県一宮市'});
  await tick();
  assert.ok(!nodes.results.all('details')[0].open);
  const mapAction=nodes.results.find('地図で見る');
  parent(nodes.results,mapAction).onclick();
  await tick();
  assert.equal(nodes.mapLayer.parent,nodes.dock);
  nodes.mapContent.find('愛知県一宮市').onclick();
  const check=nodes.mapContent.all('input')[0];
  check.checked=true;
  check.onchange();
  assert.ok(nodes.results.all('input')[0].checked);
  assert.equal(nodes.checkedLegend.hidden,false);
  const left=nodes.results.all('input')[0];
  left.checked=false;
  left.onchange();
  assert.ok(!check.checked&&nodes.checkedLegend.hidden);
  left.checked=true;
  left.onchange();
  assert.ok(check.checked);
  nodes.mapPlus.onclick();
  const original=snapshot().map;
  nodes.bar.find('まとめて見る').onclick();
  assert.ok(!observing&&!draw);
  nodes.bundle.find('地図に戻る').onclick();
  await tick();
  assert.deepEqual(snapshot().map.view,original.view);
  assert.equal(snapshot().map.active,original.active);
  nodes.enlarge.onclick();
  await tick();
  assert.ok(nodes.viewport.inert&&observing);
  assert.equal(nodes.bar.parent,nodes.mapLayer);
  nodes.bar.find('全部外す').onclick();
  assert.ok(!nodes.mapContent.all('input')[0].checked);
  nodes.bar.find('元に戻す').onclick();
  assert.ok(nodes.mapContent.all('input')[0].checked);
  nodes.grip.onclick({detail:0});
  assert.equal(snapshot().map.sheet,85);
  nodes.bar.find('まとめて見る').onclick();
  ready(snapshot());
  await tick();
  nodes.bundle.find('地図に戻る').onclick();
  await tick();
  assert.equal(snapshot().map.active,original.active);
  assert.equal(snapshot().map.sheet,85);
  nodes.mapClose.onclick();
  await tick();
  assert.ok(observing&&snapshot().map.embedded);
  nodes.page.clientWidth=1099;
  vm.runInContext('updateWidth()',ctx);
  assert.ok(!observing&&!draw);
  assert.equal(paths,count);
  const keys=vm.runInContext('[...index.keys()]',ctx);
  assert.equal(keys.length,171);
  for(const key of keys){
    ctx.key=key;
    vm.runInContext('showMedia([key]);openMap([key])',ctx);
    await tick();
    const table=nodes.mapContent.all('table').at(-1);
    const headers=table.all('tr')[0].all('th').map(th=>th.textContent);
    const rows=table.all('tr').filter(r=>r.all('td').length);
    const card=nodes.results.all('div').filter(e=>e.className==='row');
    assert.equal(rows.length,card.length,key);
    card.forEach((row,i)=>{
      for(const line of row.children.filter(el=>el.className?.startsWith('date'))){
        const field=line.all('small')[0].children.at(-1);
        const value=line.all('span').find(el=>el.className==='phoneText value');
        if(value)assert.equal(rows[i].all('td')[headers.indexOf(field.textContent)].textContent,value.textContent,key);
      }
    });
    nodes.mapClose.onclick();
    assert.ok(!observing&&!draw);
  }
  const evaluate=code=>vm.runInContext(code,ctx);
  const names=['とみぃず！','リブル','ARIFT仙台北版','くれよん江南・大口・扶桑版','ふりっぱー豊平区・清田区・南区版'];
  ctx.selection=names.map(name=>keys.find(k=>k.endsWith('|'+name)));
  assert.ok(ctx.selection.every(Boolean));
  evaluate('changeChecked(selection);showSummary()');
  assert.equal(nodes.dock.hidden,true);
  nodes.bundle.find('地図で見る').onclick();
  await tick();
  assert.equal(nodes.mapClose.textContent,'まとめに戻る');
  draw(0);
  assert.ok(tiles.includes(20));
  assert.ok(strokes.some(([color,width])=>color==='#5B9A3C'&&width<2));
  for(const text of ['1・3','2・4'])assert.ok(texts.includes(text));
  const badges=el=>el.all('span').filter(s=>s.className==='mediaNumber').map(s=>[s.textContent,s.style]);
  assert.deepEqual(badges(nodes.bundle),badges(nodes.colorList));
  assert.deepEqual(badges(nodes.bundle).map(b=>b[0]),['1','2','3','4','5']);
  const view=snapshot().map.view;
  const map=require('../site/map.json'),data=require('../site/data.json');
  const {byMedia}=require('../site/map').match(map,data.media);
  for(const m of data.media.filter(m=>names.includes(m.name)))for(const i of byMedia.get(m)){
    const [l,t,r,b]=map.places[i].box;
    for(const x of [l,r])assert.ok(Math.abs(x-view.x)*view.z<=nodes.mapCanvas.clientWidth/2);
    for(const y of [t,b])assert.ok(Math.abs(y-view.y)*view.z<=nodes.mapCanvas.clientHeight/2);
  }
  nodes.colorList.all('button')[0].onclick();
  assert.ok(snapshot().map.view.z>view.z);
  nodes.mapList.onclick();
  nodes.mapContent.find('宮城県仙台市泉区').onclick();
  assert.deepEqual(badges(nodes.mapContent).map(b=>b[0]).sort(),['1','3']);
  nodes.mapClose.onclick();
  nodes.bundle.find('外す').onclick();
  const after=badges(nodes.bundle);
  assert.equal(after[0][0],'2');
  const saved=snapshot();
  evaluate('updateColors(new Map())');
  ready(saved);
  await tick();
  assert.deepEqual(badges(nodes.bundle),after);
  assert.deepEqual(JSON.parse(store.checkedMedia),ctx.selection.slice(1));
  nodes.page.clientWidth=1100;
  evaluate('updateWidth()');
  await tick();
  assert.ok(snapshot().map.embedded&&snapshot().map.overview&&observing);
  assert.deepEqual(badges(nodes.bundle),badges(nodes.colorList));
  paints.length=0;
  nodes.bundle.all('article')[0].onfocusin();
  draw(0);
  assert.ok(paints.includes('#00000033')&&paints.includes('#FFFFFFBA'));
  evaluate('changeChecked([...index.keys()].slice(0,20))');
  await tick();
  strokes.length=0;
  draw(0);
  assert.ok(badges(nodes.bundle).length>=12);
  assert.ok(strokes.some(([color,width])=>color.endsWith('88')&&width>=2));
  motion.matches=false;
  nodes.q.value='';
  evaluate('input.value="";run();showSummary()');
  await tick();
  nodes.bar.find('全部外す').onclick();
  await tick();
  const stale=draw,nation=snapshot().map.view;
  now=150;
  evaluate('input.value="千葉県船橋市";run()');
  await tick();
  const target=snapshot().map;
  assert.equal(target.keys.length,8);
  assert.ok(target.view.z>nation.z);
  draw(250);
  assert.ok(paintedZoom>nation.z&&paintedZoom<target.view.z);
  const intermediate=paintedZoom;
  stale(350);
  assert.equal(paintedZoom,intermediate);
  assert.deepEqual(snapshot().map.view,target.view);
  ready(snapshot());
  await tick();
  draw(550);
  assert.equal(paintedZoom,target.view.z);
  assert.deepEqual(snapshot().map.view,target.view);
  evaluate('clearTimeout(undoTimer)');
  console.log('Node OK: 全部外す→150ms後に船橋市を検索・旧フレームと移動中の復元');
  console.log('Node OK: まとめの枠・全画面・全域収容・凡例移動・8版1色・泉区と大口町の縦縞と番号・一部地域・一覧と板・hot');
  console.log('Node OK: 検索前の全国地図・料金一覧の開閉記憶・枠と全画面の監視解除・チェック同期・まとめとhotから地図復帰・171誌の日程一致');
  console.log('Node OK: 地図の遅延読込・再試行・描画停止・復帰・8版の切替・日程と履歴（模擬DOM）');
})();
