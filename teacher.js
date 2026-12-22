import * as db from './db.js';
import { $, $$, esc, toast, list, roomCode, qrSvg, joinUrl, fmtTime, defaultSettings, STEP_M, QR_CHARGE, VEST_COLORS, normAnswer } from './common.js';
import { CONN, IS_DEMO_FORCED, firebaseConfig, disconnect } from './config.js';

let me = null;
let code = null;
let room = null;
let offRoom = null;
let tick = null;

const MODE_NAME = { treasure: '보물찾기', tag: '콕 대결' };
const STATUS_NAME = { lobby: '준비 중', play: '진행 중', pause: '멈춤', end: '끝남' };

function show(id) { ['vLogin', 'vRooms', 'vRoom'].forEach(v => $('#' + v).classList.toggle('hidden', v !== id)); }

async function boot() {
  $('#demoBanner').classList.toggle('hidden', !db.DEMO);
  renderConn();
  me = await db.currentUser();
  // 시험판은 로그인 없이 바로 '시험 선생님'으로 들어가요.
  if (db.DEMO && (!me || me.anon)) me = await db.signInTeacher();
  if (db.DEMO && !$('#demoReset')) {
    const a = document.createElement('a'); a.href = '#'; a.id = 'demoReset'; a.textContent = ' 시험 자료 처음으로';
    a.style.cssText = 'font-weight:700; color:inherit; margin-left:6px';
    a.onclick = e => { e.preventDefault(); if (confirm('시험판 자료를 처음 상태로 돌릴까요?')) { db.resetDemo(); location.href = 'teacher.html?demo=1'; } };
    $('#demoBanner').appendChild(a);
  }
  if (!me || me.anon) { show('vLogin'); renderUser(); return; }
  renderUser();
  const want = new URLSearchParams(location.search).get('r');
  if (want) openRoom(want); else openRooms();
}

function renderConn() {
  const box = $('#connBox'); if (!box) return;
  if (CONN) {
    box.innerHTML = `<p class="muted" style="margin:0; font-size:14px">연결된 파이어베이스: <b>${esc(firebaseConfig.projectId)}</b> · <a href="#" id="lnkDisc">연결 끊기</a></p>`;
    $('#lnkDisc').onclick = e => { e.preventDefault(); if (confirm('이 기기에서 연결을 끊을까요? 기록은 지워지지 않아요.')) { disconnect(); location.href = 'teacher.html'; } };
  } else if (IS_DEMO_FORCED) {
    box.innerHTML = `<a class="btn small" href="teacher.html">시험판 나가기</a>`;
  } else {
    box.innerHTML = `<a class="btn orange" href="setup.html" style="text-decoration:none">다른 학교 선생님이신가요? 우리 반 콕콕! 만들기</a><a href="teacher.html?demo=1" style="font-size:14px; font-weight:700; color:var(--ink)">먼저 시험판으로 둘러보기</a>`;
  }
}

function renderUser() {
  const box = $('#userBox');
  if (!me || me.anon) { box.innerHTML = ''; return; }
  box.innerHTML = `<span class="muted" style="font-size:14px">${esc(me.name || me.email || '')}</span><button class="btn small" id="btnLogout">로그아웃</button>`;
  $('#btnLogout').onclick = async () => { await db.signOut(); me = null; location.href = 'teacher.html'; };
}

$('#btnLogin').onclick = async () => {
  try { me = await db.signInTeacher(); renderUser(); openRooms(); }
  catch (e) { toast('로그인하지 못했어요. 팝업 차단을 확인해 주세요.'); console.error(e); }
};

// ---------- 내 방 ----------
let offRooms = null;
function openRooms() {
  stopRoom();
  history.replaceState(null, '', IS_DEMO_FORCED ? 'teacher.html?demo=1' : 'teacher.html');
  show('vRooms');
  if (offRooms) offRooms();
  offRooms = db.watch('userRooms/' + me.uid, v => {
    const items = Object.entries(v || {}).sort((a, b) => (b[1].createdAt || 0) - (a[1].createdAt || 0));
    $('#roomList').innerHTML = `<button class="newcard" id="newCard"><span class="plus" aria-hidden="true">+</span><span class="display" style="font-size:22px">새 방 만들기</span><span class="muted" style="font-size:14px">방 이름과 놀이만 고르면 끝</span></button>` +
      items.map(([c, r]) => `
      <button class="card room-card" data-code="${esc(c)}">
        <span class="mcover ${r.mode === 'tag' ? 'tag' : 'treasure'}"><span class="pill dark code">방 ${esc(c)}</span>${r.mode === 'tag' ? '<span class="tgt"></span>' : '<img src="assets/chest-open.png" alt="">'}</span>
        <span class="rbody"><span class="display" style="font-size:21px">${esc(r.title || '이름 없는 방')}</span>
        <span class="muted" style="font-size:14px">${esc(MODE_NAME[r.mode] || '')} · ${new Date(r.createdAt || 0).toLocaleDateString('ko-KR')}</span></span>
      </button>`).join('');
    $('#newCard').onclick = openNewModal;
    $$('.room-card').forEach(b => b.onclick = () => openRoom(b.dataset.code));
  });
}

