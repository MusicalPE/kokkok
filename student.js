import * as db from './db.js';
import { $, $$, esc, toast, list, GEMS, QR_PREFIX, QR_CHARGE, STEP_M, VEST_COLORS, normAnswer, fmtTime, defaultSettings } from './common.js';

const MP_VER = '0.10.14';
const MP_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VER}`;
const MP_MODEL = 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite';

let me = null, code = null, room = null, num = null, myTeam = null, player = null;
let offRoom = null, offMe = null;
let stream = null, playing = false;
const S = () => room.settings;

function show(id) { ['sJoin', 'sPick', 'sLobby', 'sPlay', 'sEnd'].forEach(s => $('#' + s).classList.toggle('hidden', s !== id)); }

// ---------- 시작 ----------
async function boot() {
  me = await db.signInStudent();
  const q = new URLSearchParams(location.search);
  const c = q.get('r');
  const saved = JSON.parse(localStorage.getItem('kokkok-me') || 'null');
  if (c) return enterRoom(c, saved && saved.code === c ? saved.num : null);
  show('sJoin');
}
$('#btnJoin').onclick = () => { const c = $('#codeInput').value.trim(); if (!/^\d{4}$/.test(c)) { toast('방 번호 4자리를 적어 주세요.'); return; } enterRoom(c, null); };
$('#codeInput').addEventListener('keydown', e => { if (e.key === 'Enter') $('#btnJoin').click(); });

async function enterRoom(c, savedNum) {
  const r = await db.get('rooms/' + c);
  if (!r || !r.owner) { show('sJoin'); toast('그런 방이 없어요. 번호를 확인해 주세요.'); return; }
  code = c;
  { const q = new URLSearchParams(location.search); q.set('r', c); history.replaceState(null, '', '?' + q.toString()); }
  if (offRoom) offRoom();
  offRoom = db.watch('rooms/' + c, v => { if (!v) { toast('방이 닫혔어요.'); location.href = 'index.html'; return; } room = v; room.settings = Object.assign(defaultSettings(), room.settings || {}); onRoom(); });
  // 저장된 번호가 아직 내 것이면 바로 이어서
  if (savedNum && r.players && r.players[savedNum] && r.players[savedNum].uid === me.uid) { num = savedNum; myTeam = r.players[savedNum].team || null; watchMe(); }
}

function onRoom() {
  if (!num) { renderPick(); return; }
  if (!room.players || !room.players[num] || room.players[num].uid !== me.uid) { // 선생님이 비웠을 때
    stopGame(); num = null; localStorage.removeItem('kokkok-me'); toast('번호가 비워졌어요. 다시 골라 주세요.'); renderPick(); return;
  }
  const st = room.status || 'lobby';
  if (st === 'lobby') { stopGame(); renderLobby(); }
  else if (st === 'play') {
    if (room.endsAt && room.endsAt <= Date.now()) { stopGame(); renderEnd(); } // 시간이 끝났는데 다시 시작하지 않게
    else startGame();
  }
  else if (st === 'pause') { pauseGame(); }
  else if (st === 'end') { stopGame(); renderEnd(); }
}

// ---------- 번호 고르기 ----------
let pickNum = null, pickTeam = null;
function renderPick() {
  show('sPick');
  const s = S();
  $('#pickRoom').textContent = (room.title || '') + ' · ' + code;
  const taken = room.players || {};
  let html = '';
  for (let n = 1; n <= s.seats; n++) {
    const t = taken[n] && taken[n].uid !== me.uid;
    html += `<button class="num ${pickNum === n ? 'on' : ''}" data-n="${n}" ${t ? 'disabled aria-label="' + n + '번, 이미 선택됨"' : ''}>${n}</button>`;
  }
  $('#numGrid').innerHTML = html;
  $$('#numGrid .num').forEach(b => b.onclick = () => { pickNum = Number(b.dataset.n); renderPick(); });
  const needTeam = room.mode === 'tag' && s.tagMode === 'team';
  $('#teamBox').classList.toggle('hidden', !needTeam);
  if (needTeam) {
    $('#teamRow').innerHTML = ['A', 'B'].map(t => { const c = VEST_COLORS[s['team' + t]]; return `<button class="team-btn ${pickTeam === t ? 'on' : ''}" data-t="${t}" style="background:${c.css}">${esc(c.name)} 조끼</button>`; }).join('');
    $$('.team-btn').forEach(b => b.onclick = () => { pickTeam = b.dataset.t; renderPick(); });
  }
  $('#pickLabel').textContent = pickNum ? pickNum + '번' : '번호 선택';
  $('#btnEnter').disabled = !pickNum || (needTeam && !pickTeam);
  $('#btnEnter').textContent = pickNum ? pickNum + '번으로 들어가기' : '들어가기';
}
$('#btnEnter').onclick = async () => {
  const s = S();
  if (room.mode === 'tag') askMotion(); // 아이폰은 단추를 누를 때만 물어볼 수 있어요
  const needTeam = room.mode === 'tag' && s.tagMode === 'team';
  const ok = await db.claim(`rooms/${code}/players/${pickNum}`, { uid: me.uid, joinedAt: Date.now(), team: needTeam ? pickTeam : null }, cur => cur.uid === me.uid);
  if (!ok) { toast('앗, 친구가 먼저 골랐어요. 다른 번호를 골라 주세요.'); pickNum = null; renderPick(); return; }
  num = pickNum; myTeam = needTeam ? pickTeam : null;
  localStorage.setItem('kokkok-me', JSON.stringify({ code, num }));
  watchMe();
  onRoom();
};
function watchMe() {
  if (offMe) offMe();
  offMe = db.watch(`rooms/${code}/players/${num}`, v => { player = v || {}; myTeam = player.team || myTeam; renderHud(); });
}

// ---------- 기다리기 ----------
function renderLobby() {
  show('sLobby');
  const s = S();
  const isT = room.mode === 'treasure';
  $('#lobbyMe').textContent = num + '번' + (myTeam ? ' · ' + VEST_COLORS[s['team' + myTeam]].name + ' 조끼' : '');
  $('#lobbyMode').textContent = isT ? (s.order === 'seq' ? '보물찾기 · 순서대로 찾기' : '보물찾기 · 자유 탐험') : '콕 대결 · ' + ({ team: '팀전', duel: '1대1', solo: '개인전' })[s.tagMode];
  $('#lobbyHelp').innerHTML = isT
    ? (s.order === 'seq' ? '정해진 순서대로 보물 코드를 찾아요.<br>문제를 맞히면 다음 보물이 있는 곳의 힌트가 나와요.' : '교실 곳곳에 숨은 보물 코드를 찾아 카메라로 비춰요.<br>상자가 열리면 문제를 맞혀 보석을 모아요.')
    : `화면 속 ${s.tagMode === 'team' ? '상대 팀 조끼에' : '친구에게'} 동그라미가 뜨면 콕 눌러요.<br>가운데일수록 점수가 높아요. 콕 ${s.kok ? s.kok + '번' : '무제한'}${s.kok && s.recharges ? (s.rechargeBy === 'qr' ? ', 다 쓰면 충전 QR을 찍어 충전' : ', 다 쓰면 선생님께 충전') : ''}.${s.moveEvery ? `<br>걸어서 약 ${s.moveEvery}m 갈 때마다 1점! 뛰지 말고 앞을 보며 걸어요.` : ''}`;
}
$('#btnLeave').onclick = async () => { await db.remove(`rooms/${code}/players/${num}`); num = null; localStorage.removeItem('kokkok-me'); if (offMe) offMe(); renderPick(); };
$('#btnPrep').onclick = async () => {
  const ok = await openCamera();
  await askMotion();
  $('#prepState').textContent = ok ? '카메라 준비 완료!' : '카메라를 켜지 못했어요. 브라우저 주소창 옆에서 카메라를 허용해 주세요.';
};

// ---------- 카메라 ----------
async function openCamera() {
  if (stream) return true;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    const v = $('#video'); v.srcObject = stream; await v.play().catch(() => {});
    return true;
  } catch (e) { console.warn(e); return false; }
}
function closeCamera() { if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; } }

// 화면 좌표 ↔ 영상 좌표 (object-fit: cover)
function coverMap() {
  const v = $('#video'), box = $('#cam').getBoundingClientRect();
  const vw = v.videoWidth || 1280, vh = v.videoHeight || 720;
  const sc = Math.max(box.width / vw, box.height / vh);
  const dw = vw * sc, dh = vh * sc;
  return { sc, ox: (box.width - dw) / 2, oy: (box.height - dh) / 2, box, vw, vh };
}

// ---------- 게임 공통 ----------
let loopId = null, timeId = null;
async function startGame() {
  show('sPlay');
  $('#camMsg').classList.add('hidden');
  if (playing) return;
  playing = true;
  const isT = room.mode === 'treasure';
  $('#bottomT').classList.toggle('hidden', !isT);
  $('#bottomG').classList.toggle('hidden', isT);
  $('#guideRing').classList.toggle('hidden', !isT);
  $('#meTag').textContent = num + '번' + (myTeam ? ' · ' + VEST_COLORS[S()['team' + myTeam]].name : '');
  renderHud();
  clearInterval(timeId); timeId = setInterval(renderTime, 500); renderTime();
  const ok = await openCamera();
  if (!ok) { camMsg('카메라를 켜지 못했어요.<br>주소창 옆 카메라 아이콘에서 허용한 뒤<br><button class="btn yellow" onclick="location.reload()">다시 열기</button>'); }
  if (db.DEMO) demoTools();
  if (isT) startTreasure(); else startTag();
}
function pauseGame() { show('sPlay'); camMsg('선생님이 잠깐 멈췄어요'); }
function stopGame() {
  if (playing) flushSteps(true);
  playing = false; chargeSeen = 0;
  clearInterval(chargeId); clearInterval(stepId); $('#foundChip').classList.add('hidden');
  cancelAnimationFrame(loopId); clearInterval(scanId); clearInterval(timeId);
  closeQuiz(true);
}
function camMsg(html) { const m = $('#camMsg'); m.innerHTML = html; m.classList.remove('hidden'); }
function renderTime() {
  if (!room) return;
  const el = $('#timeTxt');
  if (room.status === 'pause') { el.textContent = '멈춤'; return; }
  if (room.endsAt) { const left = room.endsAt - Date.now(); el.textContent = fmtTime(left); if (left <= 0 && room.status === 'play') { stopGame(); renderEnd(); } }
  else el.textContent = '시간 제한 없음';
}
function renderHud() {
  if (!player || !room) return;
  const sc = player.score || 0;
  if (showScore()) {
    $('#scoreBadge').innerHTML = `<span class="coin"></span><span id="scoreTxt">${sc}</span>점`;
    $('#qScoreBadge').innerHTML = `<span class="coin"></span><span id="qScore">${sc}</span>점`;
  } else {
    const f = Object.keys(player.found || {}).length, t = S().treasureCount;
    const gem = '<img src="assets/gem-diamond.png" alt="찾은 보물" style="width:22px;height:22px">';
    $('#scoreBadge').innerHTML = `${gem}<span id="scoreTxt">${f} / ${t}</span>`;
    $('#qScoreBadge').innerHTML = `${gem}<span id="qScore">${f} / ${t}</span>`;
  }
  if (room.mode === 'treasure') renderGems(); else renderKok();
}

// 순서대로 찾기는 기본으로 점수 대신 '배움'을 보여 줘요 (선생님이 켜면 점수도)
function showScore() { const s = S(); return !(room.mode === 'treasure' && s.order === 'seq' && !s.seqScore); }
function pointOf(n) { return (room.treasures && room.treasures[n] && room.treasures[n].point) || ''; }
function showDone() {
  const s = S();
  const found = Object.keys(player.found || {}).map(Number);
  const order = s.order === 'seq'
    ? found.slice().sort((a, b) => (player.found[a] || 0) - (player.found[b] || 0))
    : found.slice().sort((a, b) => a - b);
  const unit = (s.unitName || '').trim();
  $('#doneTitle').textContent = unit ? `${unit}\n탐험 완료!` : '보물 탐험 완료!';
  $('#doneTitle').style.whiteSpace = 'pre-line';
  $('#donePraise').textContent = (s.praise || '').trim() || '보물을 하나도 빠짐없이 찾아냈어요. 이 단원에서 꼭 알아야 할 내용을 모두 익혔어요. 정말 잘했어요!';
  const items = order.map((n, i) => ({ n, p: pointOf(n), g: GEMS[i % GEMS.length] })).filter(x => x.p);
  $('#donePoints').innerHTML = items.length
    ? items.map(x => `<li><img src="assets/gem-${x.g}.png" alt=""><span>${esc(x.p)}<small>보물 ${x.n}번</small></span></li>`).join('')
    : `<li>보물 ${found.length}개를 모두 찾았어요!</li>`;
  $('#sDone').classList.remove('hidden');
}
$('#btnDoneClose').onclick = () => $('#sDone').classList.add('hidden');

// ---------- 보물찾기 ----------
let scanId = null, detected = null, detectedAt = 0;
function treasureNext() {
  const s = S();
  if (player && player.next) return player.next;
  return s.rotateStart ? ((num - 1) % s.treasureCount) + 1 : 1;
}
function startTreasure() {
  const s = S();
  updateTreasureHint();
  const cv = document.createElement('canvas'); const ctx = cv.getContext('2d', { willReadFrequently: true });
  clearInterval(scanId);
  scanId = setInterval(() => {
    const v = $('#video');
    if (!v.videoWidth || !$('#sQuiz').classList.contains('hidden')) return;
    const vw = v.videoWidth, vh = v.videoHeight, side = Math.min(vw, vh) * 0.8;
    const sz = 520; cv.width = sz; cv.height = sz;
    ctx.drawImage(v, (vw - side) / 2, (vh - side) / 2, side, side, 0, 0, sz, sz);
    const img = ctx.getImageData(0, 0, sz, sz);
    const r = window.jsQR(img.data, sz, sz, { inversionAttempts: 'dontInvert' });
    if (r && r.data && r.data.startsWith(QR_PREFIX)) {
      const n = Number(r.data.slice(QR_PREFIX.length));
      if (n >= 1 && n <= s.treasureCount) { detected = n; detectedAt = Date.now(); }
    }
    if (detected && Date.now() - detectedAt > 1500) detected = null;
    renderFound();
  }, 220);
}
function updateTreasureHint() {
  const s = S();
  const found = Object.keys(player && player.found || {}).length;
  if (found >= s.treasureCount) { $('#hintTop').textContent = '보물을 다 찾았어요! 선생님을 기다려요'; return; }
  if (s.order === 'seq') {
    const nx = treasureNext();
    const prev = nx === 1 ? s.treasureCount : nx - 1;
    const hint = room.treasures && room.treasures[prev] && room.treasures[prev].hint;
    $('#hintTop').textContent = (player && player.found && player.found[prev] && hint) ? `${nx}번 힌트: ${hint}` : `${nx}번 보물을 찾아요`;
  } else $('#hintTop').textContent = '보물 코드를 노란 동그라미 안에 맞춰요';
}
function renderFound() {
  const chip = $('#foundChip');
  if (detected && $('#sQuiz').classList.contains('hidden')) { chip.textContent = `보물 ${detected}번 발견! 콕 눌러 열기`; chip.classList.remove('hidden'); }
  else chip.classList.add('hidden');
}
$('#foundChip').onclick = () => { if (room.mode === 'tag') { selfCharge(); return; } if (detected) tryOpen(detected); };
$('#cam').addEventListener('click', e => {
  if (room && room.mode === 'treasure' && detected && e.target.id !== 'foundChip') tryOpen(detected);
});
function renderGems() {
  const s = S();
  const found = Object.keys(player.found || {}).map(Number).sort((a, b) => a - b);
  const slots = Math.max(6, Math.min(s.treasureCount, 12));
  let h = '';
  for (let i = 0; i < Math.min(slots, 6); i++) {
    if (i < found.length) h += `<div class="gem-slot"><img src="assets/gem-${GEMS[i % GEMS.length]}.png" alt="보석"></div>`;
    else h += '<div class="gem-slot empty"></div>';
  }
  $('#gems').innerHTML = h;
  $('#foundTxt').textContent = `${found.length} / ${s.treasureCount}`;
  if (playing) updateTreasureHint();
}

function tryOpen(n) {
  const s = S();
  if (room.status !== 'play') return;
  const found = player.found || {};
  if (found[n]) { toast(`${n}번 보물은 이미 찾았어요. 다른 보물을 찾아요!`); detected = null; return; }
  if (s.order === 'seq' && n !== treasureNext()) { toast(`아직 아니에요! ${treasureNext()}번 보물을 먼저 찾아요`, 2600); detected = null; return; }
  const wait = (player.wait || {})[n];
  if (wait && wait > Date.now()) { toast(`${Math.ceil((wait - Date.now()) / 1000)}초 뒤에 다시 열 수 있어요`); return; }
  openQuiz(n);
}

// ---------- 문제 화면 ----------
let quizN = null, quizQ = null, quizDone = false;
function openQuiz(n) {
  quizN = n; quizDone = false; detected = null; renderFound();
  const t = (room.treasures || {})[n] || {};
  const qs = list(t.questions);
  quizQ = qs.length ? qs[Math.floor(Math.random() * qs.length)] : null;
  $('#qNo').textContent = `보물 ${n}번`;
  $('#chestStage').innerHTML = `<div class="chest"><img class="ch-c" src="assets/chest-closed.png" alt=""><img class="ch-h" src="assets/chest-half.png" alt=""><img class="ch-o" src="assets/chest-open.png" alt="열린 보물 상자"></div>`;
  $('#sQuiz').classList.remove('hidden');
  db.add(`rooms/${code}/stats/${n}/opened`, 1);
  if (!quizQ) { $('#qCard').innerHTML = `<span class="pill yellow">보물 ${n}번</span><div class="qtext">문제 없이 바로 보물을 얻었어요!</div>`; $('#answers').innerHTML = ''; setTimeout(() => answer(true), 900); return; }
  $('#qCard').innerHTML = `<span class="pill yellow">보물 ${n}번${S().order === 'seq' ? ' · 순서대로 찾기' : ''}</span><div class="qtext">${esc(quizQ.q)}</div>`;
  if (quizQ.type === 'ox') {
    $('#answers').innerHTML = `<div class="ox"><button class="ans" data-a="O" aria-label="O">O</button><button class="ans" data-a="X" aria-label="X">X</button></div>`;
  } else if (quizQ.type === 'short') {
    $('#answers').innerHTML = `<input class="inp" id="shortInp" placeholder="답을 적어요" style="font-size:20px; text-align:center"><button class="btn big blue" id="shortOk">확인</button>`;
    $('#shortOk').onclick = () => { const v = $('#shortInp').value; if (!v.trim()) return; judge(v); };
    $('#shortInp').addEventListener('keydown', e => { if (e.key === 'Enter') $('#shortOk').click(); });
    return;
  } else {
    const ch = list(quizQ.choices);
    $('#answers').innerHTML = ch.map((c, i) => c ? `<button class="ans" data-a="${i + 1}"><span class="n">${i + 1}</span><span style="flex:1">${esc(c)}</span><span class="display mark"></span></button>` : '').join('');
  }
  $$('#answers .ans').forEach(b => b.onclick = () => judge(b.dataset.a, b));
}
function judge(val, btn) {
  if (quizDone) return;
  let ok;
  if (quizQ.type === 'short') ok = String(quizQ.answer).split('/').map(normAnswer).filter(Boolean).includes(normAnswer(val));
  else ok = String(val).toUpperCase() === String(quizQ.answer).toUpperCase();
  if (quizQ.type !== 'short') {
    $$('#answers .ans').forEach(b => {
      const isAns = String(b.dataset.a).toUpperCase() === String(quizQ.answer).toUpperCase();
      if (isAns) { b.classList.add('right'); const m = b.querySelector('.mark'); if (m) m.textContent = '정답'; }
      else if (b === btn) { b.classList.add('wrong'); const m = b.querySelector('.mark'); if (m) m.textContent = '내 답'; }
      else b.classList.add('dim');
    });
  }
  answer(ok);
}
async function answer(ok) {
  quizDone = true;
  const s = S(), n = quizN;
  const stage = $('#chestStage');
  db.add(`rooms/${code}/stats/${n}/tries`, 1);
  if (ok) {
    stage.insertAdjacentHTML('afterbegin', `<img class="fx fx-pop" src="assets/fx-correct.png" alt="">`);
    stage.insertAdjacentHTML('beforeend', `<div class="stamp" style="background:var(--green)">${showScore() ? `정답! +${s.points}점 · 보석 획득` : '정답! 보석 획득'}</div>`);
    db.add(`rooms/${code}/stats/${n}/correct`, 1);
    const ch = {};
    ch['found/' + n] = Date.now();
    ch['wait/' + n] = null;
    if (s.order === 'seq') ch.next = n % s.treasureCount + 1;
    await db.update(`rooms/${code}/players/${num}`, ch);
    await db.add(`rooms/${code}/players/${num}/score`, s.points);
    const hint = (room.treasures && room.treasures[n] && room.treasures[n].hint) || '';
    const foundNow = Object.assign({}, player.found || {}, { [n]: 1 });
    const allDone = Object.keys(foundNow).length >= s.treasureCount;
    const point = pointOf(n);
    let card = '';
    if (point) card += `<div class="learn"><span class="pill green">오늘 배운 것</span><div class="t">${esc(point)}</div></div>`;
    if (s.order === 'seq' && !allDone) {
      const nx = n % s.treasureCount + 1;
      card += `<div style="display:flex; flex-direction:column; gap:6px; align-items:flex-start; ${point ? 'margin-top:10px' : ''}"><span class="pill blue">다음 보물 힌트 · ${nx}번</span><div class="qtext">${hint ? esc(hint) : nx + '번 보물을 찾아봐!'}</div></div>`;
    }
    if (card) { $('#qCard').style.background = point ? '' : 'var(--soft-blue)'; $('#qCard').innerHTML = card; }
    $('#answers').insertAdjacentHTML('beforeend', `<button class="btn big yellow" id="btnGoOn">${allDone ? '탐험 완료! 확인하러 가기' : '다음 보물 찾으러 가기'}</button>`);
    $('#btnGoOn').onclick = () => { closeQuiz(); if (allDone) setTimeout(showDone, 150); };
  } else {
    stage.insertAdjacentHTML('afterbegin', `<img class="fx fx-wob" src="assets/fx-wrong.png" alt="">`);
    stage.insertAdjacentHTML('beforeend', `<div class="stamp" style="background:var(--white)">아쉬워요! ${s.wrongWait ? s.wrongWait + '초 뒤 다시' : '다시 도전'}</div>`);
    if (s.wrongWait) await db.update(`rooms/${code}/players/${num}`, { ['wait/' + n]: Date.now() + s.wrongWait * 1000 });
    $('#answers').insertAdjacentHTML('beforeend', `<button class="btn big" id="btnGoOn">다른 보물 찾으러 가기</button>`);
    $('#btnGoOn').onclick = () => closeQuiz();
  }
}
function closeQuiz(silent) { $('#sQuiz').classList.add('hidden'); $('#qCard').style.background = ''; quizN = null; if (!silent) renderFound(); }
$('#btnQuizClose').onclick = () => { if (!quizDone && quizQ) { if (!confirm('문제를 안 풀고 닫으면 이 보물은 잠깐 못 열어요. 닫을까요?')) return; const s = S(); if (s.wrongWait) db.update(`rooms/${code}/players/${num}`, { ['wait/' + quizN]: Date.now() + s.wrongWait * 1000 }); } closeQuiz(); };

// ---------- 콕 대결 ----------
let detector = null, tracks = [], nextTrackId = 1, lastShot = 0, lastDetect = 0;
const cooldown = {}; // trackId -> until
let motionOk = false, lastMoveAt = Date.now(), accHist = [];

async function loadDetector() {
  if (detector) return detector;
  camMsg('친구를 알아보는 준비를 하고 있어요…');
  try {
    const mp = await import(`${MP_BASE}/vision_bundle.mjs`);
    const fs = await mp.FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`);
    const opts = d => ({ baseOptions: { modelAssetPath: MP_MODEL, delegate: d }, runningMode: 'VIDEO', scoreThreshold: 0.45, maxResults: 6, categoryAllowlist: ['person'] });
    try { detector = await mp.ObjectDetector.createFromOptions(fs, opts('GPU')); }
    catch (e) { detector = await mp.ObjectDetector.createFromOptions(fs, opts('CPU')); }
    $('#camMsg').classList.add('hidden');
    return detector;
  } catch (e) {
    console.error(e);
    camMsg('친구를 알아보는 기능을 불러오지 못했어요.<br>인터넷 연결을 확인하고 다시 열어 주세요.<br><button class="btn yellow" onclick="location.reload()">다시 열기</button>');
    return null;
  }
}

