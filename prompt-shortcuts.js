(() => {
  'use strict';
  const DATA_URL = 'data/prompt-shortcuts.json';
  const ROOT = '#/prompt-transforms/shortcuts';
  const INTENTS = ['すべて','調べる','考える','書く','作る','学ぶ','整理する','進める','リンク'];
  const ROLES = ['すべて','主指示','視点追加','品質強化','表現調整','出力指定','進行指定','リンク'];
  const FAVORITES_KEY = 'techniques:shortcut-favorites';
  const SORT_KEY = 'techniques:shortcut-sort';
  const SORT_OPTIONS = [
    {value:'newest',label:'追加順（新しい順）'},
    {value:'oldest',label:'追加順（古い順）'},
    {value:'kana',label:'五十音順（合言葉）'},
    {value:'title',label:'タイトル順'},
    {value:'relevance',label:'検索関連度・お気に入り順'}
  ];
  const kanaCollator = new Intl.Collator('ja',{sensitivity:'base',numeric:true});
  const RECIPES = [
    {label:'調査を深く',description:'調査 → 品質検証 → 別の裏付け',keys:['りさりさ','せいぷろ','どうべつ']},
    {label:'発想をひっくり返す',description:'前提を外す → 違う分野 → 失敗検証',keys:['ぜろべす','ちがぶん','あくべん']},
    {label:'記事を立体化する',description:'面白い調査 → 構成 → 視覚化',keys:['おもこふう','はいよ','びじゅさし']},
    {label:'UIを仕様にする',description:'体験設計 → 設計監査 → 実装仕様',keys:['しゅはれ','せいぷろ','こでしよ']}
  ];
  let listClickController = null;
  const html = value => String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");
  const normalize = value => String(value ?? '').normalize('NFKC').toLowerCase();
  const $ = selector => document.querySelector(selector);
  const byKey = key => state.items.find(item => item.key === key);
  const currentPath = () => decodeURIComponent(location.hash.replace(/^#\/?/, '').split('/').slice(2).join('/')) .replace(/^shortcuts(?:\/|$)/, '');
  const detailUrl = key => ROOT + '/' + encodeURIComponent(key);
  const isActive = () => location.hash.replace(/^#\/?/, '').startsWith('prompt-transforms/shortcuts');
  const terms = query => normalize(query.trim()).split(/\s+/).filter(Boolean);
  const aliases = query => [...new Set(String(query).split(/[\s、，,+＋;/／]+/).map(key => key.trim()).filter(Boolean))];
  const storage = () => {try {const rows = JSON.parse(localStorage.getItem(FAVORITES_KEY)||'[]');return new Set(Array.isArray(rows)?rows.filter(x=>typeof x==='string').map(key=>key==='せい'?'せいぷろ':key):[]);}catch{return new Set();}};
  const savedSort = () => {
    try {
      const value=localStorage.getItem(SORT_KEY);
      return SORT_OPTIONS.some(option=>option.value===value)?value:'newest';
    } catch {return 'newest';}
  };
  const state = {items:[],promise:null,search:'',intent:'すべて',role:'すべて',favoritesOnly:false,
    favorites:storage(),sort:savedSort(),selected:[],collapsedOriginals:new Set(),listLimit:14,listScroll:0,moreFilters:false,showFull:true,returnFocus:null,discoveryDeck:[],discoveryKey:''};

  function announce(text) {const status=$('#siteStatus');if(status) status.textContent=text;}
  async function load() {
    if(state.items.length) return state.items;
    if(!state.promise) state.promise=fetch(DATA_URL,{cache:'no-store'})
      .then(response=>{if(!response.ok)throw new Error('HTTP '+response.status);return response.json();})
      .then(rows=>{
        if(!Array.isArray(rows)||!rows.length||rows.some(r=>!r.key||!r.title||!r.intent||!r.role||!['prompt','link'].includes(r.kind)))throw Error('Invalid shortcut data');
        if(new Set(rows.map(r=>r.key)).size!==rows.length)throw Error('Duplicate aliases');
        state.items=rows;return rows;
      }).catch(error=>{state.promise=null;throw error;});
    return state.promise;
  }


  const QUIZ_KEY = 'techniques:prompt-quiz-v1';
  const QUIZ_MODES = {
    use: {label:'用途 → 合言葉', ask:'この用途に合う合言葉は？'},
    key: {label:'合言葉 → 原文', ask:'どんな指示を出せる？'},
    text: {label:'原文 → 合言葉', ask:'この原文を呼び出す合言葉は？'}
  };
  const WEEK = 7 * 24 * 60 * 60 * 1000;
  function readRatings(){
    try {return new Map(JSON.parse(localStorage.getItem(QUIZ_KEY)||'[]'));}
    catch {return new Map();}
  }
  const quiz = {mode:'use',scope:'due',ratings:readRatings(),total:0};
  const ratingId = item => quiz.mode+'/'+item.key;
  function rating(item){
    const value=quiz.ratings.get(ratingId(item));
    if(value==='again')return 'again';
    return Number.isFinite(value)&&Date.now()-value<WEEK?'known':'';
  }
  function rate(item,grade){
    quiz.ratings.set(ratingId(item),grade==='known'?Date.now():'again');
    try {localStorage.setItem(QUIZ_KEY,JSON.stringify([...quiz.ratings]));return true;}
    catch {return false;}
  }
  function eligibleDiscoveryItems() {
    return state.items.filter(item=>item.kind==='prompt'&&typeof item.content==='string'&&item.content.trim());
  }
  function quizPool(){
    // Identical source text has just one question in reverse, but both keys are valid.
    const seen=new Set();
    return eligibleDiscoveryItems().filter(item=>{
      if(quiz.mode==='text'&&seen.has(item.content))return false;
      seen.add(item.content);
      return true;
    });
  }
  function scopedPool(){
    return quizPool().filter(item=>quiz.scope==='all'||
      (quiz.scope==='again'?rating(item)==='again':rating(item)!=='known'));
  }
  function refillDiscoveryDeck() {
    const keys=scopedPool().map(item=>item.key);
    for(let i=keys.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      [keys[i],keys[j]]=[keys[j],keys[i]];
    }
    // Pop review cards first. Never repeat the last prompt across round boundaries.
    if(quiz.scope==='due')keys.sort((a,b)=>Number(rating(byKey(a))==='again')-Number(rating(byKey(b))==='again'));
    if(keys.length>1&&keys[keys.length-1]===state.discoveryKey){
      [keys[keys.length-2],keys[keys.length-1]]=[keys[keys.length-1],keys[keys.length-2]];
    }
    state.discoveryDeck=keys;
    quiz.total=keys.length;
  }
  function drawDiscovery() {
    if(!state.discoveryDeck.length)refillDiscoveryDeck();
    state.discoveryKey=state.discoveryDeck.pop()||'';
    return byKey(state.discoveryKey);
  }
  function shortVersion(item) {
    if (!item?.shortContent) return '';
    return '<div class="ps-short-version"><div class="ps-short-head"><strong>60文字以内版 <small>'+[...item.shortContent].length+'文字</small></strong><button type="button" data-ps-copy-short="'+html(item.key)+'">短縮版をコピー</button></div><p>'+html(item.shortContent)+'</p></div>';
  }
  function question(item){
    const ask=QUIZ_MODES[quiz.mode].ask;
    if(quiz.mode==='key')return {ask,main:item.key};
    if(quiz.mode==='text')return {ask,main:item.content};
    return {ask,main:item.title,hint:item.summary.split('参考リンク')[0]};
  }
  function quizHeader(){
    const pool=quizPool();
    const again=pool.filter(item=>rating(item)==='again').length;
    const due=pool.filter(item=>rating(item)!=='known').length;
    const scopes={due:'今日の分 '+due,again:'まだ '+again,all:'すべて '+pool.length};
    return `<div class="pq-options">
      <div class="pq-modes" role="group" aria-label="出題の向き">
        ${Object.entries(QUIZ_MODES).map(([mode,info])=>`<button type="button" data-pq-mode="${mode}" aria-pressed="${mode===quiz.mode}">${info.label}</button>`).join('')}
      </div>
      <select id="psQuizScope" aria-label="出題範囲">
        ${Object.entries(scopes).map(([scope,name])=>`<option value="${scope}"${quiz.scope===scope?' selected':''}>${name}</option>`).join('')}
      </select>
    </div>`;
  }
  function buildDiscoveryContent(item) {
    if(!item)return `<div class="pq-empty"><strong>${quiz.scope==='again'?'「まだ」のカードはありません。':'今日の分は完了です。'}</strong>
      <button type="button" data-pq-all>すべての問題から出題</button></div>`;
    const q=question(item);
    const other=eligibleDiscoveryItems().filter(x=>x.key!==item.key&&x.content===item.content);
    const number=quiz.total-state.discoveryDeck.length;
    const tag=rating(item);
    const meta=`<div class="pq-meta"><b>${html(item.intent)}<span> / </span>${html(item.role)}</b>
      <small>${tag==='again'?'復習中':tag==='known'?'覚えた':''}</small>
      <span>${number} / ${quiz.total}</span></div>`;
    return `<article class="pq-stage" aria-label="${number}問目">
      <div class="pq-turn">
        <div class="pq-side pq-front">
          ${meta}
          <button type="button" class="pq-face" data-pq-flip aria-expanded="false">
            <span class="pq-ask">${q.ask}</span>
            <strong class="pq-main pq-${quiz.mode}">${html(q.main)}</strong>
            ${q.hint?`<span class="pq-hint">${html(q.hint)}</span>`:''}
          </button>
          <div class="pq-foot">
            <button type="button" id="psQuizListen" aria-pressed="false"><span class="pq-wave" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span>問題を聞く</span></button>
            <button type="button" id="psDiscoverNext">次へ</button>
            <button type="button" data-pq-flip class="pq-primary">答えを見る</button>
          </div>
        </div>
        <div class="pq-side pq-back" inert aria-hidden="true">
          ${meta}
          <div class="pq-answer">
            <button type="button" class="pq-answer-title" data-pq-flip aria-expanded="true">
              <strong>${html(item.key)}</strong>
              ${other.length?`<span>同じ原文の合言葉　${other.map(x=>html(x.key)).join('・')}</span>`:''}
              <b>${html(item.title)}</b>
            </button>
            <div class="pq-source"><b>プロンプト原文</b><button type="button" id="psDiscoverCopy">原文をコピー</button></div>
            <pre tabindex="0">${html(item.content)}</pre>
            ${shortVersion(item)}
            <div class="pq-tools">
              <button type="button" id="psDiscoverFavorite" aria-pressed="false">☆ 保存</button>
              <button type="button" id="psDiscoverAdd" aria-pressed="false">＋ 組み合わせ</button>
              <a href="${detailUrl(item.key)}">詳細 ↗</a>
            </div>
          </div>
          <div class="pq-foot">
            <button type="button" data-pq-flip>問題に戻る</button>
            <button type="button" data-pq-rate="again">まだ</button>
            <button type="button" data-pq-rate="known" class="pq-primary">覚えた</button>
          </div>
        </div>
      </div>
    </article>`;
  }
  let reading=null;
  function stopReading(){
    if(!reading)return;
    reading=null;
    window.speechSynthesis.cancel();
    const button=$('#psQuizListen');
    if(!button)return;
    button.setAttribute('aria-pressed','false');
    button.lastElementChild.textContent='問題を聞く';
  }
  function quizNote(text){
    const note=$('#psQuizNote');
    if(note)note.textContent=text;
  }
  function readQuestion(item,button){
    if(reading){stopReading();return;}
    const error=()=>quizNote('読み上げには日本語の音声を使える端末が必要です。');
    if(!window.speechSynthesis||!window.SpeechSynthesisUtterance){error();return;}
    const q=question(item);
    const voice=new SpeechSynthesisUtterance([q.ask,q.main,q.hint].filter(Boolean).join('。'));
    voice.lang='ja-JP';
    voice.rate=0.94;
    voice.onend=()=>{if(reading===voice)stopReading();};
    voice.onerror=()=>{if(reading===voice){stopReading();error();}};
    reading=voice;
    button.setAttribute('aria-pressed','true');
    button.lastElementChild.textContent='停止';
    try {window.speechSynthesis.speak(voice);} catch {stopReading();error();}
  }
  function flipDiscovery(){
    stopReading();
    const stage=$('.pq-stage');
    const revealed=stage.classList.toggle('is-revealed');
    const active=stage.querySelector(revealed?'.pq-back':'.pq-front');
    const hidden=stage.querySelector(revealed?'.pq-front':'.pq-back');
    active.removeAttribute('inert');
    active.removeAttribute('aria-hidden');
    active.querySelector('.pq-answer,.pq-face').scrollTop=0;
    active.querySelector('[data-pq-flip]').focus({preventScroll:true});
    hidden.setAttribute('inert','');
    hidden.setAttribute('aria-hidden','true');
  }
  function updateDiscoveryActions() {
    const item=byKey(state.discoveryKey);
    if(!item)return;
    const favorite=$('#psDiscoverFavorite'),add=$('#psDiscoverAdd');
    if(favorite){
      const saved=state.favorites.has(item.key);
      favorite.textContent=saved?'★ 保存済み':'☆ 保存';
      favorite.setAttribute('aria-pressed',String(saved));
      favorite.setAttribute('aria-label',item.key+(saved?'の保存を解除':'を保存'));
    }
    if(add){
      const selected=state.selected.includes(item.key);
      add.textContent=selected?'✓ 組み合わせに追加済み':'＋ 組み合わせ';
      add.setAttribute('aria-pressed',String(selected));
      add.setAttribute('aria-label',item.key+(selected?'を組み合わせから外す':'を組み合わせに追加'));
    }
  }
  const defaultNote='「まだ」は次の周回で優先。「覚えた」は7日後に再出題。';
  function updateDiscovery(message='',focus=true) {
    stopReading();
    const item=byKey(state.discoveryKey);
    const host=$('#psDiscoverContent');
    host.innerHTML=quizHeader()+buildDiscoveryContent(item);
    updateDiscoveryActions();
    quizNote(message||defaultNote);
    if(focus)host.querySelector('.pq-face,[data-pq-all]')?.focus({preventScroll:true});
  }
  function resetQuiz(scope){
    quiz.scope=scope;
    state.discoveryDeck=[];
    drawDiscovery();
    updateDiscovery();
  }

  function score(item, query) {
    if(!query) return 0;
    const t=terms(query);
    const bits=[item.key,item.title,item.summary,item.category,item.intent,item.role,...(item.keywords||[]),item.kind==='prompt'?item.content:'',item.shortContent||''];
    const normalized=bits.map(normalize);
    if(!t.every(word=>normalized.some(value=>value.includes(word))))return -1;
    const name=normalize(item.key), title=normalize(item.title), tags=normalize([...(item.keywords||[]),item.intent,item.role].join(' '));
    let points=0;
    t.forEach(word=>{
      if(name===word)points+=110;
      else if(name.startsWith(word))points+=70;
      else if(name.includes(word))points+=50;
      if(title.includes(word))points+=35;
      if(tags.includes(word))points+=25;
      if(normalize(item.summary).includes(word))points+=12;
    });
    return points;
  }
  function results() {
    return state.items.map(item=>({item,score:score(item,state.search)})).filter(({item,score})=>
      score>=0&&(state.intent==='すべて'||item.intent===state.intent)&&
      (state.role==='すべて'||item.role===state.role)&&
      (!state.favoritesOnly||state.favorites.has(item.key))
    ).sort((a,b)=>{
      if(state.sort==='oldest')return a.item.order-b.item.order;
      if(state.sort==='kana')return kanaCollator.compare(a.item.key,b.item.key)||a.item.order-b.item.order;
      if(state.sort==='title')return kanaCollator.compare(a.item.title,b.item.title)||a.item.order-b.item.order;
      if(state.sort==='relevance')return (state.search.trim()?b.score-a.score:0)||
        Number(state.favorites.has(b.item.key))-Number(state.favorites.has(a.item.key))||
        b.item.order-a.item.order;
      return b.item.order-a.item.order;
    }).map(x=>x.item);
  }
  function promptItems() {return state.selected.map(byKey).filter(item=>item?.kind==='prompt');}
  function combined() {
    const selected=promptItems();
    if(!selected.length)return '';
    if(selected.length===1)return selected[0].content;
    return selected.map(item=>'【'+item.key+'｜'+item.title+'】\n'+item.content).join('\n\n――――――\n\n');
  }
  function warnings() {
    const found=new Set(state.selected),notes=[];
    if(found.has('ぜろべす')&&found.has('ぶんよく')) notes.push('ゼロベースの再考と原文を守る校正は目的が違う。編集する範囲を指定して。');
    if(found.has('ぶんよく')&&found.has('おもこふう')) notes.push('原文にない事実の追加禁止と、新しい材料の調査は別工程。');
    if(found.has('ぜんぞ')&&found.has('みつもん')) notes.push('質問数が1問と3問で衝突。どちらかを選んで。');
    if(found.has('さごあつ')&&found.has('すきゃぺあ')) notes.push('索引の出力形式が異なる。採用する形式を一つに絞って。');
    if(found.has('もくこう')&&found.has('すてばい')) notes.push('最初は目次だけ、と最後まで実行、の進行条件が競合。');
    if(found.has('たんみじ')&&found.has('がいれき')) notes.push('短い会話と丁寧な基礎説明は長さの優先順位を決めて。');
    if(found.has('じょく')&&found.has('ぶごたい')) notes.push('ジョークと格調ある文章の配分を指定すると安定する。');
    if(found.has('まずは')&&found.has('ぎゃくもん')) notes.push('この2件は実質的に同じ指示。両方を入れなくてもよい。');
    return notes;
  }

  async function copy(value,button,label) {
    if(!value)return;
    const before=button.dataset.originalLabel||button.textContent;
    button.dataset.originalLabel=before;
    try {
      if(navigator.clipboard?.writeText) await navigator.clipboard.writeText(value);
      else {
        const input=document.createElement('textarea');
        input.value=value;input.style.cssText='position:fixed;opacity:0;pointer-events:none';document.body.append(input);input.select();
        const ok=document.execCommand('copy');input.remove();if(!ok)throw Error('Clipboard not available');
      }
      button.textContent='コピー完了 ✓';button.classList.add('is-copied');
      announce(label+'をコピーしました。');
      setTimeout(()=>{if(button.isConnected){button.textContent=before;button.classList.remove('is-copied');}},1400);
    } catch(error) {
      button.textContent='コピー失敗';
      announce('コピーに失敗しました。全文表示から選択してコピーしてください。');
      const pre=button.closest('.pq-answer')?(button.hasAttribute('data-ps-copy-short')?$('.pq-answer .ps-short-version p'):$('.pq-answer pre')):($('#psFullText')||$('#psPreview'));
      if(pre){const range=document.createRange();range.selectNodeContents(pre);const selection=window.getSelection();selection?.removeAllRanges();selection?.addRange(range);}
    }
  }
  function setFavorite(key,focusRow=true) {
    state.favorites.has(key)?state.favorites.delete(key):state.favorites.add(key);
    try{localStorage.setItem(FAVORITES_KEY,JSON.stringify([...state.favorites]));}catch{}
    updateResults();
    announce(key+(state.favorites.has(key)?'をお気に入りに登録しました。':'をお気に入りから外しました。'));
    updateDiscoveryActions();
    if(focusRow){
      const btn=$('#psResults [data-ps-favorite="'+CSS.escape(key)+'"]');
      btn?.focus({preventScroll:true});
    }
  }
  function addKey(key,focusRow=true) {
    const item=byKey(key);
    if(!item||item.kind!=='prompt')return;
    state.selected.includes(key)?state.selected=state.selected.filter(x=>x!==key):state.selected.push(key);
    refreshComposer();
    updateResults();
    if(focusRow)$('#psResults [data-ps-add="'+CSS.escape(key)+'"]')?.focus({preventScroll:true});
    updateDiscoveryActions();
    announce(key+(state.selected.includes(key)?'を組み合わせに追加しました。':'を組み合わせから外しました。'));
  }
  function reorder(key,delta) {
    const i=state.selected.indexOf(key),j=i+delta;
    if(i<0||j<0||j>=state.selected.length)return;
    [state.selected[i],state.selected[j]]=[state.selected[j],state.selected[i]];
    refreshComposer();
    const focus=$('#psStack [data-ps-move="'+delta+'"][data-ps-key="'+CSS.escape(key)+'"]');
    focus?.focus({preventScroll:true});
  }

  function buildRow(item) {
    const link=item.kind==='link',favorite=state.favorites.has(item.key),picked=state.selected.includes(item.key);
    return '<article class="ps-v2-row" data-ps-row="'+html(item.key)+'">'+
      '<a class="ps-v2-row-main" href="'+detailUrl(item.key)+'" aria-label="'+html(item.key)+'の原文・詳細を開く">'+
      '<span class="ps-v2-alias-wrap"><span class="ps-v2-alias">'+html(item.key)+'</span><small class="ps-v2-addorder" title="追加順の登録番号">追加 No.'+String(item.order).padStart(3,'0')+'</small></span>'+
      '<span class="ps-v2-row-info"><strong>'+html(item.title)+'</strong><span>'+html(item.summary)+'</span>'+
      '<small>'+html(item.intent)+' · '+html(item.role)+'</small></span></a>'+
      '<div class="ps-v2-row-actions">'+
      '<button class="ps-v2-star'+(favorite?' is-active':'')+'" type="button" data-ps-favorite="'+html(item.key)+'" aria-label="'+html(item.key)+(favorite?'のお気に入り解除':'をお気に入りへ')+'" aria-pressed="'+favorite+'">'+(favorite?'★':'☆')+'</button>'+
      (link?'<a class="ps-v2-action ps-v2-open" href="'+html(item.url)+'" target="_blank" rel="noopener noreferrer" aria-label="'+html(item.key)+'のサイトを開く">開く↗</a>':
       '<button type="button" class="ps-v2-action ps-v2-copy" data-ps-copy="'+html(item.key)+'">コピー</button>'+
       '<button type="button" class="ps-v2-action ps-v2-add'+(picked?' is-added':'')+'" data-ps-add="'+html(item.key)+'" aria-label="'+html(item.key)+(picked?'を組み合わせから外す':'を組み合わせに追加')+'" aria-pressed="'+picked+'">'+(picked?'✓':'＋')+'</button>')+
      '</div><div class="ps-v2-row-body">'+
      (link?'<p class="ps-v2-row-link">リンク先：<a href="'+html(item.url)+'" target="_blank" rel="noopener noreferrer">'+html(item.url)+'</a></p>':
       '<details class="ps-v2-original" data-ps-original="'+html(item.key)+'"'+(state.collapsedOriginals.has(item.key)?'':' open')+'><summary data-ps-original-toggle="'+html(item.key)+'">プロンプト原文 <span>折りたたみ／展開</span></summary><pre>'+html(item.content)+'</pre></details>')+
      shortVersion(item)+'</div></article>';
  }
  function updateResults() {
    const host=$('#psResults');if(!host)return;
    const data=results();
    const visible=data.slice(0,state.listLimit);
    host.innerHTML=visible.length?visible.map(buildRow).join(''):
      '<div class="ps-no-results"><strong>見つからへんかった。</strong><p>合言葉を短くするか、分類を解除して探してみて。</p><button type="button" id="psResetFilters">絞り込みを解除</button></div>';
    const status=$('#psCount');if(status)status.textContent=data.length+' / '+state.items.length+'件';
    const sortSelect=$('#psSort');if(sortSelect)sortSelect.value=state.sort;
    const more=$('#psMore');if(more){more.hidden=data.length<=state.listLimit;more.textContent='さらに表示（あと'+Math.min(14,data.length-state.listLimit)+'件）';}
    document.querySelectorAll('[data-ps-intent]').forEach(button=>{
      const active=button.dataset.psIntent===state.intent;
      button.classList.toggle('is-active',active);button.setAttribute('aria-pressed',String(active));
    });
    const role=$('#psRole');if(role)role.value=state.role;
    const fav=$('#psOnlyFavorites');if(fav){fav.classList.toggle('is-active',state.favoritesOnly);fav.setAttribute('aria-pressed',String(state.favoritesOnly));fav.textContent='★ お気に入り '+state.favorites.size;}
    const shortcut=$('#psAliasSuggest');
    if(shortcut){
      const parsed=aliases(state.search);
      const selected=parsed.map(byKey);
      const ready=parsed.length>1&&selected.every(item=>item?.kind==='prompt');
      shortcut.hidden=!ready;
      if(ready)shortcut.innerHTML='<span>'+parsed.map(html).join(' ＋ ')+'</span><button type="button" id="psAddAliases">この'+parsed.length+'件を組み立てる →</button>';
    }
  }
  function refreshComposer() {
    const host=$('#psStack');
    const count=state.selected.length;
    if(host){
      host.hidden=!count;
      const list=$('#psStackList');
      if(list) list.innerHTML=promptItems().map((item,index)=>
        '<div class="ps-stack-item" data-stack-key="'+html(item.key)+'">'+
        '<span class="ps-stack-order">'+String(index+1).padStart(2,'0')+'</span>'+
        '<span class="ps-stack-text"><b>'+html(item.key)+'</b><small>'+html(item.title)+'</small></span>'+
        '<div class="ps-stack-actions">'+
        '<button type="button" data-ps-move="-1" data-ps-key="'+html(item.key)+'" aria-label="'+html(item.key)+'を上に移動" '+(index===0?'disabled':'')+'>↑</button>'+
        '<button type="button" data-ps-move="1" data-ps-key="'+html(item.key)+'" aria-label="'+html(item.key)+'を下に移動" '+(index===count-1?'disabled':'')+'>↓</button>'+
        '<button type="button" data-ps-remove="'+html(item.key)+'" aria-label="'+html(item.key)+'を削除">×</button></div></div>').join('');
      const warningsHost=$('#psWarnings');
      const notes=warnings();
      if(warningsHost){warningsHost.hidden=!notes.length;warningsHost.innerHTML=notes.map(msg=>'<p>'+html(msg)+'</p>').join('');}
      const pre=$('#psPreview');if(pre)pre.textContent=combined();
      const combinedCount=$('#psTotalCount');if(combinedCount)combinedCount.textContent=count+'件 · '+combined().length+'文字';
      const preview=$('#psPreviewDisclosure');
      if(preview)preview.open=state.showFull;
    }
    const bar=$('#psBottomBar');
    if(bar){bar.hidden=!count;bar.querySelector('#psBottomCount').textContent=count+'件を選択中';}
    document.body.classList.toggle('ps-has-stack',count>0);
    updateDiscoveryActions();
  }
  function showStack() {
    if(!state.selected.length)return;
    $('#psStack')?.scrollIntoView({behavior:'auto',block:'start'});
    const head=$('#psStackHeading');head?.focus({preventScroll:true});
  }

  function renderList() {
    document.title='プロンプトクイズ・合言葉辞書 — Techniques';
    const quick=state.items.filter(item=>state.favorites.has(item.key)).slice(0,6);
    if(!state.discoveryKey)drawDiscovery();
    const filters=INTENTS.map(intent=>{
      const n=intent==='すべて'?state.items.length:state.items.filter(item=>item.intent===intent).length;
      return '<button type="button" data-ps-intent="'+html(intent)+'" aria-pressed="'+(intent===state.intent)+'" class="'+(intent===state.intent?'is-active':'')+'">'+html(intent)+'<span>'+n+'</span></button>';
    }).join('');
    const roles=ROLES.map(role=>'<option value="'+html(role)+'"'+(role===state.role?' selected':'')+'>'+html(role)+'</option>').join('');
    const sorts=SORT_OPTIONS.map(option=>'<option value="'+option.value+'"'+(option.value===state.sort?' selected':'')+'>'+html(option.label)+'</option>').join('');
    $('#app').innerHTML=
      '<section class="pt-page ps-v2" aria-labelledby="psPageTitle">'+
      '<div class="pt-topline"><a class="pt-back" href="#/prompt-transforms">← 変換パターン</a><button type="button" id="psFindShortcut">合言葉を探す ↓</button></div>'+
      '<header class="pq-heading"><h1 id="psPageTitle">プロンプトクイズ</h1><span>プロンプト '+eligibleDiscoveryItems().length+'件</span></header>'+
      '<section id="psDiscovery" aria-label="プロンプトクイズ">'+
      '<div id="psDiscoverContent"></div><p id="psQuizNote" role="status"></p></section>'+
      '<section class="ps-v2-finder" aria-label="合言葉を探す">'+
      '<label for="psSearch">何をしたい？ 合言葉でも検索できる</label>'+
      '<div class="ps-v2-search"><span aria-hidden="true">⌕</span><input id="psSearch" type="search" placeholder="例：市場調査 / UI / りさりさ" autocomplete="off" value="'+html(state.search)+'" aria-controls="psResults"><kbd>/</kbd></div>'+
      '<div id="psAliasSuggest" class="ps-alias-suggest" hidden></div>'+
      '<div class="ps-v2-intents" role="group" aria-label="やりたいことから探す">'+filters+'</div>'+
      '<div class="ps-v2-advanced"><details id="psAdvanced"'+(state.moreFilters?' open':'')+'><summary>さらに絞る <small>指示の役割</small></summary>'+
      '<div class="ps-v2-advanced-body"><label for="psRole">指示の役割</label><select id="psRole">'+roles+'</select><button id="psResetAdvanced" type="button">条件をリセット</button></div></details>'+
      '<button id="psOnlyFavorites" type="button" aria-pressed="'+state.favoritesOnly+'">★ お気に入り '+state.favorites.size+'</button></div>'+
      (quick.length?'<div class="ps-v2-pins"><strong>よく使う</strong>'+quick.map(item=>'<button type="button" data-ps-quick="'+html(item.key)+'">'+html(item.key)+' <span>↗</span></button>').join('')+'</div>':'')+
      '</section>'+
      '<section class="ps-v2-list" aria-labelledby="psListTitle"><div class="ps-v2-listhead"><h2 id="psListTitle">合言葉一覧</h2><div class="ps-v2-listtools"><span id="psCount" aria-live="polite"></span><label class="ps-v2-sortlabel" for="psSort">並び順 <select id="psSort" aria-controls="psResults">'+sorts+'</select></label></div></div>'+
      '<div id="psResults" class="ps-v2-results"></div><button type="button" id="psMore" class="ps-v2-more" hidden>さらに表示</button>'+
      '<details class="ps-recipe-disclosure"><summary>おすすめの組み合わせから始める <span>↗</span></summary>'+
      '<div class="ps-recipes">'+RECIPES.map((recipe,index)=>'<button type="button" data-ps-recipe="'+index+'"><strong>'+html(recipe.label)+'</strong><small>'+html(recipe.description)+'</small><span>'+recipe.keys.map(html).join(' ＋ ')+'</span></button>').join('')+'</div></details>'+
      '</section>'+
      '<section id="psStack" class="ps-stack" aria-labelledby="psStackHeading" hidden>'+
      '<div class="ps-stack-top"><div><p class="pt-eyebrow">PROMPT STACK / 指示を組み立てる</p><h2 id="psStackHeading" tabindex="-1">選んだ順番に、つなげる。</h2></div><span id="psTotalCount"></span></div>'+
      '<div id="psStackList"></div>'+
      '<div id="psWarnings" class="ps-v2-warnings" role="status" hidden></div>'+
      '<details id="psPreviewDisclosure"><summary>連結した原文を確認 <span>↗</span></summary><pre id="psPreview" tabindex="0"></pre></details>'+
      '<div class="ps-stack-footer"><button id="psStackCopy" class="pt-primary" type="button">まとめてコピー ↗</button><button id="psStackClear" class="pt-secondary" type="button">すべて外す</button></div>'+
      '</section>'+
      '<p class="ps-v2-footnote">追加No.は登録順の連番で、追加日時ではない。登録された指示の原文は変更しない。文章の自動生成・AIへの送信は行わない。お気に入り・並び順・クイズの復習記録をこの端末に保存する。</p>'+
      '</section>'+
      '<div id="psBottomBar" class="ps-bottom-bar" hidden><span id="psBottomCount"></span><button id="psBottomReview" type="button">内容を見る</button><button id="psBottomCopy" type="button">まとめてコピー ↗</button></div>';

    const root=$('#app');
    root.addEventListener('click',event=>{
      if(event.target.closest('#psFindShortcut')){
        $('#psSearch').focus({preventScroll:true});
        $('.ps-v2-finder').scrollIntoView({block:'start'});
        return;
      }
      const mode=event.target.closest('[data-pq-mode]')?.dataset.pqMode;
      if(mode){
        if(quiz.mode!==mode){quiz.mode=mode;resetQuiz(quiz.scope);}
        return;
      }
      if(event.target.closest('[data-pq-all]')){resetQuiz('all');return;}
      if(event.target.closest('[data-pq-flip]')){flipDiscovery();return;}
      const listen=event.target.closest('#psQuizListen');
      if(listen){readQuestion(byKey(state.discoveryKey),listen);return;}
      const grade=event.target.closest('[data-pq-rate]')?.dataset.pqRate;
      if(grade){
        const saved=rate(byKey(state.discoveryKey),grade);
        drawDiscovery();
        updateDiscovery(!saved?'この端末には保存できません。今回の練習中のみ記録します。':
          grade==='again'?'「まだ」に追加しました。次の周回で優先します。':
          '「覚えた」に記録しました。7日後に「今日の分」に戻ります。');
        return;
      }
      if(event.target.closest('#psDiscoverNext')){drawDiscovery();updateDiscovery();return;}
      if(event.target.closest('#psDiscoverCopy')){
        const item=byKey(state.discoveryKey);
        if(item)copy(item.content,event.target.closest('#psDiscoverCopy'),item.key);
        return;
      }
      if(event.target.closest('#psDiscoverFavorite')){if(state.discoveryKey)setFavorite(state.discoveryKey,false);return;}
      if(event.target.closest('#psDiscoverAdd')){if(state.discoveryKey)addKey(state.discoveryKey,false);return;}
      const originalToggle=event.target.closest('[data-ps-original-toggle]');
      if(originalToggle){
        const key=originalToggle.dataset.psOriginalToggle;
        if(originalToggle.parentElement.open)state.collapsedOriginals.add(key);
        else state.collapsedOriginals.delete(key);
        return;
      }
      const favorite=event.target.closest('[data-ps-favorite]');
      if(favorite){setFavorite(favorite.dataset.psFavorite);return;}
      const shortBtn=event.target.closest('[data-ps-copy-short]');
      if(shortBtn){const item=byKey(shortBtn.dataset.psCopyShort);if(item?.shortContent)copy(item.shortContent,shortBtn,item.key+'の短縮版');return;}
      const copyBtn=event.target.closest('[data-ps-copy]');
      if(copyBtn){const item=byKey(copyBtn.dataset.psCopy);if(item)copy(item.content,copyBtn,item.key);return;}
      const add=event.target.closest('[data-ps-add]');
      if(add){addKey(add.dataset.psAdd);return;}
      const quickBtn=event.target.closest('[data-ps-quick]');
      if(quickBtn){const row=byKey(quickBtn.dataset.psQuick);if(row?.kind==='prompt')copy(row.content,quickBtn,row.key);else if(row?.url)window.open(row.url,'_blank','noopener');return;}
      const recipe=event.target.closest('[data-ps-recipe]');
      if(recipe){const selected=RECIPES[Number(recipe.dataset.psRecipe)];state.selected=[...selected.keys];refreshComposer();updateResults();showStack();return;}
      const groupBtn=event.target.closest('[data-ps-intent]');
      if(groupBtn){state.intent=groupBtn.dataset.psIntent;state.listLimit=14;updateResults();return;}
      if(event.target.closest('#psOnlyFavorites')){state.favoritesOnly=!state.favoritesOnly;state.listLimit=14;updateResults();return;}
      if(event.target.closest('#psResetAdvanced')){state.intent='すべて';state.role='すべて';state.favoritesOnly=false;state.search='';$('#psSearch').value='';state.listLimit=14;updateResults();return;}
      if(event.target.closest('#psResetFilters')){state.intent='すべて';state.role='すべて';state.favoritesOnly=false;state.search='';$('#psSearch').value='';state.listLimit=14;updateResults();return;}
      if(event.target.closest('#psMore')){state.listLimit+=14;updateResults();return;}
      if(event.target.closest('#psAddAliases')){state.selected=aliases(state.search).filter(key=>byKey(key)?.kind==='prompt');refreshComposer();updateResults();showStack();return;}
      const move=event.target.closest('[data-ps-move]');
      if(move){reorder(move.dataset.psKey,Number(move.dataset.psMove));return;}
      const remove=event.target.closest('[data-ps-remove]');
      if(remove){addKey(remove.dataset.psRemove);return;}
      if(event.target.closest('#psStackClear')){state.selected=[];refreshComposer();updateResults();return;}
      const copyStack=event.target.closest('#psStackCopy');
      if(copyStack){copy(combined(),copyStack,'連結したプロンプト');return;}
      const detail=event.target.closest('[href^="#/prompt-transforms/shortcuts/"]');
      if(detail)state.listScroll=window.scrollY;
    },{signal:listClickController.signal});
    $('#psDiscoverContent').addEventListener('change',event=>{
      if(event.target.id==='psQuizScope')resetQuiz(event.target.value);
    });
    $('#psSearch').addEventListener('input',event=>{state.search=event.target.value;state.listLimit=14;updateResults();});
    $('#psRole').addEventListener('change',event=>{state.role=event.target.value;state.listLimit=14;updateResults();});
    $('#psSort').addEventListener('change',event=>{
      state.sort=event.target.value;
      state.listLimit=14;
      try{localStorage.setItem(SORT_KEY,state.sort);}catch{}
      updateResults();
      announce('並び順を'+SORT_OPTIONS.find(option=>option.value===state.sort).label+'に変更しました。');
    });
    $('#psAdvanced').addEventListener('toggle',event=>{state.moreFilters=event.target.open;});
    $('#psPreviewDisclosure').addEventListener('toggle',event=>{state.showFull=event.target.open;});
    $('#psBottomBar').addEventListener('click',event=>{
      if(event.target.closest('#psBottomReview'))showStack();
      const copyBtn=event.target.closest('#psBottomCopy');
      if(copyBtn)copy(combined(),copyBtn,'連結したプロンプト');
    });
    updateResults();refreshComposer();updateDiscovery('',false);
    requestAnimationFrame(()=>{
      window.scrollTo({top:state.listScroll,behavior:'instant'});
      if(state.returnFocus){
        const key=state.returnFocus;
        state.returnFocus=null;
        $('#psResults [data-ps-row="'+CSS.escape(key)+'"] a')?.focus({preventScroll:true});
      }
    });
  }

  function renderDetail(item) {
    const isLink=item.kind==='link';
    document.title=item.key+' — 合言葉辞書';
    $('#app').innerHTML=
      '<article class="pt-page ps-v2 ps-v2-detail" aria-labelledby="psDetailTitle">'+
      '<div class="pt-topline"><a class="pt-back" href="'+ROOT+'">← 合言葉一覧へ</a><span>追加 No.'+String(item.order).padStart(3,'0')+' / '+html(item.intent)+' / '+html(item.role)+'</span></div>'+
      '<header class="ps-v2-hero"><p class="pt-eyebrow">SHORTCUT / '+html(item.key)+'</p><h1 id="psDetailTitle" tabindex="-1">'+html(item.title)+'</h1><p>'+html(item.summary)+'</p></header>'+
      '<section class="ps-v2-full"><div class="ps-v2-listhead"><h2>登録内容（原文）</h2><span>'+html(item.key)+'</span></div>'+
      '<pre id="psFullText" tabindex="0">'+html(isLink?item.url:item.content)+'</pre>'+
      shortVersion(item)+'<div class="ps-detail-actions">'+
      (item.key==='せんえち'?'<a href="sen.html" target="_blank" rel="noopener">サンプルを試す ↗</a><a href="sen.html" download="sen.html">共通HTMLを保存</a>':'')+(isLink?'<a class="pt-primary ps-v2-link-button" href="'+html(item.url)+'" target="_blank" rel="noopener noreferrer">サイトを開く ↗</a>':
      '<button type="button" class="pt-primary" id="psCopyOriginal">原文をコピー ↗</button>')+
      '<button type="button" class="pt-secondary" id="psCopyUrl">この項目のURLをコピー</button></div></section></article>';
    $('#psCopyOriginal')?.addEventListener('click',event=>copy(item.content,event.currentTarget,'原文'));
    $('#app').querySelector('[data-ps-copy-short]')?.addEventListener('click',event=>copy(item.shortContent,event.currentTarget,'60文字以内版'));
    $('#psCopyUrl')?.addEventListener('click',event=>copy(location.href,event.currentTarget,'項目のURL'));
    requestAnimationFrame(()=>window.scrollTo({top:0,behavior:'instant'}));
  }
  async function render(id='') {
    stopReading();
    listClickController?.abort();
    listClickController=new AbortController();
    const root=$('#app');
    root.innerHTML='<div class="pt-loading" role="status">合言葉を読み込み中…</div>';
    try{
      await load();
      if(!isActive()||currentPath()!==id)return;
      if(id){
        const entry=byKey(id);
        if(entry){state.returnFocus=id;renderDetail(entry);}
        else root.innerHTML='<div class="pt-page pt-empty"><a href="'+ROOT+'">← 一覧へ</a><p>その合言葉は登録されていない。</p></div>';
      }else renderList();
    }catch(error){
      console.error(error);
      if(isActive())root.innerHTML='<div class="pt-page pt-empty"><p>合言葉を読み込めませんでした。</p><button type="button" id="psRetry">再試行</button></div>';
      $('#psRetry')?.addEventListener('click',()=>render(id));
    }
  }
  function onSlash(event) {
    event.preventDefault();
    if(location.hash!==ROOT)location.hash=ROOT;
    else $('#psSearch')?.focus();
    return true;
  }
  function onEscape(event) {
    event.preventDefault();
    location.hash=location.hash===ROOT?'#/prompt-transforms':ROOT;
    return true;
  }
  // A route can leave this module entirely while the browser is speaking.
  if(window.addEventListener){
    window.addEventListener('pagehide',stopReading);
    window.addEventListener('hashchange',stopReading);
    document.addEventListener('click',event=>{
      if(reading&&event.target.closest('a[href^="#/"]'))stopReading();
    });
  }
  window.PromptShortcuts={render,onSlash,onEscape};
})();
