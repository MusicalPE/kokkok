// 콕콕! 설정 파일
// 선생님마다 자기 파이어베이스를 연결해서 써요. (setup.html 설치 도우미)
// 연결된 주소(?c=...)로 들어오면 그 선생님의 파이어베이스로 연결하고, 이 기기에 기억해 둬요.
// 아무 연결도 없고 아래 기본값도 비어 있으면 '시험판'으로 돌아가요. (한 브라우저 안에서만 저장, 탭끼리 연결)

// 만든 사람(음악적체육인)의 기본 파이어베이스 — 연결 주소(?c=) 없이 들어오면 여기로 연결돼요.
const DEFAULT_CONFIG = {
  apiKey: "AIzaSyCxkIWMub5lctc0oiCBIXknx_Lj_LrnZMs",
  authDomain: "kokkok-pe.firebaseapp.com",
  databaseURL: "https://kokkok-pe-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "kokkok-pe",
  storageBucket: "kokkok-pe.firebasestorage.app",
  messagingSenderId: "1083139401660",
  appId: "1:1083139401660:web:b73efbd78a67484a61adb9"
};

export const APP_VERSION = "1.3.0";
const CONN_KEY = 'kokkok-conn';

function b64e(s) { return btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function b64d(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return decodeURIComponent(escape(atob(s))); }

// 실시간 데이터베이스 위치를 미국(기본)으로 만들면 주소가 이렇게 정해져요.
export function defaultDbUrl(projectId) { return 'https://' + projectId + '-default-rtdb.firebaseio.com'; }

// 파이어베이스 설정값 → 주소에 붙일 짧은 글자
export function encodeConn(f) {
  const o = { k: f.apiKey, p: f.projectId, a: f.appId };
  if (f.databaseURL && f.databaseURL !== defaultDbUrl(f.projectId)) o.u = f.databaseURL;
  if (f.authDomain && f.authDomain !== f.projectId + '.firebaseapp.com') o.d = f.authDomain;
  return b64e(JSON.stringify(o));
}
export function decodeConn(s) {
  try {
    const j = JSON.parse(b64d(String(s)));
    if (!j.k || !j.p || !j.a) return null;
    return {
      apiKey: j.k, projectId: j.p, appId: j.a, databaseURL: j.u || defaultDbUrl(j.p),
      authDomain: j.d || j.p + '.firebaseapp.com',
      storageBucket: j.p + '.firebasestorage.app',
      messagingSenderId: String(j.a).split(':')[1] || ''
    };
  } catch (e) { return null; }
}

let conn = '', cfg = null;
export const DEFAULT_PROJECT = DEFAULT_CONFIG.projectId;
try {
  const q = new URLSearchParams(location.search);
  const c = q.get('c');
  if (q.has('demo')) { cfg = null; }
  else {
    if (c) { cfg = decodeConn(c); if (cfg) { conn = c; try { localStorage.setItem(CONN_KEY, c); } catch (e) {} } }
    if (!cfg) { let s = null; try { s = localStorage.getItem(CONN_KEY); } catch (e) {} if (s) { cfg = decodeConn(s); if (cfg) conn = s; } }
  }
} catch (e) {}

const DEMO_FORCED = (() => { try { return new URLSearchParams(location.search).has('demo'); } catch (e) { return false; } })();
const base = DEMO_FORCED ? { apiKey: '' } : (cfg || DEFAULT_CONFIG);
if (base.apiKey && !base.databaseURL) base.databaseURL = defaultDbUrl(base.projectId);
export const firebaseConfig = base;
export const CONN = cfg ? conn : '';
export const IS_DEMO_FORCED = DEMO_FORCED;
export function disconnect() { try { localStorage.removeItem(CONN_KEY); } catch (e) {} }