async function startTag() {
  $('#hintTop').textContent = S().tagMode === 'team' ? '상대 팀 조끼에 뜬 동그라미를 콕!' : '친구에게 뜬 동그라미를 콕!';
  renderKok();
  watchMotion();
  startSteps(); startChargeScan();
  if (db.DEMO && !navigator.mediaDevices) return;
  await loadDetector();
  cancelAnimationFrame(loopId);
  const loop = () => { if (!playing) return; tagFrame(); loopId = requestAnimationFrame(loop); };
  loopId = requestAnimationFrame(loop);
}

function iou(a, b) {
  const x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y), x2 = Math.min(a.x + a.w, b.x + b.w), y2 = Math.min(a.y + a.h, b.y + b.h);
  const i = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  return i / (a.w * a.h + b.w * b.h - i || 1);
}

const colorCv = document.createElement('canvas');
const colorCtx = colorCv.getContext('2d', { willReadFrequently: true });
function vestColor(box) {
  const v = $('#video');
  const sx = box.x + box.w * 0.3, sy = box.y + box.h * 0.25, sw = box.w * 0.4, sh = box.h * 0.3;
  colorCv.width = 24; colorCv.height = 24;
  try { colorCtx.drawImage(v, sx, sy, sw, sh, 0, 0, 24, 24); } catch (e) { return null; }
  const d = colorCtx.getImageData(0, 0, 24, 24).data;
  const s = S(); const cand = [s.teamA, s.teamB];
  const votes = {}; let colored = 0;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn;
    if (mx < 0.25 || c / (mx || 1) < 0.35) continue;
    let h = mx === r ? ((g - b) / c) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4;
    h = (h * 60 + 360) % 360;
    colored++;
    let best = null, bd = 999;
    for (const k of cand) { const hh = VEST_COLORS[k].hue; const dd = Math.min(Math.abs(h - hh), 360 - Math.abs(h - hh)); if (dd < bd) { bd = dd; best = k; } }
    if (bd < 28) votes[best] = (votes[best] || 0) + 1;
  }
  const total = d.length / 4;
  let win = null, wv = 0;
  for (const [k, n] of Object.entries(votes)) if (n > wv) { wv = n; win = k; }
  return wv > total * 0.18 ? win : null;
}