function openNewModal() {
  $('#newTitle').value = '';
  pickMode('treasure'); pickTm('solo');
  $('#newModal').classList.remove('hidden');
  setTimeout(() => $('#newTitle').focus(), 50);
}
function closeNewModal() { $('#newModal').classList.add('hidden'); }
const TM_HELP = { solo: '화면에 보이는 사람 누구에게나 과녁이 떠요. 조끼가 없어도 돼요.', duel: '두 사람이 겨뤄요. 보이는 사람에게 과녁이 떠요.', team: '상대 팀 조끼 색을 알아본 사람에게만 과녁이 떠요. 색이 뚜렷한 조끼가 필요해요.' };
function pickMode(m) { $('#newMode').value = m; $$('.mode-opt').forEach(b => b.classList.toggle('on', b.dataset.mode === m)); $('#tagModeBox').classList.toggle('hidden', m !== 'tag'); }
function pickTm(t) { $('#newTagMode').value = t; $$('.tm-opt').forEach(b => b.classList.toggle('on', b.dataset.tm === t)); $('#tmHelp').textContent = TM_HELP[t]; }
$$('.tm-opt').forEach(b => b.onclick = () => pickTm(b.dataset.tm));
$$('.mode-opt').forEach(b => b.onclick = () => pickMode(b.dataset.mode));
$('#btnNewCancel').onclick = closeNewModal;
$('#newModal').addEventListener('click', e => { if (e.target.id === 'newModal') closeNewModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeNewModal(); $('#pasteModal').classList.add('hidden'); } });
$('#newTitle').addEventListener('keydown', e => { if (e.key === 'Enter') $('#btnCreate').click(); });

function withTimeout(p, ms) { return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('TIMEOUT')), ms))]); }
function dbErrorMsg(e) {
  const m = String(e && (e.code || e.message) || e);
  if (/TIMEOUT/.test(m)) return '데이터베이스에 연결하지 못했어요. 실시간 데이터베이스를 만들었는지, 위치가 미국(us-central1)인지 확인해 주세요. 다른 위치라면 데이터 탭 맨 위 주소가 필요해요.';
  if (/permission|PERMISSION_DENIED/i.test(m)) return CONN ? '방을 만들 권한이 없어요. 설치 도우미 3단계 규칙에 적은 이메일로 로그인했는지, 규칙을 게시했는지 확인해 주세요.' : '방을 만들 권한이 없어요. 이 주소는 만든 사람 전용이에요. 다른 선생님은 첫 화면의 \'우리 반 콕콕! 만들기\'로 연결해 주세요.';
  return '방을 만들지 못했어요: ' + m;
}
$('#btnCreate').onclick = async () => {
  const btn = $('#btnCreate');
  if (btn.disabled) return;
  btn.disabled = true;
  try { await createRoom(); } catch (e) { console.warn(e); toast(dbErrorMsg(e), 7000); } finally { btn.disabled = false; }
};
async function createRoom() {
  const title = $('#newTitle').value.trim() || '콕콕! 방';
  const mode = $('#newMode').value;
  let c = null;
  for (let i = 0; i < 20; i++) { const t = roomCode(); if (!(await withTimeout(db.get('rooms/' + t + '/owner'), 8000))) { c = t; break; } }
  if (!c) { toast('방 번호를 만들지 못했어요. 다시 눌러 주세요.'); return; }
  const now = Date.now();
  await withTimeout(db.set('rooms/' + c, { owner: me.uid, title, mode, status: 'lobby', createdAt: now, settings: Object.assign(defaultSettings(), mode === 'tag' ? { tagMode: $('#newTagMode').value } : {}) }), 8000);
  await withTimeout(db.set('userRooms/' + me.uid + '/' + c, { title, mode, createdAt: now }), 8000);
  closeNewModal();
  openRoom(c);
}

// ---------- 방 ----------
function stopRoom() { if (offRoom) offRoom(); offRoom = null; clearInterval(tick); tick = null; }

async function openRoom(c) {
  if (offRooms) { offRooms(); offRooms = null; }
  stopRoom();
  const owner = await db.get('rooms/' + c + '/owner');
  if (owner !== me.uid) { toast('내 방이 아니에요.'); openRooms(); return; }
  code = c;
  history.replaceState(null, '', 'teacher.html?r=' + c + (IS_DEMO_FORCED ? '&demo=1' : ''));
  show('vRoom');
  $('#roomCodePill').textContent = '방 ' + c;
  const url = joinUrl(c);
  $('#joinQr').innerHTML = qrSvg(url, 6, 2);
  $('#joinUrl').textContent = url;
  let first = true;
  offRoom = db.watch('rooms/' + c, v => {
    if (!v) return;
    room = v;
    room.settings = Object.assign(defaultSettings(), room.settings || {});
    renderHeader();
    renderLive();
    if (first) { first = false; renderSettings(); renderQuiz(); loadSets(); setTab('live'); }
  });
  tick = setInterval(renderTimer, 500);
}

function renderHeader() {
  $('#roomTitle').textContent = room.title || '';
  $('#roomModePill').textContent = MODE_NAME[room.mode] || '';
  const isT = room.mode === 'treasure';
  $('#tabQuizBtn').classList.toggle('hidden', !isT);
  const qrCharge = !isT && room.settings.rechargeBy !== 'teacher' && room.settings.kok > 0 && room.settings.recharges !== 0;
  $('#tabPrintBtn').classList.toggle('hidden', !isT && !qrCharge);
  $('#tabPrintBtn').textContent = isT ? '코드 인쇄' : '충전 QR';
  $('#printTreasure').classList.toggle('hidden', !isT);
  $('#printCharge').classList.toggle('hidden', isT);
  if (!isT && !qrCharge && !$('#tPrint').classList.contains('hidden')) setTab('live');
}

