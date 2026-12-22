// 콕콕! 설치 도우미 — 선생님이 자기 파이어베이스를 만들어 연결해요.
import { encodeConn, defaultDbUrl } from './config.js';
import { RTDB_RULES } from './rules-template.js';
import { $, toast } from './common.js';

const KEYS = ['apiKey', 'authDomain', 'databaseURL', 'projectId', 'storageBucket', 'messagingSenderId', 'appId'];

export function parseConfig(text) {
  const t = String(text || '');
  const out = {};
  for (const k of KEYS) {
    const m = t.match(new RegExp(k + '\\s*["\']?\\s*:\\s*["\']([^"\']+)["\']'));
    if (m) out[k] = m[1].trim();
  }
  if (!out.apiKey || !out.projectId || !out.appId) return null;
  if (!out.databaseURL) {
    const u = t.match(/https:\/\/[a-z0-9-]+\.(?:[a-z0-9-]+\.)?firebase(?:io\.com|database\.app)/i);
    out.databaseURL = u ? u[0] : defaultDbUrl(out.projectId);
  }
  return out;
}

const base = location.origin + location.pathname.replace(/setup\.html$/, '');
$('#domainTxt').textContent = location.host || 'musicalpe.github.io';

let cfg = null;
function refresh() {
  const raw = $('#cfgText').value;
  cfg = parseConfig(raw);
  const msg = $('#cfgMsg');
  if (!raw.trim()) { msg.textContent = '붙여 넣으면 바로 확인해요.'; msg.className = 'msg muted'; }
  else if (cfg) { msg.textContent = `확인했어요: 프로젝트 ${cfg.projectId}`; msg.className = 'msg ok'; }
  else { msg.textContent = 'apiKey, projectId, appId가 모두 들어 있는지 확인해 주세요.'; msg.className = 'msg err'; }
  const email = $('#emailIn').value.trim().toLowerCase();
  const okEmail = /^[^\s@']+@[^\s@']+\.[^\s@']+$/.test(email);
  $('#rules').value = okEmail ? RTDB_RULES.replaceAll('__EMAIL__', email) : '';
  $('#goBtn').disabled = !(cfg && okEmail);
  if (cfg) { $('#myUrl').textContent = base + 'teacher.html?c=' + encodeConn(cfg); $('#doneBox').classList.remove('hidden'); }
  else $('#doneBox').classList.add('hidden');
}
$('#cfgText').addEventListener('input', refresh);
$('#emailIn').addEventListener('input', refresh);
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-copy]'); if (!b) return;
  const el = $('#' + b.dataset.copy);
  const t = el.value !== undefined ? el.value : el.textContent;
  if (!t) { toast('먼저 위 칸을 채워 주세요'); return; }
  try { await navigator.clipboard.writeText(t); toast('복사했어요'); } catch (x) { if (el.select) el.select(); toast('길게 눌러 복사해 주세요'); }
});
$('#goBtn').onclick = () => { if (cfg) location.href = base + 'teacher.html?c=' + encodeConn(cfg); };