function tagFrame() {
  const v = $('#video');
  const now = performance.now();
  if (!v.videoWidth || room.status !== 'play') { drawOverlay(); return; }
  if (detector && now - lastDetect > 80) {
    lastDetect = now;
    let res = null;
    try { res = detector.detectForVideo(v, now); } catch (e) { res = null; }
    const boxes = (res && res.detections || []).map(d => ({ x: d.boundingBox.originX, y: d.boundingBox.originY, w: d.boundingBox.width, h: d.boundingBox.height }));
    updateTracks(boxes, now);
  }
  drawOverlay();
}

function updateTracks(boxes, now) {
  const used = new Set();
  for (const t of tracks) {
    let best = -1, bi = 0;
    boxes.forEach((b, i) => { if (used.has(i)) return; const o = iou(t.box, b); if (o > bi) { bi = o; best = i; } });
    if (best >= 0 && bi > 0.25) { used.add(best); t.box = boxes[best]; t.seen = now; t.hist.push({ t: now, cx: t.box.x + t.box.w / 2, cy: t.box.y + t.box.h / 2 }); }
  }
  boxes.forEach((b, i) => { if (!used.has(i)) tracks.push({ id: nextTrackId++, box: b, seen: now, hist: [{ t: now, cx: b.x + b.w / 2, cy: b.y + b.h / 2 }], color: null, colorAt: 0 }); });
  tracks = tracks.filter(t => now - t.seen < 400);
  const s = S();
  for (const t of tracks) {
    t.hist = t.hist.filter(h => now - h.t < 700);
    if (s.tagMode === 'team' && now - t.colorAt > 300) { t.color = vestColor(t.box); t.colorAt = now; }
  }
}

