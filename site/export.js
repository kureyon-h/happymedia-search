'use strict';
const mediaExport=(()=>{
  const top=136,gap=48,limit=4000-top-gap,width=984;
  const teal='#1F5C63',ink='#143f44',green='#E9F4F2';
  const estimate=(s,size)=>Array.from(s).reduce((w,ch)=>w+size*(ch<='~' ? 0.55 : 1),0);
  function lines(text,width,size,bold,measure=estimate){
    const result=[];
    let line='';
    const fits=s=>measure(s,size,bold)<=width;
    function append(word){
      if(line&&!fits(line+word)){result.push(line);line=''}
      line+=word;
    }
    for(const word of text.match(/(?:[!-~]+|[^\n])[、。）・]*/gu)||[]){
      if(fits(word))append(word);
      else for(const part of word.match(/.[、。）・]*/gu))append(part);
    }
    if(line)result.push(line);
    return result;
  }
  function rowsFor(group,measure=estimate){
    const rows=[],{quote,plan}=group;
    const part=(text,size=24,bold=false)=>({text,size,bold});
    function grid(type,cells,height,bg='',expired=false){
      const w=width/cells.length;
      const runs=cells.map((text,i)=>({
        ...part(text,height>=60?30:24,true),x:(i+.5)*w,y:height/2,align:'center',max:w-6,
        color:expired&&i===1?'#627475':ink
      }));
      rows.push({type,height,runs,bg,columns:cells.length});
    }
    function table(model,isPrice=false){
      if(model.sections)return model.sections.forEach(section=>table(section,isPrice));
      if(model.notice)return paragraph(model.notice,'price',24,true,16);
      if(model.title){paragraph(model.title,isPrice?'price':'year',isPrice?26:24,true,isPrice?18:10);rows.at(-1).height+=6}
      grid(isPrice?'tiers':'schedule',model.headers,56,green);
      for(const row of model.rows){
        if(row.section)grid('section',[row.section],52,'#F0F7F6');
        else grid(isPrice?'amount':'issue',row.cells,isPrice&&model.rows.some(r=>r.taxed)?60:76,'',row.expired);
        rows.at(-1).monthStart=row.monthStart;
      }
      model.notes.forEach((note,i)=>paragraph(note,'info',24,false,i?0:8));
      for(const review of model.reviews||[])paragraph(review,'review');
    }
    function paragraph(text,type='info',size=24,bold=false,before=0){
      const warn=type==='review',inset=warn?12:0,h=size+6;
      const runs=lines(text,width-2*inset,size,bold,measure).map((value,i)=>({
        ...part(value,size,bold),x:inset,y:before+inset+h*(i+.5),color:warn?'#7A1328':ink
      }));
      rows.push({type,runs,height:before+2*inset+h*runs.length,bg:warn?'#FDE8EC':''});
    }
    if(quote){
      rows.push({type:'heading',runs:[{...part('料金のまとめ（円）',38,true),x:0,y:52}],height:86,rule:2});
      const widths=[.36,.18,.14,.16,.16];
      const line=(type,cells,spans,height,bg)=>{
        let at=0,left=0;
        const edges=[],runs=cells.map((text,i)=>{
          const w=width*widths.slice(at,at+=spans[i]).reduce((a,b)=>a+b),x=left;
          edges.push(left/width);
          left+=w;
          const start=type!=='tiers'&&!i;
          return {...part(text,24,true),x:start?x+10:x+w/2,y:height/2,align:start?'left':'center',max:w-(start?16:8),color:ink};
        });
        rows.push({type,height,runs,bg,columns:cells.length,edges,monthStart:type!=='tiers'});
      };
      line('tiers',quote.headers,[1,1,1,1,1],48,green);
      for(const row of quote.rows)line('amount',row.cells,row.spans,row.total?56:48,row.total?'#FFF6B8':'');
      quote.notes.forEach((note,i)=>paragraph(note,'info',24,false,i?0:8));
      return rows;
    }
    if(plan){
      rows.push({type:'heading',runs:[{...part('スケジュールのまとめ',38,true),x:0,y:52}],height:86,rule:2});
      const n=plan.heads.length,first=[.4,.3,.22][n-1]||.2,small=n>2?18:24,name=n>2?20:24;
      const line=(type,cells,spans,bg,start)=>{
        const unit=(1-first)/(3*n),edges=[],runs=[];
        let at=0,left=0,deep=1;
        cells.forEach((cell,i)=>{
          const w=width*(at?unit*spans[i]:first+unit*(spans[i]-1)),x=left,text=cell.text??cell,head=type==='schedule';
          at+=spans[i];
          edges.push(left/width);
          left+=w;
          if(i||head){runs.push({...part(text,head?Math.min(name,22):small,true),x:x+w/2,line:0,align:'center',max:w-6,color:cell.expired?'#627475':ink});return}
          const parts=lines(text,w-18,name,true,measure);
          deep=parts.length;
          parts.forEach((t,k)=>runs.push({...part(t,name,true),x:x+10,line:k-(deep-1)/2,align:'left',max:w-16,color:ink}));
        });
        const height=Math.max(n>2?46:48,deep*(name+4)+8);
        for(const run of runs)run.y=height/2+run.line*(name+4);
        rows.push({type,height,runs,bg,columns:cells.length,edges,monthStart:start});
      };
      line('schedule',['情報誌',...plan.heads],[1,...plan.heads.map(()=>3)],green);
      line('schedule',['',...plan.heads.flatMap(()=>['申込締切','校了日','発行日'])],Array(1+3*n).fill(1),green);
      for(const row of plan.rows){
        if(row.section)line('section',[row.section],[1+3*n],'#F0F7F6',true);
        else line('plan',[row.name,...row.cells],Array(1+3*n).fill(1),'',row.start);
      }
      plan.notes.forEach((note,i)=>paragraph(note,'info',24,false,i?0:8));
      return rows;
    }
    const badge=measure(group.kind,24,true)+24;
    const names=lines(group.heading,width-badge-16,38,true,measure);
    const runs=names.map((name,i)=>({...part(name,38,true),x:0,y:52+i*44}));
    const last=runs.at(-1);
    runs.push({...part(group.kind,24,true),x:measure(last.text,38,true)+28,y:last.y,badge});
    rows.push({type:'heading',runs,height:30+44*names.length+12,rule:2});
    for(const v of group.editions){
      paragraph((group.editions.length>1?v.name+'　':'')+v.copies+'　'+v.region,'edition',24,true);
      for(const note of v.notes)paragraph(note);
    }
    for(const note of group.notes)paragraph(note);
    table(group.calendar);
    if(group.rates)table(group.rates,true);
    return rows;
  }
  function paginate(blocks){
    const pages=[];
    const sum=rows=>rows.reduce((n,r)=>n+r.height,0);
    function place(rows){
      const height=sum(rows);
      if(height>limit)throw Error('月号が画像の高さを超えています');
      let page=pages.at(-1);
      if(!page||page.height+gap+height>4000){
        page={height:top+gap,rows:[]};
        pages.push(page);
      }else page.height+=gap;
      page.rows.push(...rows);
      page.height+=height;
    }
    for(const rows of blocks){
      if(sum(rows)<=limit){place(rows);continue}
      const starts=rows.flatMap((r,i)=>r.monthStart?[i]:[]);
      const prefix=rows.slice(0,starts[0]);
      let chunk=prefix;
      starts.forEach((start,i)=>{
        const month=rows.slice(start,starts[i+1]);
        if(chunk!==prefix&&sum(chunk)+sum(month)>limit){place(chunk);chunk=prefix}
        chunk=chunk.concat(month);
      });
      place(chunk);
    }
    return pages;
  }
  async function fonts(){
    const fallback='sans-serif',family='"Zen Kaku Gothic New",sans-serif';
    if(!document.fonts)return fallback;
    let timer;
    try{
      return await Promise.race([new Promise(resolve=>{timer=setTimeout(()=>resolve(fallback),3000)}),
        (async()=>{
          await Promise.all([500,700].map(w=>document.fonts.load(w+' 30px "Zen Kaku Gothic New"','情報誌スケジュール123')));
          await document.fonts.ready;
          return family;
        })()]);
    }catch{return fallback}finally{clearTimeout(timer)}
  }
  // extrasは{quote:料金のまとめ}・{plan:スケジュールのまとめ}。groupsを空にすれば、それだけの画像になる。
  async function images(groups,day,asOf,extras=[],name='情報誌スケジュール'){
    groups=[...groups,...extras];
    const family=await fonts(),canvas=document.createElement('canvas');
    canvas.width=1080;
    const c=canvas.getContext('2d');
    function font(size,bold){c.font=(bold?'700 ':'500 ')+size+'px '+family}
    function measure(s,size,bold){font(size,bold);return c.measureText(s).width}
    const pages=paginate(groups.map(g=>rowsFor(g,measure))),files=[];
    for(const [i,page] of pages.entries()){
      canvas.height=page.height;
      c.textBaseline='middle';
      function rect(x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h)}
      function draw(s,x,y,size,bold=true,color=ink,align='left',max=984){
        font(size,bold);c.fillStyle=color;c.textAlign=align;c.fillText(s,x,y,max);
      }
      rect(0,0,1080,page.height,'white');
      rect(0,0,1080,88,'#FFF6B8');
      draw(name,48,44,40);
      const created=day.replaceAll('-','/')+' 作成';
      draw(created,1032,44,26,true,ink,'right');
      if(pages.length>1)draw((i+1)+'/'+pages.length,1008-measure(created,26,true),44,26,true,ink,'right');
      draw('カレンダー：'+asOf.replaceAll('-','/')+'版',48,112,24);
      let y=top;
      for(const r of page.rows){
        if(r.type==='heading'&&y>top)y+=gap;
        if(r.bg)rect(48,y,width,r.height,r.bg);
        if(r.columns){
          const line='#C9DBDA';
          rect(48,y,width,1,line);
          rect(48,y+r.height-1,width,1,line);
          for(let i=0;i<r.columns;i++)rect(48+Math.round((r.edges?.[i]??i/r.columns)*width),y,1,r.height,line);
          rect(48+width-1,y,1,r.height,line);
        }
        if(r.rule)rect(48,y,width,r.rule,r.rule===2?teal:'#C9DBDA');
        for(const t of r.runs){
          if(t.badge)rect(48+t.x-12,y+t.y-18,t.badge,36,'#FFEF9E');
          draw(t.text,48+t.x,y+t.y,t.size,t.bold,t.color,t.align,t.max);
        }
        y+=r.height;
      }
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
      if(!blob)throw Error('PNG');
      files.push({blob,filename:name+'_'+day+(pages.length>1?'_'+(i+1):'')+'.png'});
    }
    return files;
  }
  async function save(d,file){
    let result;
    try{result=await d?.save({filename:file.filename,data:file.blob})}catch(e){result=e}
    if(result?.saved===true||result?.code==='saved'||result?.status==='saved'||result==='saved')return '保存しました';
    if(result?.code==='declined')return '保存を取りやめました';
    if(result?.code==='rate_limited')return '少し待ってからもう一度押してください';
    return '';
  }
  return {lines,rowsFor,paginate,images,save};
})();
if(typeof module!=='undefined')module.exports=mediaExport;
