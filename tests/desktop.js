'use strict';
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const html=require('node:fs').readFileSync(__dirname+'/../site/index.html','utf8');
const css=html.split('<style>')[1].split('</style>')[0].replaceAll('\r','');
const [original,desktop]=css.split('/* PC専用');
// ADD9直前の全宣言を順序も含めて比較（共通・端末枠・600px以下）。
assert.equal(createHash('sha256').update(original).digest('hex'),
  '9366394dac9b775fa4315fed85b84921b6e5b28b4871aaef0a6be50c84145a4a');
// 追加分はPC幅と枠外の表示切替にのみ適用する。
let depth=0;
for(const part of desktop.replace(/^[^*]*.*?\*\//,'').split(/([{}])/)){
  if(part==='{')depth++;
  else if(part==='}')depth--;
  else if(!depth&&part.trim())assert.match(part.trim(),
    /^@(?:media\(min-width:800px\)|container(?:\((?:width > 600px|width >= 1100px|(?:600|1100)px <=? width < \d+px)\)))$/);
}
assert.equal(depth,0);
assert.doesNotMatch(desktop,/scaleX|style\s*\(|Arial|padding-right:270px/i);
assert.doesNotMatch(html,/--fit|--align|fitCells|fitLabel|fitMonth|--stack/);
assert.match(desktop,/\.grid:has\(\.weekly\)\{grid-template-columns:repeat\(auto-fit,minmax\(264px,1fr\)\)/);
assert.match(desktop,/\.grid:has\(\.weekly .*nth-child\(5\)\)\{grid-template-columns:repeat\(auto-fit,minmax\(330px,1fr\)\)/);
assert.match(desktop,/\.grid\{grid-template-columns:repeat\(auto-fill,minmax\(max\(200px,/);
assert.match(desktop,/\.overflow \.moved\{display:inline\}/);
for(const cls of ['many','tabular']){
  const band='#results:has(.'+cls+') .band';
  assert.ok(desktop.includes(band+' .lists{position:relative;padding-top:32px}'));
  assert.ok(desktop.includes(band+' .lists details+details summary{top:0;left:50%}'));
}
assert.match(desktop,/grid-template-columns:260px minmax\(0,1fr\) 280px/);
assert.match(desktop,/grid-template-columns:repeat\(auto-fill,minmax\(360px,1fr\)\)/);
assert.match(desktop,/\.editions\.many\{[^}]*repeat\(2,/);
assert.match(desktop,/\.lists summary\{position:absolute;grid-area:2\/3/);
assert.match(html,/<meta name="robots" content="noindex">/);
console.log('Node OK: 既存CSSの一致・PC用条件・日程と料金の列・版一覧・まとめ・月号の最小幅・横縮小なし');
