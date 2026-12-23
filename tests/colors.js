const assert=require('node:assert/strict');
const html=require('node:fs').readFileSync(__dirname+'/../site/index.html','utf8');
assert.doesNotMatch(html,/ffec00|box-shadow/i);
assert.match(html,/--yellow:#FFF6B8/);
assert.match(html,/header\{background:var\(--yellow\);color:#143f44/);
assert.match(html,/\.tag\{background:#FFEF9E;color:#153f42/);
assert.match(html,/--accent:light-dark\(#1f5c63,#FFF1A3\)/);
assert.match(html,/form\{[^}]*background:white[^}]*border:2px solid #1F5C63/);
function luminance(hex){
  const rgb=hex.match(/../g).map(h=>parseInt(h,16)/255)
    .map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);
  return rgb[0]*0.2126+rgb[1]*0.7152+rgb[2]*0.0722;
}
const ratios=['627475 ffffff','a2bfbd 0e3035','7A1328 FDE8EC','143f44 FFF6B8','153f42 FFEF9E','143f44 ffffff','1F5C63 ffffff',
  '1F5C63 f0f7f6','dcf5f3 0e3035','dcf5f3 183f45','FFF1A3 183f45','21090e E4506A'].map(pair=>{
  const [a,b]=pair.split(' ').map(luminance).sort((a,b)=>a-b);
  const ratio=(b+0.05)/(a+0.05);
  assert.ok(ratio>=4.5,pair+' '+ratio);
  return ratio;
});
console.log('Node OK: 配色・文字コントラスト最小 '+Math.min(...ratios).toFixed(2)+':1');

const {assignColors,labelInk,mediaKey}=require('../site/search');
const palette=['#1F5C63','#E07A5F','#3D6FB6','#8A5BA6','#5B9A3C','#C2477F','#B7791F','#2AA5A0','#7A4B32','#6B7280'];
const groups=Array.from({length:12},(_,i)=>[{pref:'県',name:'誌'+i}]);
for(let count=1;count<=12;count++){
  const rows=assignColors(groups.slice(0,count));
  assert.equal(rows.length,count);
  rows.forEach(({number,color,band},i)=>{
    assert.equal(number,i+1);
    assert.equal(color,palette[i%10]);
    assert.equal(band,i<10?0:1);
    const [lo,hi]=[color,labelInk(color)].map(c=>luminance(c.slice(1))).sort((a,b)=>a-b);
    assert.ok((hi+.05)/(lo+.05)>=4.5);
  });
}
const slots=rows=>new Map(rows.flatMap(r=>r.keys.map(k=>[k,r.number])));
const initial=assignColors(groups);
const rest=groups.filter((_,i)=>i!==1&&i!==4);
const surviving=assignColors(rest,slots(initial));
assert.deepEqual(surviving,initial.filter(r=>![2,5].includes(r.number)));
const added=assignColors([...rest,groups[4],groups[1]],slots(surviving));
assert.deepEqual(added.slice(0,-2),surviving);
assert.deepEqual(added.slice(-2).map(r=>r.number),[2,5]);
const combined=assignColors([[...groups[0],...groups[2]],groups[1]]);
assert.equal(slots(assignColors([groups[1],groups[2]],slots(combined))).get(mediaKey(groups[2][0])),1);
console.log('Node OK: 1〜12誌の色・番号・11誌以降の縞・文字比4.5以上・空き色順・版の解除');
