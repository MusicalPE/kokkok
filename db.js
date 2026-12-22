// 콕콕! 저장 도우미
// 파이어베이스(실시간 데이터베이스)와 시험판(브라우저 저장소)을 같은 방식으로 쓰게 해 준다.
import { firebaseConfig } from './config.js';
import { demoSeed } from './demo-seed.js';

const FB_VER = '10.12.2';
export const DEMO = !firebaseConfig.apiKey;

let fb = null;          // 파이어베이스 모듈 묶음
let fbDb = null;
let fbAuth = null;

// ---------- 공통 도우미 ----------
function splitPath(p) { return String(p).split('/').filter(Boolean); }
function getAt(obj, parts) {
  let cur = obj;
  for (const k of parts) { if (cur == null || typeof cur !== 'object') return null; cur = cur[k]; }
  return cur === undefined ? null : cur;
}
function clone(v) { return v == null ? null : JSON.parse(JSON.stringify(v)); }
function clean(v) {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'object') return v;
  const out = Array.isArray(v) ? {} : {};
  let any = false;
  for (const [k, val] of Object.entries(v)) { const c = clean(val); if (c !== null) { out[k] = c; any = true; } }
  return any ? out : null;
}

// ---------- 시험판 저장소 ----------
const DEMO_KEY = 'kokkok-demo-db';
const chan = (typeof BroadcastChannel !== 'undefined') ? new BroadcastChannel('kokkok-demo') : null;
const demoWatchers = new Set();
// 처음 열면 지어낸 방과 문제를 채워 두어요.
function demoLoad() {
  let raw = null;
  try { raw = localStorage.getItem(DEMO_KEY); } catch (e) { raw = null; }
  if (!raw) { const t = demoSeed(); try { localStorage.setItem(DEMO_KEY, JSON.stringify(t)); } catch (e) {} return t; }
  try { return JSON.parse(raw) || {}; } catch (e) { return {}; }
}
export function resetDemo() { try { localStorage.setItem(DEMO_KEY, JSON.stringify(demoSeed())); } catch (e) {} demoNotify(); }
function demoSave(tree) { try { localStorage.setItem(DEMO_KEY, JSON.stringify(tree)); } catch (e) {} }
function demoNotify() { demoWatchers.forEach(w => w()); if (chan) chan.postMessage('changed'); }
if (chan) chan.onmessage = () => demoWatchers.forEach(w => w());
window.addEventListener('storage', e => { if (e.key === DEMO_KEY) demoWatchers.forEach(w => w()); });
function demoSetAt(tree, parts, value) {
  if (!parts.length) return clean(value) || {};
  let cur = tree;
  for (let i = 0; i < parts.length - 1; i++) {
    if (cur[parts[i]] == null || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
    cur = cur[parts[i]];
  }
  const last = parts[parts.length - 1];
  const c = clean(clone(value));
  if (c === null) delete cur[last]; else cur[last] = c;
  return tree;
}

// ---------- 시작 ----------
let readyPromise = null;
export function ready() {
  if (readyPromise) return readyPromise;
  readyPromise = (async () => {
    if (DEMO) return;
    const base = `https://www.gstatic.com/firebasejs/${FB_VER}/`;
    const [app, auth, database] = await Promise.all([
      import(base + 'firebase-app.js'),
      import(base + 'firebase-auth.js'),
      import(base + 'firebase-database.js')
    ]);
    fb = { ...app, ...auth, ...database };
    const a = fb.initializeApp(firebaseConfig);
    fbAuth = fb.getAuth(a);
    fbDb = fb.getDatabase(a);
  })();
  return readyPromise;
}

// ---------- 로그인 ----------
export async function currentUser() {
  await ready();
  if (DEMO) {
    const u = JSON.parse(sessionStorage.getItem('kokkok-demo-user') || 'null');
    return u;
  }
  return new Promise(res => { const off = fb.onAuthStateChanged(fbAuth, u => { off(); res(u ? { uid: u.uid, name: u.displayName || '', email: u.email || '', anon: u.isAnonymous } : null); }); });
}
export async function signInTeacher() {
  await ready();
  if (DEMO) {
    const u = { uid: 'demo-teacher', name: '시험 선생님', email: 'demo@example.com', anon: false };
    sessionStorage.setItem('kokkok-demo-user', JSON.stringify(u));
    return u;
  }
  const r = await fb.signInWithPopup(fbAuth, new fb.GoogleAuthProvider());
  return { uid: r.user.uid, name: r.user.displayName || '', email: r.user.email || '', anon: false };
}
export async function signInStudent() {
  await ready();
  if (DEMO) {
    let u = JSON.parse(sessionStorage.getItem('kokkok-demo-user') || 'null');
    if (!u) { u = { uid: 'demo-s-' + Math.random().toString(36).slice(2, 9), name: '', anon: true }; sessionStorage.setItem('kokkok-demo-user', JSON.stringify(u)); }
    return u;
  }
  const cur = fbAuth.currentUser;
  if (cur) return { uid: cur.uid, anon: cur.isAnonymous };
  const r = await fb.signInAnonymously(fbAuth);
  return { uid: r.user.uid, anon: true };
}
export async function signOut() {
  await ready();
  if (DEMO) { sessionStorage.removeItem('kokkok-demo-user'); return; }
  await fb.signOut(fbAuth);
}

// ---------- 읽기·쓰기 ----------
export async function get(path) {
  await ready();
  if (DEMO) return clone(getAt(demoLoad(), splitPath(path)));
  const s = await fb.get(fb.ref(fbDb, path));
  return s.exists() ? s.val() : null;
}
export async function set(path, value) {
  await ready();
  if (DEMO) { demoSave(demoSetAt(demoLoad(), splitPath(path), value)); demoNotify(); return; }
  await fb.set(fb.ref(fbDb, path), value);
}
// 여러 곳을 한 번에: { 'a/b': 1, 'c': null }
export async function update(path, changes) {
  await ready();
  if (DEMO) {
    let tree = demoLoad();
    const base = splitPath(path);
    for (const [k, v] of Object.entries(changes)) tree = demoSetAt(tree, base.concat(splitPath(k)), v);
    demoSave(tree); demoNotify(); return;
  }
  await fb.update(fb.ref(fbDb, path), changes);
}
export async function remove(path) { return set(path, null); }

// 비어 있을 때만 차지하기 (번호 고르기 등). 성공하면 true
export async function claim(path, value, isMine) {
  await ready();
  if (DEMO) {
    const tree = demoLoad();
    const cur = getAt(tree, splitPath(path));
    if (cur && !(isMine && isMine(cur))) return false;
    demoSave(demoSetAt(tree, splitPath(path), Object.assign({}, cur || {}, value))); demoNotify(); return true;
  }
  const r = await fb.runTransaction(fb.ref(fbDb, path), cur => {
    if (cur && !(isMine && isMine(cur))) return; // 그대로 두고 실패
    return Object.assign({}, cur || {}, value);
  });
  return r.committed;
}

// 숫자 더하기 (점수 등)
export async function add(path, delta) {
  await ready();
  if (DEMO) {
    const tree = demoLoad(); const parts = splitPath(path);
    const v = (Number(getAt(tree, parts)) || 0) + delta;
    demoSave(demoSetAt(tree, parts, v)); demoNotify(); return v;
  }
  const r = await fb.runTransaction(fb.ref(fbDb, path), cur => (Number(cur) || 0) + delta);
  return r.snapshot.val();
}

// 바뀔 때마다 알려 주기. 끄는 함수를 돌려준다.
export function watch(path, cb) {
  let off = () => {};
  let stopped = false;
  ready().then(() => {
    if (stopped) return;
    if (DEMO) {
      let last = '__none__';
      const fire = () => {
        const v = getAt(demoLoad(), splitPath(path));
        const s = JSON.stringify(v);
        if (s !== last) { last = s; cb(clone(v)); }
      };
      demoWatchers.add(fire); fire();
      off = () => demoWatchers.delete(fire);
    } else {
      off = fb.onValue(fb.ref(fbDb, path), s => cb(s.exists() ? s.val() : null));
    }
  });
  return () => { stopped = true; off(); };
}

export function serverNow() { return Date.now(); }
