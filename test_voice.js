// Run with node --test test_voice.js. No credentials, microphone, or external calls.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const vm = require('node:vm');
const {webcrypto,createHash} = require('node:crypto');

function setup(contributionFetch) {
  const sent = [], requests = [], nodes = {};
  function element() {
    return {hidden:true,textContent:'',value:'',children:[],classList:{toggle(){}},setAttribute(){},
      scrollIntoView(){},focus(){},reportValidity(){},
      querySelector:element,replaceChildren(){this.children=[];},
      append(...items){this.children.push(...items);},pause(){}};
  }
  const ctx = vm.createContext({window:{addEventListener(){}},document:{
    getElementById:id=>nodes[id] ||= element(),createElement:element,
    querySelector:element,querySelectorAll:()=>[]},
    crypto:webcrypto,TextEncoder,clearTimeout,setTimeout,AbortController,
    send:m=>sent.push(JSON.parse(m)),
    fetch:contributionFetch || (async (path,opts)=>{
      assert.equal(path,'/api/mcp');
      const data=JSON.parse(opts.body);
      requests.push(data.method);
      assert.equal(opts.headers['x-amz-content-sha256'].length,64);
      const result={
        initialize:{protocolVersion:'2025-11-25',capabilities:{tools:{}}},
        'tools/list':{tools:[{name:'query_ruff_documents',annotations:{readOnlyHint:true}}]},
        'tools/call':{structuredContent:{retrieval:'google+archive',matches:[
          {title:'Family picnic',text:'A sandwich for everyone',source:'Test journal',lines:[2,3]}]}}
      }[data.method];
      return {ok:true,json:async()=>({id:data.id,result})};
    })});
  vm.runInContext(readFileSync('voice.js','utf8'),ctx);
  const s=vm.runInContext(`active = {turn:1,rpcId:0,abort:new AbortController(),pc:{close(){}},
    channel:{readyState:'open',send}};`,ctx);
  if (!contributionFetch) s.discovery=ctx.discover(s);
  return {ctx,s,requests,sent,nodes};
}
const call={type:'function_call',name:'query_ruff_documents',call_id:'one',arguments:'{"query":"picnic"}'};

test('MCP discovery, lookup, safe rendering and one spoken continuation',async()=>{
  const {ctx,s,requests,sent,nodes}=setup();
  await ctx.retrieve(s,[call]);
  clearTimeout(s.replyTimer);
  assert.deepEqual(requests,['initialize','notifications/initialized','tools/list','tools/call']);
  assert.equal(sent[0].item.type,'function_call_output');
  assert.equal(sent[0].item.call_id,'one');
  assert.match(sent[0].item.output,/sandwich/);
  assert.deepEqual(sent[1],{type:'response.create',response:{tool_choice:'none',output_modalities:['audio']}});
  assert.equal(sent.length,2);
  assert.equal(nodes.sources.hidden,false);
  assert.match(nodes.sources.children[0].textContent,/picnic/);
});
test('a voice interruption discards the earlier search',async()=>{
  const {ctx,s,sent,nodes}=setup();
  const pending=ctx.retrieve(s,[call]);
  s.turn++;
  await pending;
  assert.deepEqual(sent,[]);
  assert.equal(nodes.sources.hidden,true);
});
test('failed discovery is not an empty search',async()=>{
  const {ctx,s,sent,nodes}=setup();
  s.discovery=Promise.resolve(false);
  await ctx.retrieve(s,[call]);
  clearTimeout(s.replyTimer);
  assert.ok(JSON.parse(sent[0].item.output).error);
  assert.match(nodes.message.textContent,/unavailable/);
  assert.equal(nodes.sources.hidden,true);
});

const story={kind:'story',speaker:'Ann Example',relationship:'Cousin',title:'A picnic',
  when:'Summer 1956',original:'',text:'A sandwich for everyone.'};