function targetable(t) {
  const s = S();
  if (now() - t.seen > 300) return false;
  if (s.tagMode === 'team') { if (!t.color) return false; return t.color !== s['team' + myTeam]; }
  return true;
}
function now() { return performance.now(); }
function ringOf(t) { const b = t.box; const r = Math.min(b.w, b.h * 0.7) * 0.42; return { cx: b.x + b.w / 2, cy: b.y + b.h * 0.38, r }; }
function isMoving(t) {
  if (t.hist.length < 3) return false;
  const a = t.hist[0], b = t.hist[t.hist.length - 1];
  const vw = $('#video').videoWidth || 1280;
  return Math.hypot(b.cx - a.cx, b.cy - a.cy) > vw * 0.05;
}

function drawOverlay() {
  const cv = $('#overlay'), box = $('#cam').getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (cv.width !== Math.round(box.width * dpr)) { cv.width = Math.round(box.width * dpr); cv.height = Math.round(box.height * dpr); }
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, box.width, box.height);
  if (room.mode !== 'tag') return;
  const m = coverMap();
  for (const t of tracks) {
    if (!targetable(t)) continue;
    const r = ringOf(t);
    const x = m.ox + r.cx * m.sc, y = m.oy + r.cy * m.sc, rr = r.r * m.sc;
    const rest = cooldown[t.id] && cooldown[t.id] > Date.now() && S().noRepeat;
    const rings = [[1, 'rgba(255,255,255,0.35)'], [0.6, 'rgba(255,212,59,0.55)'], [0.28, 'rgba(255,138,61,0.85)']];
    for (const [f, col] of rings) {
      ctx.beginPath(); ctx.arc(x, y, rr * f, 0, Math.PI * 2);
      ctx.fillStyle = rest ? 'rgba(200,200,200,0.25)' : col; ctx.fill();
      ctx.lineWidth = 3.5; ctx.strokeStyle = '#15181C'; ctx.stroke();
    }
    if (rest) { label(ctx, x, y - rr - 14, '쉬는 중', '#FFFFFF'); }
    else if (isMoving(t) && S().bonusMove) label(ctx, x, y - rr - 14, '움직임 ×2', '#4DA3FF');
  }
}
function label(ctx, x, y, text, bg) {
  ctx.font = '16px Jua, sans-serif';
  const w = ctx.measureText(text).width + 20;
  ctx.fillStyle = bg; ctx.strokeStyle = '#15181C'; ctx.lineWidth = 2.5;
  roundRect(ctx, x - w / 2, y - 13, w, 26, 13); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#15181C'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, x, y + 1);
}
function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

