'use strict';
const assert=require('node:assert/strict');
const {match,decode,bounds,fit,limit,tap,anchor}=require('../site/map.js');
const map=require('../site/map.json'),{media}=require('../site/data.json');
assert.equal(map.places.length,1906);
assert.equal(media.length,170);
const arcs=map.arcs.map(a=>{
  assert.ok(a.length>=2&&a.length%2===0&&a.every(Number.isInteger));
  return decode(a);
});
const owners=arcs.map(()=>new Set());
function inside([x,y],face){
  let hit=false;
  for(const ring of face)for(let i=1;i<ring.length;i++){
    const [a,b]=ring[i-1],[u,v]=ring[i];
    if((b>y)!==(v>y)&&x<a+(y-b)*(u-a)/(v-b))hit=!hit;
  }
  return hit;
}
function area(face){
  return face.reduce((sum,r,j)=>sum+(j?-1:1)*Math.abs(r.slice(1).reduce(
    (s,[x,y],i)=>s+r[i][0]*y-r[i][1]*x,0)),0);
}
const polygons=map.places.map(m=>{
  const faces=m.arcs.map(poly=>poly.map(ring=>{
    const points=ring.flatMap(id=>{
      const i=id<0?~id:id;
      assert.ok(Number.isInteger(id)&&i>=0&&i<arcs.length);
      owners[i].add(m.pref);
      return id<0?arcs[i].slice().reverse():arcs[i];
    });
    assert.deepEqual(points[0],points.at(-1));
    return points;
  }));
  const points=faces.flat(2),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  assert.deepEqual(m.box,[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)]);
  assert.ok(inside(m.label,faces.sort((a,b)=>area(b)-area(a))[0]),m.city+m.ward);
  return faces;
});
assert.deepEqual(map.borders,owners.flatMap((s,i)=>s.size>1?[i]:[]));
for(const [lon,lat,name] of [[136.803,35.304,'一宮市'],[127.679,26.212,'那覇市'],
  [141.354,43.062,'札幌市中央区'],[125.281,24.805,'宮古島市']]){
  const p=[(lon-135)*3000,-3000*180/Math.PI*Math.log(Math.tan(Math.PI/4+lat*Math.PI/360))];
  const hits=map.places.filter((_,i)=>polygons[i].some(f=>inside(p,f)));
  assert.deepEqual(hits.map(m=>m.city+m.ward),[name]);
}
const {byMedia,byPlace}=match(map,media);
const unique=new Set();
for(const m of media)for(const a of m.areas){
  unique.add([a.pref,a.city,a.ward].join('|'));
  const ids=byPlace.flatMap((entries,i)=>entries.some(e=>e.area===a&&e.m===m)?[i]:[]);
  assert.ok(ids.length,m.name+a.city);
  if(!a.ward&&['さいたま市','岡山市'].includes(a.city))
    assert.deepEqual(ids,map.places.flatMap((p,i)=>p.city===a.city?[i]:[]));
}
assert.equal(unique.size,416);
const world=bounds(map.places.map(s=>s.box));
for(const [w,h] of [[375,600],[320,500],[1440,850],[320,250],[281,500]]){
  for(const m of media){
    const ids=[...byMedia.get(m)];
    assert.ok(ids.length,m.name);
    const boxes=ids.map(i=>map.places[i].box);
    const {x,y,z}=limit(fit(bounds(boxes),w,h),world,w,h);
    for(const [l,t,r,b] of boxes){
      assert.ok((x-l)*z<w/2&&(r-x)*z<w/2&&(y-t)*z<h/2&&(b-y)*z<h/2,m.name);
    }
  }
  const min=limit({x:0,y:0,z:0},world,w,h),max=limit({x:0,y:0,z:Infinity},world,w,h);
  assert.ok(min.z>0&&max.z>min.z&&Number.isFinite(max.z));
  assert.deepEqual(limit({...min,z:-1},world,w,h),min);
  assert.deepEqual(limit({...max,z:max.z*2},world,w,h),max);
}
const v={x:8400,y:-108000,z:.31},from={x:82,y:-51};
for(const to of [from,{x:-41,y:25}]){
  const after=anchor(v,from,to,.73);
  for(const k of ['x','y'])assert.ok(Math.abs(v[k]+from[k]/v.z-after[k]-to[k]/after.z)<1e-8);
}
assert.ok(tap({x:1,y:3},{x:7,y:3}));
assert.ok(!tap({x:1,y:3},{x:6,y:8}));
console.log('Node OK: 地図1906件・共有境界・外接矩形・面内ラベル・代表4地点・416地域・170誌の表示範囲・拡縮中心・倍率制限・タップ');
