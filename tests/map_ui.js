'use strict';
// Classic scripts with an in-memory DOM. No browser or network.
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const read=name=>fs.readFileSync(__dirname+'/../site/'+name,'utf8');
const html=read('index.html');
let snapshot,ready,observing=false,requests=0,draw=null,paths=0;
const store={},nodes={};
const context=new Proxy({
  measureText:t=>({width:t.length*12}),createPattern:()=>({setTransform(){}})
},{get:(obj,k)=>obj[k]??(()=>{})});
class Element{
  constructor(tag){this.tag=tag;this.replaceChildren();this.classList={toggle(){},add(){},remove(){}}}
  append(el){this.children.push(el)}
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
const ctx=vm.createContext({document,window,devicePixelRatio:3,clearTimeout,setTimeout,
  matchMedia:()=>({matches:true}),localStorage:{getItem:k=>store[k],setItem:(k,v)=>store[k]=v},
  ResizeObserver:class{observe(){observing=true}disconnect(){observing=false}},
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
  nodes.mapContent.find('エリアを表示').onclick();
  nodes.mapContent.find('千葉県船橋市').onclick();
  nodes.mapContent.find('日程を見る').onclick();
  assert.ok(nodes.results.revealed&&nodes.mapLayer.hidden);
  assert.equal(JSON.parse(store.recentMedia)[0].length,8);
  assert.equal(requests,2);
  assert.equal(paths,count);
  console.log('Node OK: 地図の遅延読込・再試行・描画停止・復帰・8版の切替・日程と履歴（模擬DOM）');
})();
