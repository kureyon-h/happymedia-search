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
