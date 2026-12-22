import { CONN, IS_DEMO_FORCED } from './config.js';
// 콕콕! 공통 도우미

export const GEMS = ['diamond', 'square', 'drop', 'heart', 'hexagon', 'round'];
export const QR_PREFIX = 'KOKKOK:T:';
export const QR_CHARGE = 'KOKKOK:CHARGE';   // 선생님 옆에 두는 충전 코드
export const STEP_M = 0.55;                  // 초등학생 한 걸음 어림 길이(m)

// 조끼 색 (팀전) — 이름, 화면 색, 색상각(hue)
export const VEST_COLORS = {
  yellow: { name: '노랑', css: '#FFE14D', hue: 55 },
  orange: { name: '주황', css: '#FF8A3D', hue: 25 },
  green:  { name: '초록', css: '#3DDC6E', hue: 130 },
  blue:   { name: '파랑', css: '#4DA3FF', hue: 210 },
  pink:   { name: '분홍', css: '#FF6FB0', hue: 330 },
  purple: { name: '보라', css: '#A57BFF', hue: 265 }
};

export function list(v) {
  if (!v) return [];
  return Array.isArray(v) ? v.filter(x => x != null) : Object.keys(v).sort((a, b) => Number(a) - Number(b)).map(k => v[k]).filter(x => x != null);
}
export function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export function $(sel, root) { return (root || document).querySelector(sel); }
export function $$(sel, root) { return Array.from((root || document).querySelectorAll(sel)); }

let toastTimer = null;
export function toast(msg, ms) {
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite'); document.body.appendChild(el); }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms || 2200);
}

export function roomCode() { return String(Math.floor(1000 + Math.random() * 9000)); }

// QR 그림(SVG 문자열). window.qrcode 필요
export function qrSvg(text, cell, margin) {
  const qr = window.qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: cell || 6, margin: margin == null ? 2 : margin, scalable: true });
}

export function joinUrl(code) {
  const u = new URL('index.html', location.href);
  u.search = '?r=' + code + (IS_DEMO_FORCED ? '&demo=1' : CONN ? '&c=' + CONN : '');
  return u.toString();
}

export function normAnswer(s) { return String(s || '').replace(/\s+/g, '').toLowerCase(); }

export function shuffle(a) { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }

export function fmtTime(ms) {
  if (ms < 0) ms = 0;
  const s = Math.ceil(ms / 1000);
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}

// 기본 설정값
export function defaultSettings() {
  return {
    treasureCount: 10,
    order: 'free',          // free | seq
    rotateStart: true,
    wrongWait: 10,          // 초
    points: 20,
    kok: 10,                // 0 = 무제한
    recharges: 2,           // -1 = 무제한
    minutes: 5,             // 0 = 시간 제한 없음
    unitName: '', praise: '', seqScore: false,
    tagMode: 'solo',        // duel | team | solo
    teamA: 'blue',
    teamB: 'orange',
    bonusMove: true,
    bonusDist: true,
    noRepeat: true,
    stillPenalty: true,
    rechargeBy: 'teacher',  // teacher | qr | both
    moveEvery: 0,           // 이동 점수: 몇 m마다 1점 (0 = 끔)
    moveMax: 30,            // 이동 점수 최대 (0 = 제한 없음)
    seats: 24
  };
}