function kokLeft() { const s = S(); if (!s.kok) return Infinity; return player && player.kok != null ? player.kok : s.kok; }
function rechargesLeft() { const s = S(); return player && player.recharge && player.recharge.left != null ? player.recharge.left : s.recharges; }
function renderKok() {
  const s = S(); const k = kokLeft();
  $('#kokTxt').textContent = s.kok ? `${k} / ${s.kok}` : '무제한';
  $('#kokBar').innerHTML = s.kok ? Array.from({ length: s.kok }, (_, i) => `<i class="${i < k ? '' : 'used'}"></i>`).join('') : '';
  const rl = rechargesLeft();
  $('#rechargeTxt').textContent = !s.kok ? '충전 필요 없음' : rl < 0 ? '충전 무제한' : `충전 ${rl}번 남음`;
  const empty = s.kok && k <= 0;
  const btn = $('#btnRecharge');
  btn.classList.toggle('hidden', !empty);
  if (empty) {
    if (rl === 0) { btn.disabled = true; btn.innerHTML = '콕을<br>다 썼어요'; }
    else if (player && player.recharge && player.recharge.requested) { btn.disabled = true; btn.innerHTML = '선생님께<br>가는 중…'; }
    else if (s.rechargeBy === 'qr') { btn.disabled = true; btn.innerHTML = '충전 QR을<br>찍어요'; }
    else { btn.disabled = false; btn.innerHTML = '선생님께<br>충전 받기'; }
  }
}
$('#btnRecharge').onclick = async () => { await db.update(`rooms/${code}/players/${num}`, { 'recharge/requested': true, 'recharge/left': rechargesLeft() }); toast('선생님께 가서 충전을 받아요!'); };