function setTab(t) {
  $$('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === t));
  const map = { live: 'tLive', settings: 'tSettings', quiz: 'tQuiz', print: 'tPrint' };
  $$('.tabpane').forEach(p => p.classList.toggle('hidden', p.id !== map[t]));
}
$$('.tab').forEach(b => b.onclick = () => setTab(b.dataset.tab));
$('#btnBack').onclick = () => openRooms();
$('#btnCopy').onclick = async () => { try { await navigator.clipboard.writeText(joinUrl(code)); toast('주소를 복사했어요.'); } catch (e) { toast('복사하지 못했어요. 주소를 직접 골라 복사해 주세요.'); } };
$('#btnPrint').onclick = () => window.open('print.html?r=' + code + '&n=' + room.settings.treasureCount, '_blank');
$('#btnPrintCharge').onclick = () => window.open('print.html?charge=1', '_blank');
$('#btnShowCharge').onclick = () => { $('#chargeBig').innerHTML = qrSvg(QR_CHARGE, 10, 2); $('#chargeModal').classList.remove('hidden'); };
$('#btnChargeClose').onclick = () => $('#chargeModal').classList.add('hidden');
$('#btnDeleteRoom').onclick = async () => {
  if (!confirm('이 방과 학생 기록을 모두 지울까요? 되돌릴 수 없어요.')) return;
  await db.remove('rooms/' + code);
  await db.remove('userRooms/' + me.uid + '/' + code);
  openRooms();
};

// ---------- 진행 ----------
function players() { return Object.entries(room.players || {}).map(([n, p]) => Object.assign({ num: Number(n) }, p)).sort((a, b) => a.num - b.num); }

function renderTimer() {
  if (!room) return;
  const el = $('#timer');
  const s = room.settings;
  if (room.status === 'play' && room.endsAt) el.textContent = fmtTime(room.endsAt - Date.now());
  else if (room.status === 'pause' && room.pausedLeft != null) el.textContent = fmtTime(room.pausedLeft);
  else if (room.status === 'lobby') el.textContent = s.minutes ? fmtTime(s.minutes * 60000) : '제한 없음';
  else el.textContent = room.status === 'end' ? '끝' : (s.minutes ? '--:--' : '제한 없음');
  if (room.status === 'play' && room.endsAt && Date.now() > room.endsAt) db.update('rooms/' + code, { status: 'end' });
}

function renderLive() {
  const st = room.status || 'lobby';
  $('#statusPill').textContent = STATUS_NAME[st];
  $('#statusPill').className = 'pill ' + (st === 'play' ? 'green' : st === 'end' ? 'dark' : 'yellow');
  $('#btnStart').textContent = st === 'pause' ? '다시 시작' : '시작';
  $('#btnStart').disabled = st === 'play' || st === 'end';
  $('#btnPause').disabled = st !== 'play';
  $('#btnEnd').disabled = st === 'end' || st === 'lobby';

  const ps = players();
  $('#playerCount').textContent = ps.length + '명';
  const s = room.settings;
  const isT = room.mode === 'treasure';
  const total = s.treasureCount;
  const learnMode = isT && s.order === 'seq' && !s.seqScore;
  $('#playerGrid').innerHTML = ps.length ? ps.map(p => {
    const found = Object.keys(p.found || {}).length;
    const req = !isT && p.recharge && p.recharge.requested;
    const done = isT && found >= total;
    let status = '';
    if (isT) status = done ? '다 찾음' : (s.order === 'seq' ? `${found}/${total} · 다음 ${p.next || '-'}번` : `보물 ${found}/${total}`);
    else status = req ? '충전 요청!' : `남은 콕 ${s.kok ? (p.kok ?? s.kok) : '무제한'}`;
    const walked = !isT && s.moveEvery ? (p.noSensor ? '걸음을 셀 수 없는 기기' : `약 ${Math.round((p.steps || 0) * STEP_M)}m · 이동 +${p.movePts || 0}점`) : '';
    const team = !isT && s.tagMode === 'team' && p.team ? `<span class="pill" style="background:${VEST_COLORS[s['team' + p.team]].css}; font-size:12px; padding:0 8px">${esc(VEST_COLORS[s['team' + p.team]].name)}</span>` : '';
    const pct = isT ? Math.round(found / total * 100) : 0;
    const left = p.recharge && p.recharge.left != null ? p.recharge.left : s.recharges;
    return `<div class="pcard ${req ? 'req' : ''} ${done ? 'done' : ''}">
      <div class="no"><span>${p.num}번</span><span style="font-size:17px">${learnMode ? (done ? '완주!' : `${found}/${total}`) : (p.score || 0) + '점'}</span></div>
      <div class="row" style="gap:6px; flex-wrap:wrap; font-size:13px; font-weight:700">${team}<span>${esc(status)}</span></div>
      ${walked ? `<div class="muted" style="font-size:13px; font-weight:700">${esc(walked)}</div>` : ''}
      ${isT ? `<div class="bar"><div style="width:${pct}%; background:var(--green)"></div></div>` : ''}
      ${req ? `<button class="btn small orange" data-charge="${p.num}">충전 (${left < 0 ? '무제한' : left + '번 남음'})</button>` : ''}
      <button class="btn small" data-kick="${p.num}" title="번호 비우기" style="min-height:30px; font-size:12px">번호 비우기</button>
    </div>`;
  }).join('') : '<p class="muted">아직 들어온 학생이 없어요. 왼쪽 QR을 보여 주세요.</p>';
  $$('[data-charge]').forEach(b => b.onclick = () => recharge(Number(b.dataset.charge)));
  $$('[data-kick]').forEach(b => b.onclick = async () => { if (confirm(b.dataset.kick + '번 자리를 비울까요? 그 학생은 다시 번호를 골라야 해요.')) await db.remove(`rooms/${code}/players/${b.dataset.kick}`); });

  // 콕 대결: 모두 콕과 충전을 다 쓰면 끝
  if (!isT && st === 'play' && s.kok > 0 && ps.length && ps.every(p => {
    const k = p.kok != null ? p.kok : s.kok;
    const left = p.recharge && p.recharge.left != null ? p.recharge.left : s.recharges;
    return k === 0 && left === 0 && !(p.recharge && p.recharge.requested);
  })) { db.update('rooms/' + code, { status: 'end' }); toast('모두 콕을 다 써서 게임이 끝났어요.'); }

  // 오른쪽 칸
  const right = $('#liveRight');
  if (isT) {
    const stats = room.stats || {};
    let rows = '';
    for (let n = 1; n <= total; n++) {
      const st2 = stats[n] || {};
      const tries = st2.tries || 0, ok = st2.correct || 0;
      const r = tries ? Math.round(ok / tries * 100) : 0;
      rows += `<div class="row" style="gap:8px"><span style="width:56px; font-weight:700; font-size:14px">보물 ${n}</span><div class="bar" style="flex:1"><div style="width:${r}%; background:${r >= 60 ? 'var(--green)' : 'var(--orange)'}"></div></div><span class="muted" style="width:84px; text-align:right; font-size:12px">${tries ? r + '% · ' + tries + '회' : '아직'}</span></div>`;
    }
    const qCount = Object.keys(room.treasures || {}).filter(k => list((room.treasures[k] || {}).questions).length).length;
    const doneList = ps.filter(p => Object.keys(p.found || {}).length >= total);
    const doneCard = s.order === 'seq' ? `<div class="card" style="display:flex; flex-direction:column; gap:8px"><h3>완주한 친구 ${doneList.length} / ${ps.length}명</h3><div class="row" style="gap:6px">${doneList.map(p => `<span class="pill green">${p.num}번</span>`).join('') || '<span class="muted">아직 없어요.</span>'}</div></div>` : '';
    const pointCount = Object.keys(room.treasures || {}).filter(k => (room.treasures[k] || {}).point).length;
    right.innerHTML = doneCard + `<div class="card" style="display:flex; flex-direction:column; gap:10px"><h3>보물별 정답률</h3><p class="muted" style="margin:0; font-size:13px">주황 막대는 많이 틀린 보물이에요. 마무리 때 다시 짚어 주세요.</p>${rows}</div>
      <div class="card" style="font-size:14px"><b>${MODE_NAME.treasure}</b> · ${s.order === 'seq' ? '순서대로 찾기' : '자유 탐험'}<br>문제가 들어간 보물 ${qCount} / ${total}개 · '배운 것'이 들어간 보물 ${pointCount}개${qCount < total ? '<br><span style="color:#B23C00; font-weight:700">문제가 없는 보물은 열어도 점수만 받아요.</span>' : ''}</div>`;
  } else {
    let html = '';
    if (s.tagMode === 'team') {
      const sum = t => ps.filter(p => p.team === t).reduce((a, p) => a + (p.score || 0), 0);
      const a = sum('A'), b = sum('B'), m = Math.max(1, a, b);
      const ca = VEST_COLORS[s.teamA], cb = VEST_COLORS[s.teamB];
      html += `<div class="card" style="display:flex; flex-direction:column; gap:12px"><h3>팀 점수</h3>
        <div><div class="row" style="justify-content:space-between"><b>${esc(ca.name)} 조끼 팀</b><span class="score-big">${a}</span></div><div class="bar"><div style="width:${a / m * 100}%; background:${ca.css}"></div></div></div>
        <div><div class="row" style="justify-content:space-between"><b>${esc(cb.name)} 조끼 팀</b><span class="score-big">${b}</span></div><div class="bar"><div style="width:${b / m * 100}%; background:${cb.css}"></div></div></div></div>`;
    }
    const top = ps.slice().sort((x, y) => (y.score || 0) - (x.score || 0)).slice(0, 5);
    html += `<div class="card" style="display:flex; flex-direction:column; gap:8px"><h3>점수 순위</h3>${top.map((p, i) => `<div class="row" style="justify-content:space-between"><span><b>${i + 1}.</b> ${p.num}번</span><span>${p.score || 0}점 · 정확도 ${p.shots ? Math.round((p.hits || 0) / p.shots * 100) : 0}%</span></div>`).join('') || '<span class="muted">아직 기록이 없어요.</span>'}</div>`;
    right.innerHTML = html;
  }
}

async function recharge(num) {
  const p = (room.players || {})[num]; if (!p) return;
  const s = room.settings;
  const left = p.recharge && p.recharge.left != null ? p.recharge.left : s.recharges;
  if (left === 0) { toast('충전 횟수를 다 썼어요.'); return; }
  await db.update(`rooms/${code}/players/${num}`, { kok: s.kok, recharge: { left: left < 0 ? -1 : left - 1, requested: false } });
  toast(num + '번 충전 완료!');
}

$('#btnStart').onclick = async () => {
  const s = room.settings;
  if (room.status === 'pause') {
    await db.update('rooms/' + code, { status: 'play', endsAt: room.pausedLeft != null && s.minutes ? Date.now() + room.pausedLeft : null, pausedLeft: null });
    return;
  }
  if (room.mode === 'treasure') {
    const qCount = Object.keys(room.treasures || {}).filter(k => list((room.treasures[k] || {}).questions).length).length;
    if (!qCount && !confirm('아직 문제가 하나도 없어요. 그래도 시작할까요? (보물을 찾으면 점수만 받아요)')) return;
  }
  await db.update('rooms/' + code, { status: 'play', startedAt: Date.now(), endsAt: s.minutes ? Date.now() + s.minutes * 60000 : null, pausedLeft: null });
};
$('#btnPause').onclick = () => db.update('rooms/' + code, { status: 'pause', pausedLeft: room.endsAt ? Math.max(0, room.endsAt - Date.now()) : null, endsAt: null });
$('#btnEnd').onclick = () => { if (confirm('게임을 끝낼까요?')) db.update('rooms/' + code, { status: 'end' }); };
$('#btnReset').onclick = async () => {
  if (!confirm('모든 학생의 점수와 기록을 지우고 처음 상태로 돌릴까요? (학생 번호는 그대로)')) return;
  const ch = { status: 'lobby', startedAt: null, endsAt: null, pausedLeft: null, stats: null };
  for (const n of Object.keys(room.players || {})) {
    const p = room.players[n];
    ch['players/' + n] = { uid: p.uid, team: p.team || null, joinedAt: p.joinedAt || Date.now() };
  }
  await db.update('rooms/' + code, ch);
  toast('다시 준비 상태가 됐어요.');
};

// ---------- 설정 ----------
const SETTINGS_UI = {
  common: [
    { k: 'minutes', label: '게임 시간', type: 'select', opts: [[3, '3분'], [5, '5분'], [10, '10분'], [15, '15분'], [20, '20분'], [0, '시간 제한 없음']] },
    { k: 'seats', label: '번호 개수(학생 수)', type: 'number', min: 2, max: 40 }
  ],
  treasure: [
    { k: 'treasureCount', label: '보물 개수', type: 'number', min: 1, max: 30 },
    { k: 'order', label: '찾는 방식', type: 'select', opts: [['free', '자유 탐험 (아무 순서로)'], ['seq', '순서대로 찾기 (맞히면 다음 힌트)']] },
    { k: 'rotateStart', label: '순서대로 찾기: 시작 번호를 학생마다 다르게', type: 'check' },
    { k: 'unitName', label: '단원 이름 (다 찾으면 칭찬 화면에 나와요)', type: 'text', ph: '예: 3단원 물질의 상태' },
    { k: 'praise', label: '다 찾았을 때 칭찬 한마디', type: 'text', ph: '비워 두면 기본 칭찬이 나와요' },
    { k: 'seqScore', label: '순서대로 찾기에서도 점수·순위 보이기 (끄면 배운 내용과 완주만 보여요)', type: 'check' },
    { k: 'points', label: '맞히면 받는 점수', type: 'number', min: 1, max: 100 },
    { k: 'wrongWait', label: '틀리면 기다리는 시간(초)', type: 'number', min: 0, max: 60 }
  ],
  tag: [
    { k: 'tagMode', label: '대결 방식', type: 'select', opts: [['solo', '개인전 (조끼 없이, 여러 명)'], ['duel', '1대1 (조끼 없이)'], ['team', '팀전 (조끼 색으로 구분)']] },
    { k: 'teamA', label: '팀 A 조끼 색', type: 'select', opts: Object.entries(VEST_COLORS).map(([k, v]) => [k, v.name]) },
    { k: 'teamB', label: '팀 B 조끼 색', type: 'select', opts: Object.entries(VEST_COLORS).map(([k, v]) => [k, v.name]) },
    { k: 'kok', label: '콕 수 (한 번 누르면 1콕)', type: 'select', opts: [[5, '5콕'], [10, '10콕'], [20, '20콕'], [30, '30콕'], [0, '무제한']] },
    { k: 'recharges', label: '충전 횟수 (선생님께 와서 충전)', type: 'select', opts: [[0, '충전 없음'], [1, '1번'], [2, '2번'], [3, '3번'], [-1, '무제한']] },
    { k: 'rechargeBy', label: '충전 방법', type: 'select', opts: [['teacher', '선생님이 단추로 충전'], ['qr', '충전 QR을 찍어서 충전'], ['both', '둘 다 가능']] },
    { k: 'moveEvery', label: '이동 점수 (걸음 수로 어림한 거리)', type: 'select', opts: [[0, '쓰지 않기'], [5, '5m마다 1점'], [10, '10m마다 1점'], [20, '20m마다 1점']] },
    { k: 'moveMax', label: '이동 점수는 최대', type: 'select', opts: [[20, '20점까지'], [30, '30점까지'], [50, '50점까지'], [100, '100점까지'], [0, '제한 없음']] },
    { k: 'bonusMove', label: '움직이는 친구 맞히면 2배', type: 'check' },
    { k: 'bonusDist', label: '멀리 있는 친구 맞히면 보너스', type: 'check' },
    { k: 'noRepeat', label: '방금 맞힌 친구는 5초 쉬기', type: 'check' },
    { k: 'stillPenalty', label: '같은 자리에 오래 있으면 점수 절반', type: 'check' }
  ]
};

function renderSettings() {
  const s = room.settings;
  const groups = [['공통', SETTINGS_UI.common], [room.mode === 'treasure' ? '보물찾기' : '콕 대결', SETTINGS_UI[room.mode]]];
  $('#settingsForm').innerHTML = groups.map(([title, items]) => `<div class="card" style="display:flex; flex-direction:column; gap:12px"><h3>${title}</h3>${items.map(it => {
    const v = s[it.k];
    if (it.type === 'check') return `<label style="display:flex; align-items:center; font-weight:700; font-size:15px; gap:10px"><input type="checkbox" data-k="${it.k}" ${v ? 'checked' : ''} style="width:22px;height:22px;flex:none;margin:0"><span style="flex:1">${it.label}</span></label>`;
    if (it.type === 'select') return `<label class="field">${it.label}<select class="inp" data-k="${it.k}">${it.opts.map(([ov, ol]) => `<option value="${ov}" ${String(ov) === String(v) ? 'selected' : ''}>${ol}</option>`).join('')}</select></label>`;
    if (it.type === 'text') return `<label class="field">${it.label}<input class="inp" type="text" data-k="${it.k}" maxlength="80" value="${esc(v || '')}" placeholder="${esc(it.ph || '')}"></label>`;
    return `<label class="field">${it.label}<input class="inp" type="number" data-k="${it.k}" min="${it.min}" max="${it.max}" value="${v}"></label>`;
  }).join('')}</div>`).join('') + (room.mode === 'tag' ? `<div class="card" style="font-size:14px; line-height:1.6"><h3 style="margin-bottom:6px">점수 규칙</h3>화면에 친구(팀전은 상대 팀 조끼)가 보이면 과녁 동그라미가 떠요. 가운데 10점, 둘레 6점, 바깥 3점. 움직이는 친구는 2배, 멀리 있는 친구는 +2~4점. 콕을 다 쓰면 선생님께 와서 충전해요(충전 QR을 고르면 '충전 QR' 탭에서 인쇄하거나 화면에 띄워요). 이동 점수는 기기의 움직임 센서로 걸음을 세어 어림한 거리예요. 센서가 없는 기기(일부 노트북·태블릿)는 이동 점수가 쌓이지 않아요. 모두 콕과 충전을 다 쓰거나 시간이 끝나면 점수가 높은 쪽이 이겨요.</div>` : '');
}

$('#btnSaveSettings').onclick = async () => {
  const ch = {};
  $$('#settingsForm [data-k]').forEach(el => {
    const k = el.dataset.k;
    let v;
    if (el.type === 'checkbox') v = el.checked;
    else if (el.type === 'text') v = el.value.trim();
    else if (el.type === 'number') { v = Math.max(Number(el.min), Math.min(Number(el.max), Number(el.value) || 0)); }
    else v = isNaN(Number(el.value)) ? el.value : Number(el.value);
    ch['settings/' + k] = v;
  });
  if (ch['settings/teamA'] && ch['settings/teamA'] === ch['settings/teamB']) { toast('두 팀의 조끼 색을 다르게 골라 주세요.'); return; }
  await db.update('rooms/' + code, ch);
  toast('설정을 저장했어요.');
  const keep = room.mode === 'treasure' ? readQuizFromDom() : null;
  setTimeout(() => { renderSettings(); if (keep) renderQuiz(Object.assign({}, room.treasures || {}, keep)); }, 300);
};

// ---------- 문제 ----------
function blankQ() { return { type: 'choice', q: '', choices: ['', '', '', ''], answer: '1' }; }

function readQuizFromDom() {
  const out = {};
  $$('#quizList .treasure').forEach(tEl => {
    const n = tEl.dataset.n;
    const qs = [];
    $$('.q', tEl).forEach(qEl => {
      const type = $('[data-f=type]', qEl).value;
      const q = $('[data-f=q]', qEl).value.trim();
      const choices = $$('[data-f=choice]', qEl).map(i => i.value.trim());
      const answer = $('[data-f=answer]', qEl).value.trim();
      if (q) qs.push({ type, q, choices: type === 'choice' ? choices : null, answer });
    });
    const hint = $('[data-f=hint]', tEl).value.trim();
    const point = $('[data-f=point]', tEl).value.trim();
    if (qs.length || hint || point) out[n] = { questions: qs, hint, point };
  });
  return out;
}

function renderQuiz(data) {
  if (room.mode !== 'treasure') return;
  const tr = data || room.treasures || {};
  const total = room.settings.treasureCount;
  const seq = room.settings.order === 'seq';
  let html = '';
  for (let n = 1; n <= total; n++) {
    const t = tr[n] || {};
    const qs = list(t.questions);
    if (!qs.length) qs.push(blankQ());
    const nextNo = n % total + 1;
    html += `<div class="card treasure" data-n="${n}">
      <div class="row" style="justify-content:space-between"><h3>보물 ${n}번</h3><button class="btn small" data-addq="${n}">문제 더하기</button></div>
      ${qs.map((q, i) => qHtml(q, i)).join('')}
      <label class="field">맞히면 보여 줄 '오늘 배운 것' 한 줄<input class="inp" data-f="point" value="${esc(t.point || '')}" placeholder="예: 물은 100도에서 끓어요"></label>
      <label class="field">${seq ? `맞히면 보여 줄 다음 보물(${nextNo}번) 힌트` : '힌트 (순서대로 찾기에서 써요)'}<input class="inp" data-f="hint" value="${esc(t.hint || '')}" placeholder="예: 책이 가장 많이 모여 있는 곳"></label>
    </div>`;
  }
  $('#quizList').innerHTML = html;
  bindQuiz();
}

function qHtml(q, i) {
  const ch = q.choices ? list(q.choices) : ['', '', '', ''];
  while (ch.length < 4) ch.push('');
  return `<div class="q">
    <div class="row" style="justify-content:space-between"><b style="font-size:14px">문제 ${i + 1}</b>
      <div class="row" style="gap:6px"><select class="inp" data-f="type" style="width:auto; padding:6px 8px; font-size:14px">
        <option value="choice" ${q.type === 'choice' ? 'selected' : ''}>4지선다</option>
        <option value="ox" ${q.type === 'ox' ? 'selected' : ''}>O / X</option>
        <option value="short" ${q.type === 'short' ? 'selected' : ''}>단답형</option>
      </select><button class="btn small" data-delq style="min-height:34px">빼기</button></div></div>
    <textarea class="inp" data-f="q" rows="2" placeholder="문제를 적어 주세요">${esc(q.q || '')}</textarea>
    <div class="choices ${q.type === 'choice' ? '' : 'hidden'}">${ch.slice(0, 4).map((c, j) => `<input class="inp" data-f="choice" placeholder="${j + 1}번 보기" value="${esc(c)}">`).join('')}</div>
    <label class="field" style="font-size:13px">정답 ${q.type === 'choice' ? '(보기 번호 1~4)' : q.type === 'ox' ? '(O 또는 X)' : '(띄어쓰기는 무시하고 맞춰 봐요. 여러 답은 / 로 나눠요)'}
      <input class="inp" data-f="answer" value="${esc(q.answer || '')}" placeholder="${q.type === 'choice' ? '예: 2' : q.type === 'ox' ? 'O' : '예: 늘어난다 / 커진다'}"></label>
  </div>`;
}

function bindQuiz() {
  $$('[data-addq]').forEach(b => b.onclick = () => { const cur = readQuizFromDom(); const n = b.dataset.addq; cur[n] = cur[n] || { questions: [], hint: '' }; cur[n].questions.push(blankQ()); renderQuiz(cur); });
  $$('#quizList .q').forEach(qEl => {
    $('[data-f=type]', qEl).onchange = () => { const cur = readQuizFromDom(); keepEmpty(cur, qEl); renderQuiz(cur); };
    $('[data-delq]', qEl).onclick = () => { qEl.querySelector('[data-f=q]').value = ''; const cur = readQuizFromDom(); renderQuiz(cur); };
  });
}
// 종류만 바꾼 빈 문제도 남기기
function keepEmpty(cur, qEl) {
  const tEl = qEl.closest('.treasure'); const n = tEl.dataset.n;
  const idx = $$('.q', tEl).indexOf(qEl);
  const type = $('[data-f=type]', qEl).value;
  cur[n] = cur[n] || { questions: [], hint: $('[data-f=hint]', tEl).value, point: $('[data-f=point]', tEl).value };
  if (!$('[data-f=q]', qEl).value.trim()) cur[n].questions.splice(Math.min(idx, cur[n].questions.length), 0, Object.assign(blankQ(), { type, answer: type === 'ox' ? 'O' : type === 'short' ? '' : '1' }));
  else cur[n].questions[idx].type = type;
}

function validate(tr) {
  for (const [n, t] of Object.entries(tr)) for (const [i, q] of t.questions.entries()) {
    if (q.type === 'choice') {
      if (!/^[1-4]$/.test(q.answer)) return `보물 ${n}번 문제 ${i + 1}: 정답은 1~4 중 하나로 적어 주세요.`;
      if (!q.choices[Number(q.answer) - 1]) return `보물 ${n}번 문제 ${i + 1}: 정답 번호의 보기가 비어 있어요.`;
    } else if (q.type === 'ox') { q.answer = q.answer.toUpperCase(); if (!/^[OX]$/.test(q.answer)) return `보물 ${n}번 문제 ${i + 1}: 정답은 O 또는 X로 적어 주세요.`; }
    else if (!q.answer) return `보물 ${n}번 문제 ${i + 1}: 정답을 적어 주세요.`;
  }
  return null;
}

$('#btnSaveQuiz').onclick = async () => {
  const tr = readQuizFromDom();
  const err = validate(tr);
  if (err) { toast(err, 3500); return; }
  await db.set('rooms/' + code + '/treasures', tr);
  toast('문제를 저장했어요.');
};

// ---------- 엑셀에서 붙여 넣기 ----------
function parseTsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  const t = String(text || '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += ch;
    } else if (ch === '"' && cell === '') q = true;
    else if (ch === '\t') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.map(r => r.map(c => c.trim())).filter(r => r.some(c => c));
}
function kindOf(raw, choices, ans) {
  const k = raw.replace(/\s/g, '').toLowerCase();
  if (/^(4지|4지선다|사지선다|객관식|선다|choice|보기)/.test(k)) return 'choice';
  if (/^(ox|o\/x|o·x|오엑스|참거짓)/.test(k)) return 'ox';
  if (/^(단답|단답형|주관식|short|서술)/.test(k)) return 'short';
  if (choices.some(Boolean)) return 'choice';
  if (/^[ox○×xX]$/i.test(ans)) return 'ox';
  return 'short';
}
function oxOf(a) {
  const v = a.replace(/\s/g, '').toUpperCase();
  if (/^(O|○|◯|맞다|맞음|참|TRUE|예)$/.test(v)) return 'O';
  if (/^(X|×|✕|틀리다|틀림|거짓|FALSE|아니오)$/.test(v)) return 'X';
  return null;
}
function parsePasted(text) {
  const rows = parseTsv(text);
  const out = {}, errs = [];
  rows.forEach((r, i) => {
    const n = parseInt(String(r[0]).replace(/[^0-9]/g, ''), 10);
    if (!n) { if (i > 0 || !/보물|번호/.test(r[0])) errs.push(`${i + 1}째 줄: 보물 번호가 없어서 건너뛰었어요.`); return; }
    if (n > 40) { errs.push(`${i + 1}째 줄: 보물 번호는 40까지예요.`); return; }
    const [, kind = '', q = '', c1 = '', c2 = '', c3 = '', c4 = '', ans = '', hint = '', point = ''] = r;
    const t = out[n] || (out[n] = { questions: [], hint: '', point: '' });
    if (hint) t.hint = hint;
    if (point) t.point = point;
    if (!q) { if (!hint && !point) errs.push(`${i + 1}째 줄: 문제가 비어 있어요.`); return; }
    const choices = [c1, c2, c3, c4];
    const type = kindOf(kind, choices, ans);
    let answer = ans;
    if (type === 'choice') {
      const num = parseInt(ans, 10);
      if (num >= 1 && num <= 4 && choices[num - 1]) answer = String(num);
      else { const k = choices.findIndex(c => c && normAnswer(c) === normAnswer(ans)); if (k < 0) { errs.push(`${i + 1}째 줄 (보물 ${n}번): 정답을 보기 번호 1~4로 적어 주세요.`); return; } answer = String(k + 1); }
      if (choices.filter(Boolean).length < 2) { errs.push(`${i + 1}째 줄 (보물 ${n}번): 보기를 2개 이상 적어 주세요.`); return; }
    } else if (type === 'ox') {
      answer = oxOf(ans); if (!answer) { errs.push(`${i + 1}째 줄 (보물 ${n}번): O/X 문제의 정답은 O 또는 X로 적어 주세요.`); return; }
    } else if (!ans) { errs.push(`${i + 1}째 줄 (보물 ${n}번): 정답이 비어 있어요.`); return; }
    t.questions.push({ type, q, choices: type === 'choice' ? choices : null, answer });
  });
  return { data: out, errs };
}
const KIND_NAME = { choice: '4지선다', ox: 'O/X', short: '단답' };
let pasted = null;
function refreshPaste() {
  const { data, errs } = parsePasted($('#pasteText').value);
  const ns = Object.keys(data).map(Number).sort((a, b) => a - b);
  const qn = ns.reduce((a, n) => a + data[n].questions.length, 0);
  pasted = qn || ns.some(n => data[n].hint || data[n].point) ? data : null;
  let h = '';
  if (ns.length) {
    h += `<b style="color:var(--ink)">문제 ${qn}개 · 보물 ${ns.length}곳</b><ul style="margin:6px 0; padding-left:18px">`;
    for (const n of ns) h += `<li>보물 ${n}번: ${data[n].questions.map(q => `${esc(q.q)} <span style="opacity:.7">(${KIND_NAME[q.type]} · 정답 ${esc(q.answer)})</span>`).join(' / ') || '(문제 없음)'}${data[n].point ? ` — 배운 것: ${esc(data[n].point)}` : ''}${data[n].hint ? ` — 힌트: ${esc(data[n].hint)}` : ''}</li>`;
    h += '</ul>';
  }
  if (errs.length) h += `<div style="color:#c0392b; font-weight:700">${errs.map(esc).join('<br>')}</div>`;
  $('#pastePreview').innerHTML = h;
  $('#btnPasteApply').disabled = !pasted;
}
$('#btnPaste').onclick = () => { $('#pasteText').value = ''; refreshPaste(); $('#pasteModal').classList.remove('hidden'); setTimeout(() => $('#pasteText').focus(), 50); };
$('#pasteText').addEventListener('input', refreshPaste);
$('#btnPasteCancel').onclick = () => $('#pasteModal').classList.add('hidden');
$('#pasteModal').addEventListener('click', e => { if (e.target.id === 'pasteModal') $('#pasteModal').classList.add('hidden'); });
$('#btnPasteApply').onclick = async () => {
  if (!pasted) return;
  const how = ($$('input[name=pasteHow]').find(r => r.checked) || {}).value;
  const cur = how === 'replace' ? {} : readQuizFromDom();
  for (const [n, t] of Object.entries(pasted)) {
    const c = cur[n] || { questions: [], hint: '' };
    c.questions = list(c.questions).concat(t.questions);
    if (t.hint) c.hint = t.hint;
    if (t.point) c.point = t.point;
    cur[n] = c;
  }
  const maxN = Math.max(...Object.keys(cur).map(Number), 0);
  try {
    if (maxN > room.settings.treasureCount) await db.update('rooms/' + code + '/settings', { treasureCount: maxN });
    await db.set('rooms/' + code + '/treasures', cur);
  } catch (e) { toast('저장하지 못했어요: ' + (e.message || e), 4000); return; }
  room.treasures = cur;
  if (maxN > room.settings.treasureCount) room.settings.treasureCount = maxN;
  renderQuiz(cur);
  $('#pasteModal').classList.add('hidden');
  toast(`문제를 넣고 저장했어요.${maxN > 0 ? ` (보물 ${maxN}번까지)` : ''}`, 3000);
};

