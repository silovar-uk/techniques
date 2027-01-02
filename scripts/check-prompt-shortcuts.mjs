import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const data=JSON.parse(readFileSync(new URL('../data/prompt-shortcuts.json',import.meta.url),'utf8'));
const script=readFileSync(new URL('../prompt-shortcuts.js',import.meta.url),'utf8');
const marker='window.PromptShortcuts={render,onSlash,onEscape};';
assert.ok(script.includes(marker),'Missing shortcut public interface');
const instrumented=script.replace(marker,marker+'\nwindow.__shortcutTest={state,score,results,aliases,combined,warnings,RECIPES,currentPath,eligibleDiscoveryItems,drawDiscovery,buildDiscoveryContent,quiz,quizPool,scopedPool,question,rate,rating,readRatings};');
const saved=new Map();
const env={
  window:{},location:{hash:'#/prompt-transforms/shortcuts'},
  localStorage:{getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)},
  console
};
vm.runInNewContext(instrumented,env,{filename:'prompt-shortcuts.js'});
const t=env.window.__shortcutTest;
assert.ok(t,'Shortcut testing hooks failed');
t.state.items=data;
assert.ok(data.length>=64,'Personal shortcuts must not fall below the tested baseline of 64');
assert.ok(data.filter(x=>x.kind==='prompt').length>=61,'Prompts must not fall below the tested baseline of 61');
assert.equal(new Set(data.map(item=>item.key)).size,data.length,'Duplicate aliases');
assert.equal(data.find(x=>x.key==='tm')?.content,'端的に短く答えて。','tm shortcut should preserve original text');
for(const key of ['そらあめ','ちらたか']){
  const entry=data.find(item=>item.key===key);
  assert.ok(entry, key+' shortcut missing');
  assert.ok(!/[\r\n]/.test(entry.content), key+' content should be a single line');
  assert.ok([...entry.content].length<=60 || (entry.shortContent&&[...entry.shortContent].length<=60), key+' needs a 60-character variant');
  assert.ok(t.buildDiscoveryContent(entry).includes(entry.content), key+' original should appear on discovery');
  if(entry.shortContent)assert.ok(t.buildDiscoveryContent(entry).includes(entry.shortContent), key+' short version should appear on discovery');
}
assert.deepEqual([...t.aliases('りさりさ＋せいぷろ')],['りさりさ','せいぷろ'],'Japanese plus separator');
assert.deepEqual([...t.aliases('りさりさ せいぷろ')],['りさりさ','せいぷろ'],'Space separator');

for(const key of ['しゅはれ','ぜろべす','すきゃぺあ','ぽとふぉり','いもちょう','へそどこ']){
  const hit=data.find(item=>item.key===key);
  assert.ok(hit,key+' missing');
  t.state.search=key;t.state.intent='すべて';t.state.role='すべて';
  assert.equal(t.results()[0]?.key,key,'Exact alias search should rank first: '+key);
}
t.state.search='';t.state.intent='作る';t.state.role='主指示';
assert.ok(t.results().some(x=>x.key==='しゅはれ'),'Two-axis search should find shuhare');
assert.ok(t.results().every(x=>x.intent==='作る'&&x.role==='主指示'),'Filter leakage');

t.state.intent='すべて';t.state.role='すべて';
t.state.selected=['りさりさ'];
assert.equal(t.combined(),data.find(x=>x.key==='りさりさ').content,'Single alias must be byte-faithful');
t.state.selected=['りさりさ','せいぷろ'];
const multi=t.combined();
assert.ok(multi.includes('【りさりさ｜')&&multi.includes('【せいぷろ｜'),'Composition labels missing');
assert.ok(multi.indexOf('【りさりさ｜')<multi.indexOf('【せいぷろ｜'),'Composition should preserve ordering');
t.state.selected=['ぜんぞ','みつもん'];
assert.ok(t.warnings().some(x=>x.includes('質問数')),'Conflict warning missing');
t.state.selected=['さごあつ','すきゃぺあ'];
assert.ok(t.warnings().some(x=>x.includes('出力形式')),'Output collision warning missing');
for(const recipe of t.RECIPES){
 assert.ok(recipe.keys.every(key=>data.some(x=>x.key===key&&x.kind==='prompt')),recipe.label+' has invalid shortcut');
}

