'use strict';
const byId = id => document.getElementById(id);
const talk = byId('talk'), mute = byId('mute'), speaker = byId('speaker');
const statusLine = byId('status'), last = byId('last'), answer = byId('answer');
const panel = byId('conversation'), greeting = 'Hello, Ruff family member. This is our family.';
const controls = [...document.querySelectorAll('.prompt'), document.querySelector('.ask button')];
const localStories = [
  'Scott Cathell’s family remembered him as a talented bass player with a second, rather unexpected talent. He could fall asleep almost anywhere, even in the middle of a conversation. The family still laughed about those famous naps in his funeral notice.',
  'Marie Becker’s cemetery entry takes this branch back to 1898. Her 1984 notice names two sons, Eugene F. Ruff of Wilmington and Frederick Ruff of Florida. Eugene was born in Germany in 1915. The 1950 census places him and Nora in Wilmington.',
  'There aren’t enough documented causes of death to identify a most common one. Obituaries often say when a person died without giving a medical cause. The available information cannot establish an inherited pattern or predict anyone’s health.'
];
let active = null, utterance, sequence = 0;
function message(text = '') {
  byId('message').textContent = text;
  byId('message').hidden = !text;
}
function busy(flag) {
  controls.forEach(el => { el.disabled = flag; });
  talk.disabled = flag;
}
function silence() {
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  byId('greet').querySelector('span').textContent = 'Play greeting';
  byId('read').textContent = 'Read aloud';
  utterance = null;
}
function read(text, button) {
  if (!('speechSynthesis' in window)) return message('This browser does not support spoken playback.');
  const playing = utterance?.text === text;
  silence();
  if (playing) return;
  const speech = new SpeechSynthesisUtterance(text);
  utterance = speech;
  speech.lang = 'en-US';
  speech.rate = 0.94;
  speech.onend = speech.onerror = () => { if (utterance === speech) silence(); };
  button.textContent = 'Stop audio';
  speechSynthesis.speak(speech);
}
byId('greet').onclick = () => read(greeting, byId('greet').querySelector('span'));
byId('read').onclick = () => read(answer.textContent, byId('read'));
function setMic(track) {
  talk.classList.toggle('on', !!track);
  talk.setAttribute('aria-pressed', String(!!track));
  talk.querySelector('span').textContent = track ? 'End conversation' : 'Start talking';
  mute.hidden = !track;
  mute.textContent = track?.enabled ? 'Mute mic' : 'Unmute mic';
}
function idle(session) {
  statusLine.textContent = !session.track ? 'Mic off · Ask another question' :
    (session.track.enabled ? 'Listening…' : 'Mic muted');
}
function end(note = '', keep = false) {
  ++sequence;
  clearSources();
  const old = active;
  active = null;
  if (old) {
    clearTimeout(old.timer);
    clearTimeout(old.replyTimer);
    old.abort.abort();
    old.track?.stop();
    old.pc.close();
  }
  silence();
  speaker.pause();
  speaker.controls = false;
  speaker.srcObject = null;
  setMic(null);
  busy(false);
  byId('greet').hidden = false;
  byId('stop').textContent = 'Close';
  panel.hidden = !keep;
  if (!keep) last.textContent = answer.textContent = '';
  message(note);
}
byId('stop').onclick = () => end('Session ended. Microphone off.');
window.addEventListener('pagehide', () => end());
mute.onclick = () => {
  const track = active?.track;
  if (!track) return;
  track.enabled = !track.enabled;
  setMic(track);
  idle(active);
};
function fallback(question, index, note) {
  const story = localStories[index];
  end(note, !!story);
  if (story) {
    statusLine.textContent = 'From the archive · Mic off';
    last.textContent = question;
    answer.textContent = story;
    byId('read').hidden = false;
    panel.scrollIntoView({block:'nearest'});
  }
}
// The browser bridges Realtime function calls to the same-origin MCP service.
// Keeping this here lets the browser use its existing login without sharing it.
const sources = byId('sources');
const toolName = 'query_ruff_documents';
const protocol = '2025-11-25';
async function post(s, path, type, body, headers = {}) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body));
  const checksum = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,'0')).join('');
  return fetch(path, {method:'POST', body, signal:s.abort.signal,
    headers:{'Content-Type':type,'x-amz-content-sha256':checksum,...headers}});
}
async function rpc(s, method, params = {}) {
  const notification = method.startsWith('notifications/');
  const id = notification ? undefined : ++s.rpcId;
  const request = JSON.stringify({jsonrpc:'2.0',id,method,params});
  const response = await post(s, '/api/mcp', 'application/json', request,
    {Accept:'application/json, text/event-stream', 'MCP-Protocol-Version':protocol});
  if (!response.ok) throw Error('Search unavailable');
  if (notification) return;
  const data = await response.json();
  if (data.id !== id || data.error || data.result?.isError || !data.result) throw Error('Search failed');
  return data.result;
}
async function discover(s) {
  const init = await rpc(s,'initialize',{protocolVersion:protocol,capabilities:{},
    clientInfo:{name:'ruff-family-guide',version:'2.0'}});
  if (init.protocolVersion !== protocol || !init.capabilities.tools) throw Error('Search unavailable');
  await rpc(s,'notifications/initialized');
  const {tools} = await rpc(s,'tools/list');
  return tools.some(t => t.name === toolName && t.annotations?.readOnlyHint === true);
}
function clearSources() {
  sources.hidden = true;
  sources.open = false;
  sources.replaceChildren();
}
function showSources(matches) {
  clearSources();
  if (!matches.length) return;
  const summary = document.createElement('summary');
  summary.textContent = 'Archive matches · ' + matches[0].title +
    (matches.length > 1 ? ' (+' + (matches.length - 1) + ')' : '');
  sources.append(summary);
  for (const match of matches) {
    const section = document.createElement('article');
    const title = document.createElement('strong');
    const body = document.createElement('p');
    const ref = document.createElement('small');
    title.textContent = match.title;
    body.textContent = match.text;
    ref.textContent = match.source + ' · Archive ' + (match.lines[0] === match.lines[1] ?
      'line ' + match.lines[0] : 'lines ' + match.lines.join('–'));
    if (typeof match.url === 'string' && match.url.startsWith('https://')) {
      const link = document.createElement('a');
      link.href = match.url;
      link.rel = 'noopener noreferrer';
      link.target = '_blank';
      link.textContent = 'Open published source ↗';
      ref.append(' · ', link);
    }
    section.append(title, body, ref);
    sources.append(section);
  }
  sources.hidden = false;
}
function newTurn(s) {
  ++s.turn;
  s.searching = false;
  s.searched = false;
  clearSources();
  message();
  clearTimeout(s.replyTimer);
  s.replyTimer = setTimeout(() => {
    if (s === active) fallback(s.prompt,s.index,'The guide took too long to respond.');
  }, 35000);
}
async function retrieve(s, calls) {
  const turn = s.turn;
  const valid = () => active === s && s.turn === turn && s.channel.readyState === 'open';
  if (s.searched) return fallback(s.prompt,s.index,'The guide could not finish this answer. Please try again.');
  s.searched = true;
  s.searching = true;
  statusLine.textContent = 'Searching family stories…';
  let result = {error:'Search unavailable',matches:[]};
  try {
    if (!await s.discovery || !valid()) throw Error('Search unavailable');
    const queries = calls.filter(c => c.name === toolName).map(c => JSON.parse(c.arguments).query)
      .filter(q => typeof q === 'string' && q.trim());
    const query = (queries.join(' ') || s.prompt || '').trim().slice(0,500);
    if (!query) throw Error('Missing search');
    const reply = await rpc(s,'tools/call',{name:toolName,arguments:{query}});
    if (!valid()) return;
    result = reply.structuredContent;
    showSources(result.matches);
    if (result.retrieval === 'archive') message('Google search was unavailable. Searched the GitHub collection.');
    else if (!result.matches.length) message('No matching shared passages. The guide can still use the family tree and notes.');
  } catch {
    if (!valid()) return;
    message('Archive search is unavailable. The guide can still use the family tree and notes.');
  }
  if (!valid()) return;
  s.searching = false;
  for (const call of calls) {
    const output = call.name === toolName ? result : {error:'Unknown tool'};
    s.channel.send(JSON.stringify({type:'conversation.item.create',item:{
      type:'function_call_output',call_id:call.call_id,output:JSON.stringify(output)}}));
  }
  statusLine.textContent = 'Preparing your answer…';
  s.channel.send(JSON.stringify({type:'response.create',response:{tool_choice:'none'}}));
}
function incoming(s, event) {
  const data = JSON.parse(event.data);
  if (data.type === 'session.closed') { s.pc.close(); if (s === active) end('Session ended.'); return; }
  if (s !== active) return;
  switch (data.type) {
    case 'input_audio_buffer.speech_started':
      newTurn(s);
      answer.textContent = '';
      last.textContent = 'Voice question';
      statusLine.textContent = 'Listening…';
      s.prompt = null;
      s.index = -1;
      break;
    case 'input_audio_buffer.speech_stopped':
      statusLine.textContent = 'Thinking…';
      break;
    case 'response.created':
      s.responding = true;
      s.responseTurn = s.turn;
      answer.textContent = '';
      statusLine.textContent = 'Thinking…';
      break;
    case 'response.output_audio_transcript.delta':
    case 'response.output_text.delta':
      if (s.responseTurn !== s.turn) break;
      if (s.searched) clearTimeout(s.replyTimer);
      if (answer.textContent && s.part !== data.item_id && !/^\s/.test(data.delta)) answer.textContent += ' ';
      s.part = data.item_id;
      answer.textContent += data.delta;
      statusLine.textContent = 'Family guide · AI voice';
      break;
    case 'response.done':
      s.responding = false;
      if (s.responseTurn !== s.turn || data.response.status === 'cancelled') break;
      if (data.response.status === 'completed') {
        const calls = (data.response.output || []).filter(item => item.type === 'function_call');
        if (calls.length) {
          retrieve(s,calls).catch(() => {
            if (s === active) fallback(s.prompt,s.index,'The guide lost its connection. Please try again.');
          });
          break;
        }
      }
      clearTimeout(s.replyTimer);
      if (data.response.status === 'failed') return fallback(s.prompt, s.index, 'The guide could not answer just now. Please try again later.');
      if (!answer.textContent && data.response.status === 'completed') {
        answer.textContent = data.response.output?.flatMap(x => x.content || []).map(x => x.transcript || x.text || '').join('') || '';
      }
      if (!s.playing) idle(s);
      break;
    case 'output_audio_buffer.started':
      s.playing = true;
      statusLine.textContent = 'Family guide · AI voice';
      break;
    case 'output_audio_buffer.stopped':
    case 'output_audio_buffer.cleared':
      s.playing = false;
      if (!s.searching && !s.responding) idle(s);
      break;
    case 'error':
      if (['response_cancel_not_active','output_audio_buffer_not_active'].includes(data.error?.code)) break;
      fallback(s.prompt, s.index, 'Voice is unavailable right now. Please try again later.');
  }
}
async function connect(useMic, token) {
  if (!window.RTCPeerConnection || !window.crypto?.subtle) throw Error('Please use a current browser over HTTPS.');
  const pc = new RTCPeerConnection();
  const channel = pc.createDataChannel('oai-events');
  const audio = pc.addTransceiver('audio', {direction:'sendrecv'});
  const s = active = {pc, channel, audio, abort:new AbortController(), ready:false, turn:0, rpcId:0};
  s.discovery = discover(s).catch(() => false);
  channel.onmessage = event => incoming(s, event);
  channel.onclose = () => { if (s === active) end('Session closed. Start again whenever you like.'); };
  pc.onconnectionstatechange = () => {
    if (s === active && pc.connectionState === 'failed') end('Connection lost. Microphone off.');
  };
  pc.ontrack = event => {
    if (s !== active) return;
    speaker.srcObject = event.streams[0] || new MediaStream([event.track]);
    speaker.play().catch(() => {
      if (s === active) { speaker.controls = true; message('Use the audio player below to hear the guide.'); }
    });
  };
  if (useMic) await acquireMic(s, token);
  if (token !== sequence) return;
  statusLine.textContent = 'Connecting to the guide…';
  const timeout = setTimeout(() => s.abort.abort(), 26000);
  try {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    const response = await post(s,'/api/voice','application/sdp',offer.sdp,{'x-ruff-archive':'1'});
    if (response.status === 429) throw Error('The family voice limit has been reached. Please try again later.');
    if (!response.ok) throw Error('Voice is temporarily unavailable. You can still browse the family tree.');
    const opened = new Promise((resolve,reject) => {
      channel.onopen = resolve;
      s.abort.signal.addEventListener('abort', () => reject(Error('Connection timed out.')), {once:true});
    });
    await Promise.all([opened,pc.setRemoteDescription({type:'answer',sdp:await response.text()})]);
    if (s !== active) return;
    s.ready = true;
    s.timer = setTimeout(() => end('The three-minute session ended. Microphone off.'), 180000);
    idle(s);
    return s;
  } finally { clearTimeout(timeout); }
}
async function acquireMic(s, token) {
  if (!navigator.mediaDevices?.getUserMedia) throw Error('Microphone unavailable. Type a question instead.');
  statusLine.textContent = 'Allow microphone access to talk…';
  const stream = await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});
  if (s !== active || token !== sequence) { stream.getTracks().forEach(t=>t.stop()); return; }
  s.track = stream.getAudioTracks()[0];
  s.track.onended = () => { if (active === s) end('Microphone disconnected.'); };
  await s.audio.sender.replaceTrack(s.track);
  if (s !== active) return;
  setMic(s.track);
  idle(s);
}
async function begin(useMic, question = '', index = -1) {
  if (talk.disabled) return;
  if (useMic && active?.track) return end('Session ended. Microphone off.');
  const token = ++sequence;
  silence();
  busy(true);
  message();
  panel.hidden = false;
  byId('read').hidden = true;
  byId('greet').hidden = true;
  byId('stop').textContent = 'End session';
  statusLine.textContent = 'Connecting…';
  last.textContent = question;
  answer.textContent = '';
  panel.scrollIntoView({block:'nearest'});
  try {
    const current = active;
    const s = current || await connect(useMic, token);
    if (!s || token !== sequence) return;
    if (current && useMic) await acquireMic(s, token);
    if (token !== sequence) return;
    if (question) {
      newTurn(s);
      s.prompt = question;
      s.index = index;
      const send = obj => s.channel.send(JSON.stringify(obj));
      if (s.responding) send({type:'response.cancel'});
      if (s.playing) send({type:'output_audio_buffer.clear'});
      send({type:'conversation.item.create',item:{type:'message',role:'user',content:[{type:'input_text',text:question}]}});
      send({type:'response.create'});
      statusLine.textContent = 'Thinking…';
      byId('question').value = '';
    } else idle(s);
  } catch (err) {
    if (token !== sequence) return;
    const note = ['NotAllowedError','NotFoundError','NotReadableError'].includes(err.name) ?
      'No microphone access. Choose a question or type one instead.' :
      (err.name === 'Error' ? err.message : 'The voice connection failed. Please try again.');
    fallback(question,index,note);
  } finally { if (token === sequence) busy(false); }
}
talk.onclick = () => begin(true);
document.querySelectorAll('.prompt').forEach((el,i) => { el.onclick = () => begin(false, el.innerText.trim(), i); });
byId('ask').onsubmit = event => {
  event.preventDefault();
  const question = byId('question').value.trim();
  if (question) begin(false, question);
};