function contributionUI(t,...replies) {
  const posts=[];
  const {ctx,s,sent}=setup(async (path,opts)=>{
    const data=JSON.parse(opts.body);
    posts.push({path,data});
    assert.equal(opts.method,'POST');
    assert.equal(opts.headers['x-amz-content-sha256'],createHash('sha256').update(opts.body).digest('hex'));
    const state=replies.shift();
    if (state==='offline') throw Error('Lost receipt');
    if (typeof state==='number') return {ok:false,status:state};
    const published=state==='published';
    return {ok:true,status:published?200:202,json:async()=>({
      id:data.id,savedAt:'2026-12-18T10:00:00Z',state,github:published,drive:published,search:published
    })};
  });
  const el=ctx.document.getElementById;
  const inputs=['speaker','relationship','title','when','original','text'];
  for (const key of inputs) el('draft-'+key).required=['speaker','title','text'].includes(key);
  el('editor').reset=()=>inputs.forEach(key=>{el('draft-'+key).value='';});
  t.after(()=>ctx.resetDraft(false)); // stop pending reply and status timers, even on failure
  function voice(draft) {
    const output=[{type:'function_call',name:'draft_contribution',call_id:'draft-1',arguments:JSON.stringify(draft)}];
    ctx.incoming(s,{data:JSON.stringify({type:'response.created'})});
    ctx.incoming(s,{data:JSON.stringify({type:'response.done',response:{status:'completed',output}})});
  }
  return {ctx,el,voice,sent,posts,click:id=>el(id).onclick(),
    review:()=>el('editor').onsubmit({preventDefault(){}})};
}

test('voice proposes a draft, protects manual edits and waits for explicit confirmation',async t=>{
  const {ctx,el,voice,sent,posts,click,review}=contributionUI(t,'published');
  // Detect attempts before the async checksum could delay the fetch.
  const post=ctx.post;
  let attempts=0;
  ctx.post=(...args)=>{ attempts++; return post(...args); };
  voice({...story,confirmed:true});
  assert.equal(el('editor').hidden,false);
  assert.equal(el('draft-speaker').value,story.speaker);
  assert.equal(sent[0].item.call_id,'draft-1');
  assert.equal(JSON.parse(sent[0].item.output).saved,false);
  assert.deepEqual(sent[1],{type:'response.create',response:{tool_choice:'none',output_modalities:['audio']}});
  el('draft-text').value='My own wording.';
  voice({...story,text:'A different version.'});
  assert.equal(el('draft-text').value,'My own wording.');
  assert.equal(el('suggestion').hidden,false);
  review();
  assert.equal(el('review-pane').hidden,true);
  click('keep-draft');
  await click('save-draft');
  assert.equal(attempts,0);
  review();
  assert.equal(el('review-pane').hidden,false);
  assert.equal(attempts,0);
  await Promise.all([click('save-draft'),click('save-draft')]);
  assert.equal(attempts,1);
  assert.equal(posts.length,1);
  assert.match(posts[0].data.id,/^[0-9a-f]{32}$/);
  assert.deepEqual(posts[0],{path:'/api/contributions',data:{
    ...story,id:posts[0].data.id,text:'My own wording.',confirmed:true}});
  assert.equal(el('receipt-pane').hidden,false);
});

test('a validation error allows edits, a lost receipt retries the identical reviewed story',async t=>{
  const {el,voice,posts,click,review}=contributionUI(t,400,'offline','queued','published');
  voice(story);
  review();
  await click('save-draft');
  assert.equal(el('save-draft').disabled,true);
  assert.equal(el('edit-draft').disabled,false);
  click('edit-draft');
  el('draft-title').value='Our beach picnic';
  review();
  await click('save-draft');
  assert.equal(el('save-draft').textContent,'Retry save');
  assert.equal(el('edit-draft').disabled,true);
  assert.equal(posts[1].data.title,'Our beach picnic');
  assert.notEqual(posts[0].data.id,posts[1].data.id);
  await click('save-draft');
  assert.deepEqual(posts[2],posts[1]);
  assert.equal(el('check-save').hidden,false);
  assert.match(el('save-info').textContent,/queue/);
  await click('check-save');
  assert.deepEqual(posts[3],{path:'/api/contributions/status',data:{id:posts[1].data.id}});
  assert.equal(el('check-save').hidden,true);
  assert.match(el('save-info').textContent,/published/);
});

