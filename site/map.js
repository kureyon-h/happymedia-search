'use strict';
const DistributionMap=(()=>{
  const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
  const key=(p,c,w='')=>[p,c,w].join('|').replaceAll('ヶ','ケ').replaceAll('條','条').replaceAll('龍','竜');
  function match(map,media){
    const names=new Map(),byPlace=map.places.map(()=>[]),byMedia=new Map();
    map.places.forEach(({pref,city,ward},i)=>{
      for(const w of new Set(['',ward])){
        const k=key(map.prefs[pref-1],city,w);
        if(!names.has(k))names.set(k,[]);
        names.get(k).push(i);
      }
    });
    for(const m of media){
      const ids=new Set();
      for(const area of m.areas){
        for(const i of names.get(key(area.pref,area.city,area.ward))||[]){
          ids.add(i);
          byPlace[i].push({m,area});
        }
      }
      byMedia.set(m,ids);
    }
    return {byPlace,byMedia};
  }
  function bounds(boxes){
    return boxes.reduce(([l,t,r,b],[x,y,u,v])=>[Math.min(l,x),Math.min(t,y),Math.max(r,u),Math.max(b,v)]);
  }
  // Mercator units, 3000 per degree, central meridian 135 E.
  const japan=[-18000,-139000,22500,-95500];
  function fit([l,t,r,b],w,h){
    return {x:(l+r)/2,y:(t+b)/2,z:Math.min(1.8,w*.84/(r-l),h*.82/(b-t))};
  }
  function limit(v,world,w,h){
    return {x:clamp(v.x,world[0],world[2]),y:clamp(v.y,world[1],world[3]),
      z:clamp(v.z,fit(world,w,h).z*.75,8)};
  }
  // Screen coordinates relative to canvas centre.
  function anchor(v,from,to,z){
    return {x:v.x+from.x/v.z-to.x/z,y:v.y+from.y/v.z-to.y/z,z};
  }
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const tap=(a,b)=>distance(a,b)<=6;
  const middle=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
  function decode(arc){
    let x=0,y=0;
    const points=[];
    for(let i=0;i<arc.length;i+=2)points.push([x+=arc[i],y+=arc[i+1]]);
    return points;
  }
  function prepare(map,data){
    const arcs=map.arcs.map(decode),{places,prefs}=map;
    const shapes=places.map((m,i)=>{
      const path=new Path2D();
      for(const poly of m.arcs)for(const ring of poly){
        let first=true;
        for(const id of ring){
          const points=id<0?arcs[~id].slice().reverse():arcs[id];
          for(const p of points){
            if(first)path.moveTo(...p);
            else path.lineTo(...p);
            first=false;
          }
        }
        path.closePath();
      }
      return {...m,i,path,name:prefs[m.pref-1]+m.city+m.ward};
    });
    const borders=map.borders.map(id=>{
      const path=new Path2D();
      for(const p of arcs[id])path.lineTo(...p);
      return {path,box:bounds(arcs[id].map(p=>[...p,...p]))};
    });
    const labels=prefs.map((name,i)=>{
      const group=shapes.filter(s=>s.pref===i+1);
      const center=group.reduce((a,s)=>a.map((v,j)=>v+s.label[j]/group.length),[0,0]);
      const score=s=>Math.hypot(s.label[0]-center[0],s.label[1]-center[1]);
      return {name,label:group.sort((a,b)=>score(a)-score(b))[0].label};
    });
    return {shapes,borders,labels,world:bounds(places.map(p=>p.box)),...match(map,data.media)};
  }

  function create(data,onSchedule){
    const get=id=>document.getElementById(id);
    const layer=get('mapLayer'),canvas=get('mapCanvas'),ctx=canvas.getContext('2d');
    const panel=get('mapPanel'),content=get('mapContent'),closeButton=get('mapClose');
    const status=get('mapStatus'),reduce=matchMedia('(prefers-reduced-motion: reduce)');
    const background=['viewport','bar','mode'].map(get);
    let loading,geo,group=[],selected=new Set(),active=-1,origin,position;
    let view,w,h,dpr,frame,animation,inertia,autoBox,lastTap,drag,tapTimer;
    const pointers=new Map();
    const observer=new ResizeObserver(resize);
    const center={x:0,y:0};
    const stripes=new Map();
    function stripe(color){
      if(!stripes.has(color)){
        const tile=document.createElement('canvas');
        tile.width=tile.height=16;
        const c=tile.getContext('2d');
        c.strokeStyle=color;
        c.lineWidth=6;
        for(const x of [-16,0,16]){
          c.moveTo(x,16);
          c.lineTo(x+16,0);
        }
        c.stroke();
        stripes.set(color,ctx.createPattern(tile,'repeat'));
      }
      const pattern=stripes.get(color);
      pattern.setTransform(new DOMMatrix().scale(.5/view.z));
      return pattern;
    }
    function paint(){
      const {x,y,z}=view;
      const visible=({box:[l,t,r,b]})=>l<=x+w/(2*z)&&r>=x-w/(2*z)&&t<=y+h/(2*z)&&b>=y-h/(2*z);
      const shapes=geo.shapes.filter(visible);
      ctx.setTransform(dpr,0,0,dpr,0,0);
      ctx.clearRect(0,0,w,h);
      ctx.save();
      ctx.translate(w/2,h/2);
      ctx.scale(z,z);
      ctx.translate(-x,-y);
      ctx.lineJoin='round';
      ctx.lineWidth=.6/z;
      ctx.strokeStyle='#FCFEFF';
      for(const {path,i} of shapes){
        const chosen=selected.has(i);
        const entries=chosen?geo.byPlace[i].filter(e=>group.includes(e.m)):geo.byPlace[i];
        ctx.fillStyle='#E9F0DC';
        ctx.fill(path,'evenodd');
        if(entries.length){
          const color=chosen?'#1F5C63':'#FFF0A3';
          ctx.globalAlpha=chosen ? .82 : 1;
          ctx.fillStyle=entries.every(e=>e.area.partial)?stripe(color):color;
          ctx.fill(path,'evenodd');
          ctx.globalAlpha=1;
        }
        ctx.stroke(path);
      }
      ctx.lineWidth=1.2/z;
      ctx.strokeStyle='#7C9A9D';
      for(const border of geo.borders)if(visible(border))ctx.stroke(border.path);
      if(active>=0&&visible(geo.shapes[active])){
        ctx.strokeStyle='#E4506A';
        ctx.lineWidth=3/z;
        ctx.stroke(geo.shapes[active].path);
      }
      ctx.restore();
      const wide=z<.09,used=[];
      ctx.textBaseline='middle';
      ctx.textAlign='center';
      ctx.lineJoin='round';
      const labels=wide?[...shapes.filter(s=>selected.has(s.i)),...geo.labels]:
        shapes.sort((a,b)=>Number(selected.has(b.i))-Number(selected.has(a.i)));
      for(const s of labels){
        const a=(s.label[0]-x)*z+w/2,b=(s.label[1]-y)*z+h/2;
        const title=s.city?s.ward||s.city:s.name;
        if(a<0||a>w||b<10||b>h-10)continue;
        ctx.font=(s.city?'12px':'bold 13px')+' "Zen Kaku Gothic New", sans-serif';
        const half=ctx.measureText(title).width/2+4;
        if(a<half||a>w-half||used.some(([l,r,v])=>Math.abs(v-b)<19&&l<a+half&&r>a-half))continue;
        used.push([a-half,a+half,b]);
        const chosen=selected.has(s.i);
        ctx.strokeStyle=chosen?'#123F44':'white';
        ctx.fillStyle=chosen?'white':'#143F44';
        ctx.lineWidth=3;
        ctx.strokeText(title,a,b);
        ctx.fillText(title,a,b);
      }
    }
    function redraw(){
      if(!frame&&!layer.hidden&&geo)frame=requestAnimationFrame(draw);
    }
    function draw(now){
      frame=0;
      if(animation){
        const {from,to,start}=animation;
        const t=1-(1-clamp((now-start)/350,0,1))**3;
        for(const k of ['x','y','z'])view[k]=from[k]+(to[k]-from[k])*t;
        if(t===1)animation=null;
      }else if(inertia){
        const dt=clamp(now-inertia.time,0,40);
        inertia.time=now;
        view=bounded(anchor(view,center,{x:inertia.x*dt,y:inertia.y*dt},view.z));
        inertia.x*=Math.exp(-dt/140);
        inertia.y*=Math.exp(-dt/140);
        if(distance(inertia,center)<.02)inertia=null;
      }
      paint();
      if(animation||inertia)redraw();
    }
    const bounded=v=>limit(v,geo.world,w,h);
    function resize(){
      if(layer.hidden||!geo)return;
      w=canvas.clientWidth||1;
      h=canvas.clientHeight||1;
      dpr=Math.min(devicePixelRatio||1,2);
      canvas.width=Math.round(w*dpr);
      canvas.height=Math.round(h*dpr);
      if(autoBox){
        const target=bounded(fit(autoBox,w,h));
        if(animation)animation.to=target;
        else view=target;
      }else view=bounded(view);
      redraw();
    }
    function go(box){
      cancelTap();
      autoBox=box;
      inertia=animation=null;
      const previous=view;
      resize();
      if(previous&&!reduce.matches){
        animation={from:previous,to:view,start:performance.now()};
        view={...previous};
      }
    }
    function move(from,to,factor){
      cancelTap();
      autoBox=animation=inertia=null;
      const z=bounded({...view,z:view.z*factor}).z;
      view=bounded(anchor(view,from,to,z));
      redraw();
    }
    function zoom(factor,p=center){if(view)move(p,p,factor)}
    function cancelTap(){
      clearTimeout(tapTimer);
      lastTap=null;
    }
    function point(e){
      const rect=canvas.getBoundingClientRect();
      return {x:e.clientX-rect.left-w/2,y:e.clientY-rect.top-h/2};
    }
    canvas.onwheel=e=>{
      e.preventDefault();
      zoom(Math.exp(-e.deltaY*(e.deltaMode ? .04 : .002)),point(e));
    };
    canvas.onpointerdown=e=>{
      if(!view||e.button!==0||pointers.size>=2)return;
      canvas.setPointerCapture(e.pointerId);
      const p=point(e);
      pointers.set(e.pointerId,p);
      animation=inertia=null;
      drag={start:p,moved:pointers.size>1,time:e.timeStamp};
      if(drag.moved)cancelTap();
    };
    canvas.onpointermove=e=>{
      const old=pointers.get(e.pointerId);
      if(!old)return;
      const p=point(e);
      if(!drag.moved&&tap(drag.start,p))return;
      drag.moved=true;
      pointers.set(e.pointerId,p);
      if(pointers.size===2){
        const other=[...pointers.values()].find(v=>v!==p);
        move(middle(old,other),middle(p,other),Math.max(1,distance(p,other))/Math.max(1,distance(old,other)));
        drag.velocity=null;
      }else{
        move(old,p,1);
        const dt=Math.max(8,e.timeStamp-drag.time);
        drag.velocity={x:clamp((p.x-old.x)/dt,-2,2),y:clamp((p.y-old.y)/dt,-2,2)};
      }
      drag.time=e.timeStamp;
    };
    canvas.onpointercancel=canvas.onlostpointercapture=e=>{
      if(pointers.delete(e.pointerId)){drag.moved=true;drag.velocity=null}
    };
    canvas.onpointerup=e=>{
      if(!pointers.delete(e.pointerId)||pointers.size)return;
      const p=point(e);
      if(!drag.moved&&tap(drag.start,p)){
        const screen={x:e.clientX,y:e.clientY};
        if(lastTap&&e.timeStamp-lastTap.time<320&&distance(screen,lastTap)<22){
          zoom(2,p);
          return;
        }
        cancelTap();
        lastTap={...screen,time:e.timeStamp};
        const x=view.x+p.x/view.z,y=view.y+p.y/view.z;
        ctx.save();
        ctx.resetTransform();
        const id=geo.shapes.findIndex(({box:[l,t,r,b],path})=>
          x>=l&&x<=r&&y>=t&&y<=b&&ctx.isPointInPath(path,x,y,'evenodd'));
        ctx.restore();
        // Wait for the second tap before changing the canvas size.
        tapTimer=setTimeout(()=>inspect(id),320);
      }else if(drag.velocity&&!reduce.matches&&e.timeStamp-drag.time<70){
        inertia={...drag.velocity,time:performance.now()};
        redraw();
      }
    };

    function button(parent,text,fn){
      const el=add(parent,'button',text);
      el.onclick=fn;
      return el;
    }
    function areaList(){
      const ids=group.length?[...selected]:geo.shapes.filter(s=>geo.byPlace[s.i].length).map(s=>s.i);
      add(content,'strong','配布地域');
      const list=add(content,'div',null,'mapList');
      for(const id of ids){
        const s=geo.shapes[id];
        button(list,s.name,()=>{
          inspect(id);
          go(s.box);
          get('mapPanelClose').focus();
        });
      }
    }
    function inspect(id){
      cancelTap();
      active=id;
      content.replaceChildren();
      panel.hidden=id<0;
      if(id>=0){
        const entries=geo.byPlace[id];
        const media=[...new Set(entries.map(e=>e.m))];
        const groups=groupEditions(media.map(m=>expandMedia(m,data)));
        add(content,'strong',geo.shapes[id].name+'　'+groups.length+'誌');
        if(!groups.length)add(content,'p','配布されている情報誌はありません');
        for(const editions of groups){
          const section=add(content,'section');
          const members=editions.map(m=>media.find(v=>mediaKey(v)===mediaKey(m)));
          add(section,'b',headingFor(members));
          const m=editions[0];
          const kind=currentKind({...m,...schedule(m,localDay())});
          const total=members.reduce((s,v)=>s+v.copies,0);
          add(section,'p',kind+'　'+total.toLocaleString('ja-JP')+'部');
          const notes=entries.filter(e=>members.includes(e.m)&&e.area.partial)
            .map(e=>e.area.note).filter(Boolean);
          if(entries.some(e=>members.includes(e.m)&&e.area.partial))
            add(section,'p','一部地域のみ　'+[...new Set(notes)].join('、'));
          if(members.length>1)add(section,'p','版ごとの境目は地図では分かりません');
          button(section,'エリアを表示',()=>{choose(members);closeButton.focus()});
          button(section,'日程を見る',()=>{close();onSchedule(members.map(mediaKey))});
        }
        if(group.length)areaList();
        content.scrollTop=0;
      }
      autoBox=animation=inertia=null;
      resize();
      if(id>=0){
        const [x,y]=geo.shapes[id].label;
        if(Math.abs(x-view.x)*view.z>w*.45||Math.abs(y-view.y)*view.z>h*.45)
          view={x,y,z:view.z};
      }
    }
    function showList(){
      cancelTap();
      active=-1;
      panel.hidden=false;
      content.replaceChildren();
      areaList();
      content.scrollTop=0;
      resize();
    }
    function choose(items,saved){
      group=items;
      selected=new Set(items.flatMap(m=>[...geo.byMedia.get(m)]));
      get('mapTitle').textContent=items.length?headingFor(items):'全国の配布エリア';
      panel.hidden=true;
      active=-1;
      if(!view){autoBox=japan;resize()}
      if(items.length)showList();
      if(saved&&[saved.x,saved.y,saved.z].every(Number.isFinite)){
        autoBox=animation=null;
        view=bounded(saved);
        resize();
      }else go(selected.size?bounds([...selected].map(i=>geo.shapes[i].box)):japan);
    }
    get('mapList').onclick=()=>{showList();get('mapPanelClose').focus()};
    get('mapPanelClose').onclick=()=>{inspect(-1);canvas.focus()};
    get('mapPlus').onclick=()=>zoom(2);
    get('mapMinus').onclick=()=>zoom(.5);
    get('mapReset').onclick=()=>choose(group);
    get('mapJapan').onclick=()=>{inspect(-1);go(japan)};
    layer.onkeydown=e=>{
      if(e.key==='Escape'){e.preventDefault();close();return}
      if(e.key==='Tab'){
        const nodes=[...layer.querySelectorAll('button,canvas')].filter(n=>n.getClientRects().length);
        const first=nodes[0],last=nodes.at(-1);
        if(e.shiftKey?document.activeElement===first:document.activeElement===last){
          e.preventDefault();
          (e.shiftKey?last:first).focus();
        }
        return;
      }
      if(!view||e.ctrlKey||e.metaKey||e.altKey)return;
      const arrows={ArrowLeft:[60,0],ArrowRight:[-60,0],ArrowUp:[0,60],ArrowDown:[0,-60]};
      if(Object.hasOwn(arrows,e.key)){
        const [x,y]=arrows[e.key];
        move(center,{x,y},1);
      }else if(['+','=','-'].includes(e.key))zoom(e.key==='-' ? .5 : 2);
      else return;
      e.preventDefault();
    };
    function close(){
      layer.hidden=true;
      observer.disconnect();
      cancelAnimationFrame(frame);
      frame=0;
      pointers.clear();
      cancelTap();
      view=animation=inertia=autoBox=null;
      document.documentElement.classList.remove('mapping');
      for(const el of background)el.inert=false;
      origin?.focus({preventScroll:true});
      scrollSource().restore(position);
    }
    closeButton.onclick=close;
    let generation=0;
    async function open(items=[],saved){
      const token=++generation;
      if(layer.hidden){
        origin=document.activeElement;
        position=scrollSource().capture();
      }
      group=items;
      get('mapTitle').textContent=items.length?headingFor(items):'全国の配布エリア';
      for(const el of background)el.inert=true;
      document.documentElement.classList.add('mapping');
      layer.hidden=false;
      panel.hidden=true;
      get('mapBody').hidden=true;
      status.hidden=false;
      status.textContent='地図を読み込んでいます';
      closeButton.focus({preventScroll:true});
      try{
        loading??=fetch('map.json').then(r=>{
          if(!r.ok)throw Error();
          return r.json();
        }).then(map=>prepare(map,data));
        geo=await loading;
      }catch{
        loading=null;
        if(layer.hidden||token!==generation)return;
        status.textContent='地図を読み込めませんでした';
        button(status,'もう一度',()=>open(items,saved));
        return;
      }
      if(layer.hidden||token!==generation)return;
      status.hidden=true;
      get('mapBody').hidden=false;
      choose(items,saved);
      observer.observe(canvas);
    }
    return {open,snapshot:()=>({open:!layer.hidden,keys:group.map(mediaKey),view})};
  }
  return {create,match,decode,fit,bounds,anchor,tap,limit};
})();
if(typeof module!=='undefined')module.exports=DistributionMap;