// 충전 QR: 콕을 다 썼을 때만 찾아요
let chargeId = null, chargeSeen = 0, charging = false;
function canSelfCharge() { const s = S(); return room.mode === 'tag' && room.status === 'play' && s.rechargeBy !== 'teacher' && s.kok > 0 && kokLeft() <= 0 && rechargesLeft() !== 0; }
function startChargeScan() {
  const cv = document.createElement('canvas'), ctx = cv.getContext('2d', { willReadFrequently: true });
  clearInterval(chargeId);
  if (S().rechargeBy === 'teacher') return;
  chargeId = setInterval(() => {
    const want = canSelfCharge();
    $('#guideRing').classList.toggle('hidden', !want);
    if (want) {
      $('#hintTop').textContent = '충전 QR을 노란 동그라미 안에 맞춰요';
      const v = $('#video');
      if (v.videoWidth) {
        const vw = v.videoWidth, vh = v.videoHeight, side = Math.min(vw, vh) * 0.8, sz = 520;
        cv.width = sz; cv.height = sz;
        ctx.drawImage(v, (vw - side) / 2, (vh - side) / 2, side, side, 0, 0, sz, sz);
        const r = window.jsQR(ctx.getImageData(0, 0, sz, sz).data, sz, sz, { inversionAttempts: 'dontInvert' });
        if (r && r.data === QR_CHARGE) chargeSeen = Date.now();
      }
    } else $('#hintTop').textContent = S().tagMode === 'team' ? '상대 팀 조끼에 뜬 동그라미를 콕!' : '친구에게 뜬 동그라미를 콕!';
    const on = want && chargeReady();
    if (on) $('#foundChip').textContent = '충전소 발견! 콕 눌러 충전';
    $('#foundChip').classList.toggle('hidden', !on);
  }, 250);
}
function chargeReady() { return Date.now() - chargeSeen < 1800; }
async function selfCharge() {
  if (charging || !canSelfCharge() || !chargeReady()) return;
  charging = true;
  const left = rechargesLeft();
  try {
    await db.update(`rooms/${code}/players/${num}`, { kok: S().kok, recharge: { left: left < 0 ? -1 : left - 1, requested: false } });
    chargeSeen = 0; lastShot = Date.now(); $('#foundChip').classList.add('hidden');
    toast('충전 완료! 다시 콕콕!');
  } catch (e) { toast('충전하지 못했어요. 다시 콕 눌러 주세요.'); }
  charging = false;
}

$('#cam').addEventListener('pointerdown', e => {
  if (room && canSelfCharge() && chargeReady()) { if (e.target.id !== 'foundChip') selfCharge(); return; }
  if (!room || room.mode !== 'tag' || room.status !== 'play') return;
  const s = S();
  if (Date.now() - lastShot < 1000) return;
  if (s.kok && kokLeft() <= 0) { toast(rechargesLeft() === 0 ? '콕과 충전을 모두 썼어요' : s.rechargeBy === 'qr' ? '콕을 다 썼어요. 충전 QR을 찍으러 가요' : '콕을 다 썼어요. 선생님께 충전을 받아요'); return; }
  lastShot = Date.now();
  const m = coverMap();
  const px = e.clientX - m.box.left, py = e.clientY - m.box.top;
  const vx = (px - m.ox) / m.sc, vy = (py - m.oy) / m.sc;
  shoot(vx, vy, px, py);
});