async function loadSets() {
  const sets = await db.get('sets/' + me.uid) || {};
  $('#setSelect').innerHTML = '<option value="">저장한 세트 불러오기</option>' + Object.entries(sets).sort((a, b) => (b[1].savedAt || 0) - (a[1].savedAt || 0)).map(([id, s]) => `<option value="${esc(id)}">${esc(s.title)} (보물 ${Object.keys(s.treasures || {}).length}개)</option>`).join('');
}
$('#btnSaveSet').onclick = async () => {
  const tr = readQuizFromDom();
  const err = validate(tr); if (err) { toast(err, 3500); return; }
  if (!Object.keys(tr).length) { toast('저장할 문제가 없어요.'); return; }
  const title = prompt('세트 이름을 적어 주세요', room.title || '문제 세트');
  if (!title) return;
  const id = 's' + Date.now();
  await db.set('sets/' + me.uid + '/' + id, { title: title.slice(0, 40), treasures: tr, savedAt: Date.now() });
  toast('세트로 저장했어요.');
  loadSets();
};
$('#btnLoadSet').onclick = async () => {
  const id = $('#setSelect').value; if (!id) return;
  const s = await db.get('sets/' + me.uid + '/' + id); if (!s) return;
  const n = Object.keys(s.treasures || {}).map(Number);
  const maxN = n.length ? Math.max(...n) : 0;
  if (maxN > room.settings.treasureCount) await db.update('rooms/' + code, { 'settings/treasureCount': maxN });
  renderQuiz(s.treasures || {});
  toast('불러왔어요. 문제 저장을 눌러야 이 방에 들어가요.', 3000);
};

boot();