const eligible=t.eligibleDiscoveryItems();
assert.equal(eligible.length,data.filter(x=>x.kind==='prompt').length,'Only actual prompts belong in discovery');
const seen=new Set();
for(let i=0;i<eligible.length;i++){
  const drawn=t.drawDiscovery();
  assert.ok(drawn&&drawn.kind==='prompt','Discovery must never pick a link');
  assert.ok(!seen.has(drawn.key),'Discovery repeated a prompt before full cycle');
  seen.add(drawn.key);
}
const last=t.state.discoveryKey;
assert.notEqual(t.drawDiscovery().key,last,'Discovery must not repeat at deck boundary');
assert.ok(t.buildDiscoveryContent(data.find(x=>x.key==='しゅはれ')).includes('UX重視'),'Discovery should show actual title');
assert.ok(t.buildDiscoveryContent(data.find(x=>x.key==='しゅはれ')).includes('プロンプト原文'),'Discovery should expose original text');
env.location.hash='#/prompt-transforms/shortcuts';
assert.equal(t.currentPath(),'','List route');
env.location.hash='#/prompt-transforms/shortcuts/'+encodeURIComponent('せいぷろ');
assert.equal(t.currentPath(),'せいぷろ','Detail route');
console.log('✓ Shortcut UI smoke tests: search, classification, composition, warning, recipe, routes, nonrepeating discovery');

// Each direction must present a complete card, with the answer hidden until flipped.
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");
for(const mode of ['use','key','text']){
  t.quiz.mode=mode;
  t.state.discoveryDeck=[];
  const pool=t.quizPool();
  assert.equal(pool.length,mode==='text'?new Set(eligible.map(x=>x.content)).size:eligible.length);
  const unique=new Set();
  for(let i=0;i<pool.length;i++){
    const item=t.drawDiscovery(),question=t.question(item);
    assert.equal(question.main,mode==='key'?item.key:mode==='text'?item.content:item.title);
    assert.ok(!unique.has(question.main),'Duplicate question: '+item.key);
    unique.add(question.main);
    const [front,back]=t.buildDiscoveryContent(item).split('class="pq-side pq-back" inert aria-hidden="true"');
    assert.ok(front.includes(escape(question.main)));
    assert.ok(!front.includes('data-pq-rate')&&!front.includes('psDiscoverCopy'));
    assert.ok(back.includes('<strong>'+escape(item.key)+'</strong>'));
    assert.ok(back.includes('<pre tabindex="0">'+escape(item.content)+'</pre>'));
    for(const alias of eligible.filter(x=>x.content===item.content))assert.ok(back.includes(escape(alias.key)));
  }
}
t.quiz.mode='use';
const [again,known]=eligible;
assert.ok(t.rate(again,'again')&&t.rate(known,'known'));
t.quiz.ratings=t.readRatings();
assert.equal(t.rating(again),'again');
assert.equal(t.rating(known),'known');
assert.ok(!t.scopedPool().includes(known));
t.state.discoveryKey='';
assert.equal(t.drawDiscovery().key,again.key,'Start next round with a review');
t.quiz.scope='again';
assert.deepEqual([...t.scopedPool()],[again]);
t.quiz.mode='key';
assert.equal(t.rating(known),'','Ratings are specific to each direction');
assert.equal(t.scopedPool().length,0);
t.quiz.mode='use';
t.quiz.scope='all';
assert.equal(t.scopedPool().length,eligible.length);
t.quiz.ratings.set('use/'+known.key,Date.now()-7*86400000);
assert.equal(t.rating(known),'','Return to review after one week');
t.quiz.scope='due';
for(const item of eligible)t.rate(item,'known');
t.state.discoveryDeck=[];
assert.equal(t.drawDiscovery(),undefined);
assert.match(t.buildDiscoveryContent(undefined),/今日の分は完了/);
console.log('✓ Prompt quiz: 3 directions, full texts, aliases, review order, storage, expiry, completion');
