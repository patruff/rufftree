// Run with node --test test_voice.js. No credentials, microphone, or external calls.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const vm = require('node:vm');
const {webcrypto} = require('node:crypto');

function setup() {
  const sent = [], requests = [], nodes = {};
  function element() {
    return {hidden:true,textContent:'',children:[],classList:{toggle(){}},setAttribute(){},
      querySelector:element,replaceChildren(){this.children=[];},
      append(...items){this.children.push(...items);},pause(){}};
  }
  const ctx = vm.createContext({window:{addEventListener(){}},document:{
    getElementById:id=>nodes[id] ||= element(),createElement:element,
    querySelector:element,querySelectorAll:()=>[]},
    crypto:webcrypto,TextEncoder,clearTimeout,setTimeout,
    send:m=>sent.push(JSON.parse(m)),
    fetch:async (path,opts)=>{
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
    }});
  vm.runInContext(readFileSync('voice.js','utf8'),ctx);
  const s=vm.runInContext(`active = {turn:1,rpcId:0,abort:{},channel:{readyState:'open',send}};`,ctx);
  s.discovery=ctx.discover(s);
  return {ctx,s,requests,sent,nodes};
}
const call={type:'function_call',name:'query_ruff_documents',call_id:'one',arguments:'{"query":"picnic"}'};

test('MCP discovery, lookup, safe rendering and one spoken continuation',async()=>{
  const {ctx,s,requests,sent,nodes}=setup();
  await ctx.retrieve(s,[call]);
  assert.deepEqual(requests,['initialize','notifications/initialized','tools/list','tools/call']);
  assert.equal(sent[0].item.type,'function_call_output');
  assert.equal(sent[0].item.call_id,'one');
  assert.match(sent[0].item.output,/sandwich/);
  assert.deepEqual(sent[1],{type:'response.create',response:{tool_choice:'none'}});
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
  assert.ok(JSON.parse(sent[0].item.output).error);
  assert.match(nodes.message.textContent,/unavailable/);
  assert.equal(nodes.sources.hidden,true);
});