async function shoot(vx, vy, px, py) {
  const s = S();
  let best = null, bd = 9;
  for (const t of tracks) {
    if (!targetable(t)) continue;
    if (s.noRepeat && cooldown[t.id] && cooldown[t.id] > Date.now()) continue;
    const r = ringOf(t);
    const d = Math.hypot(vx - r.cx, vy - r.cy) / (r.r * 1.12); // 손가락 여유
    if (d < bd) { bd = d; best = t; }
  }
  let pts = 0, parts = [];
  if (best && bd <= 1) {
    pts = bd <= 0.3 ? 10 : bd <= 0.62 ? 6 : 3;
    parts.push(pts === 10 ? '가운데' : pts === 6 ? '둘레' : '바깥');
    if (s.bonusMove && isMoving(best)) { pts *= 2; parts.push('움직임 ×2'); }
    if (s.bonusDist) { const vh = $('#video').videoHeight || 720; const f = best.box.h / vh; if (f < 0.25) { pts += 4; parts.push('멀리 +4'); } else if (f < 0.4) { pts += 2; parts.push('멀리 +2'); } }
    if (s.stillPenalty && stillFor() > 15000) { pts = Math.ceil(pts / 2); parts.push('제자리 ½'); }
    cooldown[best.id] = Date.now() + 5000;
  }
  popAt(px, py, pts ? `+${pts}점!` : '빗나감', !pts, parts.join(' · '));
  const ch = { shots: (player.shots || 0) + 1 };
  if (pts) ch.hits = (player.hits || 0) + 1;
  if (s.kok) ch.kok = Math.max(0, kokLeft() - 1);
  await db.update(`rooms/${code}/players/${num}`, ch);
  if (pts) await db.add(`rooms/${code}/players/${num}/score`, pts);
}
function popAt(x, y, text, miss, sub) {
  const el = document.createElement('div');
  el.className = 'pop' + (miss ? ' miss' : '');
  el.innerHTML = esc(text) + (sub ? `<div style="font-size:12px; font-family:var(--ui); font-weight:900">${esc(sub)}</div>` : '');
  el.style.left = x + 'px'; el.style.top = y + 'px';
  $('#cam').appendChild(el); setTimeout(() => el.remove(), 1200);
}