test('handoff clears the previous speaker and a typed correction requires both accounts',async t=>{
  const {el,voice,posts,click,review}=contributionUI(t,'queued','published');
  voice(story);
  review();
  await click('save-draft');
  click('next-storyteller');
  assert.equal(el('editor').hidden,false);
  assert.equal(el('draft-preview').children.length,0);
  for (const key of ['speaker','relationship','title','when','original','text']) {
    assert.equal(el('draft-'+key).value,'');
  }
  click('correct-detail');
  el('draft-title').value='Picnic location';
  el('draft-text').value='It was at the beach.';
  el('draft-original').value='We went to a park.';
  review();
  assert.equal(el('editor').hidden,false);
  el('draft-speaker').value='Peter Example';
  el('draft-original').value='';
  review();
  assert.equal(el('editor').hidden,false);
  el('draft-original').value='We went to a park.';
  review();
  assert.equal(el('correction-note').hidden,false);
  assert.equal(posts.length,1);
  await click('save-draft');
  assert.deepEqual(posts[1].data,{id:posts[1].data.id,confirmed:true,kind:'correction',
    speaker:'Peter Example',relationship:'',title:'Picnic location',when:'',
    original:'We went to a park.',text:'It was at the beach.'});
  click('finish-draft');
  assert.equal(el('contribution').hidden,true);
});

test('stop looping introductions once, then request the appropriate tool',t=>{
  for (const contributing of [true,false]) {
    const {ctx,s,sent}=setup();
    t.after(()=>clearTimeout(s.replyTimer));
    s.contributing=contributing;
    const event=data=>ctx.incoming(s,{data:JSON.stringify(data)});
    const intro=()=>event({type:'response.output_item.added',item:{type:'message'}});
    event({type:'response.created'});
    intro(); intro(); intro(); intro(); intro();
    assert.equal(sent.length,0);
    intro(); intro();
    assert.deepEqual(sent,[{type:'response.cancel'}]);
    event({type:'response.done',response:{status:'cancelled',status_details:{reason:'client_cancelled'}}});
    assert.equal(sent[1].response.tool_choice.name,contributing?'draft_contribution':'query_ruff_documents');
    assert.equal(sent[1].response.max_output_tokens,contributing?undefined:384);
    event({type:'response.created'});
    intro(); intro(); intro();
    assert.equal(sent.length,2);
  }
});

test('let function calls, narration and user interruptions proceed',t=>{
  const {ctx,s,sent}=setup();
  t.after(()=>clearTimeout(s.replyTimer));
  const event=data=>ctx.incoming(s,{data:JSON.stringify(data)});
  const intros=()=>{for(let i=0;i<7;i++) event({type:'response.output_item.added',item:{type:'message'}});};
  event({type:'response.created'});
  event({type:'response.output_item.added',item:{type:'function_call'}});
  intros();
  s.answering=true;
  event({type:'response.created'});
  intros();
  assert.equal(sent.length,0);
  ctx.newTurn(s);
  event({type:'response.created'});
  intros();
  event({type:'input_audio_buffer.speech_started'});
  event({type:'response.done',response:{status:'cancelled',status_details:{reason:'turn_detected'}}});
  assert.deepEqual(sent,[{type:'response.cancel'}]);
});

test('silent lookup preambles and one retry for an incomplete archive turn',async()=>{
  const {ctx,s,sent,nodes}=setup();
  const event = data => ctx.incoming(s,{data:JSON.stringify(data)});
  ctx.newTurn(s);
  event({type:'response.created'});
  event({type:'response.output_text.delta',delta:'Checking the family archive'});
  assert.equal(nodes.answer.textContent,'');
  event({type:'response.done',response:{status:'incomplete',output:[]}});
  assert.deepEqual(sent[0].response.tool_choice,{type:'function',name:'query_ruff_documents'});
  assert.deepEqual(sent[0].response.output_modalities,['text']);
  assert.match(sent[0].response.instructions,/Resolve pronouns/);
  event({type:'response.created'});
  event({type:'response.done',response:{status:'completed',output:[call]}});
  for(let i=0; !s.answering && i<50; i++) await new Promise(r=>setTimeout(r,5));
  event({type:'response.created'});
  event({type:'response.output_audio_transcript.delta',delta:'A family picnic'});
  assert.equal(nodes.answer.textContent,'A family picnic');
  assert.deepEqual(sent[2].response.output_modalities,['audio']);
});