// 움직임 센서: 걸음·이동 감지
async function askMotion() {
  try { if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') await DeviceMotionEvent.requestPermission(); } catch (e) {}
}
let motionBound = false;
function watchMotion() {
  if (motionBound) return; motionBound = true;
  window.addEventListener('devicemotion', e => {
    const a = e.accelerationIncludingGravity || e.acceleration; if (!a || a.x == null) return;
    motionOk = true;
    const mag = Math.hypot(a.x, a.y, a.z);
    if (playing && room && room.mode === 'tag' && room.status === 'play' && S().moveEvery) steps += countStep(mag, performance.now());
    accHist.push(mag); if (accHist.length > 30) accHist.shift();
    const mean = accHist.reduce((x, y) => x + y, 0) / accHist.length;
    const sd = Math.sqrt(accHist.reduce((x, y) => x + (y - mean) * (y - mean), 0) / accHist.length);
    if (sd > 1.2) lastMoveAt = Date.now(); // 걷기 정도의 흔들림
  });
  setInterval(() => {
    const s = S && room ? S() : null;
    const w = $('#warnChip');
    if (!s || room.mode !== 'tag' || !s.stillPenalty || !motionOk || room.status !== 'play') { w.classList.add('hidden'); return; }
    const t = stillFor();
    if (t > 8000) { w.textContent = t > 15000 ? '제자리라 점수 절반! 자리를 옮겨요' : `같은 자리 ${Math.floor(t / 1000)}초째! 자리를 옮겨요`; w.classList.remove('hidden'); }
    else w.classList.add('hidden');
  }, 500);
}
// 이동 점수: 걸을 때 생기는 규칙적인 흔들림으로 걸음을 세고, 걸음 수로 거리를 어림해요.
// 4걸음 넘게 이어질 때만 세서, 잠깐 흔들거나 손을 움직인 것은 빼요.
let steps = 0, stepsSent = 0, movePtsSent = 0, stepId = null, flushing = false;
const sd = { mean: null, sm: null, t: 0, armed: true, last: 0, run: 0, cross: 0, fast: 0 };
function countStep(mag, t) {
  if (sd.mean == null) { sd.mean = sd.sm = mag; sd.t = t; return 0; }
  const dt = Math.min(200, Math.max(1, t - sd.t)); sd.t = t;
  sd.mean += (mag - sd.mean) * (1 - Math.exp(-dt / 1000));
  sd.sm += (mag - sd.sm) * (1 - Math.exp(-dt / 70));
  const d = sd.sm - sd.mean;
  if (d < 0) { sd.armed = true; return 0; }
  if (!sd.armed || d < 0.7) return 0;
  sd.armed = false;
  sd.fast = t - sd.cross < 280 ? sd.fast + 1 : 0; sd.cross = t;
  if (sd.fast >= 3) { sd.run = 0; sd.last = t; return 0; } // 제자리에서 빠르게 흔드는 것은 걸음이 아니에요
  const gap = t - sd.last;
  if (gap < 280) return 0;
  sd.last = t;
  sd.run = gap > 1300 ? 1 : sd.run + 1;
  return sd.run < 4 ? 0 : sd.run === 4 ? 4 : 1;
}
function movePtsOf(n) { const s = S(); if (!s.moveEvery) return 0; const p = Math.floor(n * STEP_M / s.moveEvery); return s.moveMax ? Math.min(s.moveMax, p) : p; }
function startSteps() {
  const p = (room.players || {})[num] || {};
  steps = stepsSent = p.steps || 0; movePtsSent = p.movePts || 0; sd.run = 0;
  clearInterval(stepId);
  $('#walkTxt').classList.toggle('hidden', !S().moveEvery);
  if (!S().moveEvery) return;
  const began = Date.now(); let told = false;
  renderWalk(false);
  stepId = setInterval(() => {
    const none = !motionOk && Date.now() - began > 6000;
    if (none && !told) { told = true; db.update(`rooms/${code}/players/${num}`, { noSensor: true }); }
    if (motionOk && told) { told = false; db.update(`rooms/${code}/players/${num}`, { noSensor: null }); }
    renderWalk(none);
    flushSteps(false);
  }, 1000);
}
function renderWalk(none) {
  $('#walkTxt').textContent = none ? '이 기기는 걸음을 셀 수 없어요' : `약 ${Math.round(steps * STEP_M)}m 이동 · +${movePtsOf(steps)}점`;
}
// 점수가 오를 때나 20걸음마다만 저장해서 통신을 아껴요
async function flushSteps(force) {
  if (flushing || !num || !code || !room || room.mode !== 'tag' || !S().moveEvery || room.status === 'lobby') return;
  const n = steps, p = Math.max(movePtsSent, movePtsOf(n)), gain = p - movePtsSent;
  if (n === stepsSent || (!force && !gain && n - stepsSent < 20)) return;
  flushing = true;
  const path = `rooms/${code}/players/${num}`;
  const before = [stepsSent, movePtsSent];
  stepsSent = n; movePtsSent = p;
  try { await db.update(path, { steps: n, movePts: p }); if (gain) await db.add(path + '/score', gain); }
  catch (e) { [stepsSent, movePtsSent] = before; }
  flushing = false;
}
function stillFor() { return motionOk ? Date.now() - lastMoveAt : 0; }

// ---------- 끝 ----------
function renderEnd() {
  show('sEnd');
  const ps = Object.entries(room.players || {}).map(([n, p]) => Object.assign({ num: Number(n) }, p));
  const mine = (room.players || {})[num] || {};
  const sorted = ps.slice().sort((a, b) => (b.score || 0) - (a.score || 0));
  const rank = sorted.findIndex(p => p.num === num) + 1;
  const s = S();
  let extra = '';
  if (room.mode === 'tag' && s.tagMode === 'team') {
    const sum = t => ps.filter(p => p.team === t).reduce((a, p) => a + (p.score || 0), 0);
    const a = sum('A'), b = sum('B');
    const na = VEST_COLORS[s.teamA].name, nb = VEST_COLORS[s.teamB].name;
    extra = `<div class="pill ${a === b ? 'yellow' : 'green'}" style="font-size:20px">${a === b ? '비겼어요!' : (a > b ? na : nb) + ' 조끼 팀 승리!'}</div><div class="muted">${na} ${a}점 · ${nb} ${b}점</div>`;
  }
  const accuracy = mine.shots ? Math.round((mine.hits || 0) / mine.shots * 100) : null;
  if (!showScore()) {
    const f = Object.keys(mine.found || {}).length, t = s.treasureCount;
    const pts = Object.keys(mine.found || {}).map(Number).sort((a, b) => (mine.found[a] || 0) - (mine.found[b] || 0)).map(pointOf).filter(Boolean);
    $('#endBox').innerHTML = `<div class="display" style="font-size:24px">${esc((s.unitName || '').trim() || '보물 탐험')} 끝!</div>
      <div class="display" style="font-size:44px">보물 ${f} / ${t}</div>
      <div class="pill ${f >= t ? 'green' : 'yellow'}">${f >= t ? '모두 찾았어요! 정말 잘했어요' : '끝까지 찾느라 수고했어요'}</div>
      ${pts.length ? `<div style="text-align:left; align-self:stretch"><b>오늘 모은 배움</b><ol style="margin:6px 0 0; padding-left:20px; line-height:1.7">${pts.map(p => `<li>${esc(p)}</li>`).join('')}</ol></div>` : ''}
      <p class="muted" style="margin:0">선생님이 다시 준비하면 이 화면에서 바로 이어져요.</p>`;
    return;
  }
  $('#endBox').innerHTML = `<div class="display" style="font-size:24px">게임 끝!</div>${extra}
    <div class="display" style="font-size:54px">${mine.score || 0}점</div>
    <div class="pill dark">${num}번 · ${ps.length}명 중 ${rank}등</div>
    ${room.mode === 'treasure' ? `<div>찾은 보물 ${Object.keys(mine.found || {}).length}개</div>` : accuracy != null ? `<div>정확도 ${accuracy}% (${mine.hits || 0} / ${mine.shots}콕)</div>` : ''}
    ${room.mode === 'tag' && s.moveEvery && mine.steps ? `<div>약 ${Math.round(mine.steps * STEP_M)}m 이동 · 이동 점수 ${mine.movePts || 0}점</div>` : ''}
    <p class="muted" style="margin:0">선생님이 다시 준비하면 이 화면에서 바로 이어져요.</p>`;
}

// ---------- 시험판 도우미 ----------
function demoTools() {
  const box = $('#demoTools'); box.classList.remove('hidden');
  if (room.mode === 'treasure') {
    box.innerHTML = `<b>시험판</b><span>카메라 대신 보물 번호로 찍기</span><div class="row" style="gap:4px"><input id="dN" type="number" min="1" value="1" style="width:56px"><button id="dGo">찍기</button></div>`;
    $('#dGo').onclick = e => { e.stopPropagation(); detected = Number($('#dN').value); detectedAt = Date.now(); renderFound(); };
  } else {
    box.innerHTML = `<b>시험판</b><button id="dPerson">가짜 친구 세우기</button><button id="dMove">가짜 친구 움직이기</button>${S().moveEvery ? '<button id="dWalk">20걸음 걷기</button>' : ''}${S().rechargeBy !== 'teacher' ? '<button id="dCharge">충전 QR 비추기</button>' : ''}`;
    if ($('#dWalk')) $('#dWalk').onclick = e => { e.stopPropagation(); motionOk = true; lastMoveAt = Date.now(); steps += 20; };
    if ($('#dCharge')) $('#dCharge').onclick = e => { e.stopPropagation(); if (canSelfCharge()) chargeSeen = Date.now() + 2000; else toast('콕을 다 쓰면 충전할 수 있어요'); };
    $('#dPerson').onclick = e => { e.stopPropagation(); fakeTrack(false); };
    $('#dMove').onclick = e => { e.stopPropagation(); fakeTrack(true); };
  }
}
let fakeTimer = null;
function fakeTrack(moving) {
  clearInterval(fakeTimer);
  const v = $('#video'); const vw = v.videoWidth || 1280, vh = v.videoHeight || 720;
  const s = S(); const enemy = myTeam === 'A' ? s.teamB : s.teamA;
  let x = vw * 0.4;
  const make = () => { const n = performance.now(); if (moving) x = vw * 0.3 + (Math.sin(n / 400) * 0.5 + 0.5) * vw * 0.3; const b = { x, y: vh * 0.15, w: vw * 0.18, h: vh * 0.7 };
    let t = tracks.find(t => t.fake); if (!t) { t = { id: nextTrackId++, fake: true, hist: [], color: enemy, colorAt: n }; tracks.push(t); }
    t.box = b; t.seen = n; t.color = enemy; t.colorAt = n + 1e9; t.hist.push({ t: n, cx: b.x + b.w / 2, cy: b.y + b.h / 2 }); t.hist = t.hist.filter(h => n - h.t < 700); };
  make(); fakeTimer = setInterval(make, 60);
  if (!detector) { cancelAnimationFrame(loopId); const loop = () => { if (!playing) return; drawOverlay(); loopId = requestAnimationFrame(loop); }; loopId = requestAnimationFrame(loop); $('#camMsg').classList.add('hidden'); }
}

boot();
