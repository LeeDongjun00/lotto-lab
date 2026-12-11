import { readDrawScreenshot } from './draw-screenshot.js';
import { validateDraw, validNumberSet, getFrequency, pickNumbers, ballColor } from './lib.js';
import { mountSpots } from './spots.js';
import { LotteryMachine } from './machine.js';

const $ = selector => document.querySelector(selector);
const icons = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  sparkles: '<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Z"/><path d="m20 2 .7 1.3L22 4l-1.3.7L20 6l-.7-1.3L18 4l1.3-.7Z"/>',
  archive: '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v12h14V8M9 12h6"/>',
  chart: '<path d="M4 3v17h17M9 15V9m5 6V5m5 10v-4"/>',
  map: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  bookmark: '<path d="M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4V4Z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  sound: '<path d="m11 4-6 5H2v6h3l6 5V4Zm4 4a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 8V3H3v12h5"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',
  edit: '<path d="m16 3 5 5-12 12-6 1 1-6L16 3Zm-3 3 5 5"/>',
};
const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.sparkles}</svg>`;
document.querySelectorAll('[data-icon]').forEach(el => el.innerHTML = icon(el.dataset.icon));

function readStore(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } }
function persist(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { toast('저장 공간에 접근할 수 없어요. 브라우저 설정을 확인해 주세요.'); return false; } }
let customDraws = readStore('lucky-custom-v1', []);
if (!Array.isArray(customDraws)) customDraws = [];
customDraws = customDraws.filter(d => !validateDraw(d));
let saved = readStore('lucky-saved-v1', []);
if (!Array.isArray(saved)) saved = [];
saved = saved.filter(s => s && typeof s.id === 'string' && typeof s.created === 'string' && Number.isFinite(Date.parse(s.created)) && ['random', 'hot', 'cold', 'manual'].includes(s.mode) && Array.isArray(s.numbers) && validNumberSet(s.numbers, s.numbers.length));
let loyalNumbers = readStore('lucky-loyal-v1', null);
loyalNumbers = validNumberSet(loyalNumbers) ? [...loyalNumbers].sort((a,b) => a-b) : null;
let baseDraws = [], draws = [], machine, page = 'draw', mode = 'random', drawing = false, selected = [], drawController;
let drawCount = 6, selectionMethod = 'auto', manualPool = [], manualChosen = new Set();
let soundEnabled = false, audioContext, historyQuery = '', historyLimit = 20, statsRange = 'all', statsSort = 'hot';
let toastTimer;
const modeNames = { random: '완전 랜덤', hot: '많이 나온 번호', cold: '숨은 행운 번호', manual: '내가 직접 고른 번호' };
const escapeHTML = value => String(value).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const cloverLeaf = 'M16 15C13 12 8.2 9.4 8.2 5.9c0-3.7 4.6-4.8 7.8-1.8 3-3 7.8-1.9 7.8 1.8 0 3.5-4.7 6.3-7.8 9.1Z';
const cloverStamp = `<svg viewBox="-3 -3 38 38" aria-hidden="true" focusable="false">${[0,90,180,270].map(angle => `<path d="${cloverLeaf}" transform="rotate(${angle} 16 16)"/>`).join('')}</svg>`;
const ball = (n, extra = '') => `<span class="ball ${ballColor(n)} ${extra}"><span class="ball-number">${n}</span></span>`;
const fmt = n => n.toLocaleString('ko-KR');
const formatDate = date => date.slice(0, 10).replaceAll('-', '.');
const latest = () => draws[0];
function mergeDraws() {
  const map = new Map(baseDraws.map(d => [d.drawNo, d]));
  customDraws.forEach(d => { if (!map.has(d.drawNo)) map.set(d.drawNo, d); });
  draws = [...map.values()].sort((a,b) => b.drawNo - a.drawNo);
}
function toast(message) { $('#toast').textContent = message; $('#toast').classList.add('visible'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').classList.remove('visible'), 3200); }
function updateCount() { $('#saved-count').textContent = saved.length; }

function renderLoyalBanner(celebrate = false) {
  const banner = $('#loyal-banner');
  banner.classList.toggle('is-registered', Boolean(loyalNumbers));
  banner.innerHTML = loyalNumbers
    ? `<button class="loyal-control" data-action="loyal-open" aria-label="한결같은 행운의 번호 수정"><span class="loyal-top"><span><span class="loyal-star">✦</span> 한결같은 행운의 번호</span><span class="loyal-edit">${icon('edit')} 수정</span></span><span class="loyal-bottom"><span class="loyal-balls" aria-label="${loyalNumbers.join(', ')}">${loyalNumbers.map(n => ball(n)).join('')}</span></span></button>`
    : `<button class="loyal-control loyal-invitation" data-action="loyal-open" aria-label="한결같은 행운의 번호 등록"><span class="loyal-invitation-symbol">✦</span><span><b>한결같은 행운의 번호</b><small>오래 함께할 여섯 숫자를 담아두세요.</small></span><span class="loyal-register">${icon('plus')} 등록</span></button>`;
  if (celebrate) {
    banner.classList.remove('loyal-celebrate');
    requestAnimationFrame(() => banner.classList.add('loyal-celebrate'));
  }
}

function loyalFormNumbers() {
  return Array.from({ length: 6 }, (_, i) => Number($('#loyal-form').elements[`pick${i+1}`].value));
}

function updateLoyalPreview() {
  $('#loyal-preview').innerHTML = loyalFormNumbers().map(n => Number.isInteger(n) && n >= 1 && n <= 45 ? ball(n) : '<span class="ball empty">·</span>').join('');
}

function openLoyalDialog() {
  $('#loyal-form').reset();
  $('#loyal-error').textContent = '';
  $('#loyal-clear').hidden = !loyalNumbers;
  const initial = loyalNumbers || (selected.length === 6 ? selected : []);
  initial.forEach((n,i) => { $('#loyal-form').elements[`pick${i+1}`].value = n; });
  updateLoyalPreview();
  $('#loyal-dialog').showModal();
}

function drawCard() {
  return `<section class="draw-card">
    <div class="draw-card-top"><h1>행운의 번호를 골라보세요</h1><button class="sound-button ${soundEnabled ? 'enabled' : ''}" data-action="sound" aria-pressed="${soundEnabled}" aria-label="추첨 효과음 ${soundEnabled ? '끄기' : '켜기'}">${icon('sound')}<span>${soundEnabled ? 'ON' : 'OFF'}</span></button></div>
    <div class="draw-content"><div class="draw-intro">
      <div class="draw-mode" role="group" aria-label="번호 추첨 방식" ${selectionMethod === 'manual' ? 'hidden' : ''}><button data-mode="random" class="${mode === 'random' ? 'active' : ''}">완전 랜덤</button><button data-mode="hot" class="${mode === 'hot' ? 'active' : ''}">많이 나온 번호</button><button data-mode="cold" class="${mode === 'cold' ? 'active' : ''}">숨은 행운</button></div>
      <div class="draw-tip"><span>✧</span><span id="mode-tip">${modeTip()}</span></div>
    </div><div class="machine-wrap"><span class="machine-spark spark-one">✦</span><span class="machine-spark spark-two">✳</span><span class="machine-spark spark-three">✧</span><canvas id="machine" role="img" aria-label="45개의 컬러 공이 담긴 유리 로또 추첨기"></canvas></div></div>
    <section id="manual-stage" class="manual-stage" aria-label="직접 고를 45개의 공" hidden></section>
    <div class="draw-console"><div class="number-slots" id="number-slots" aria-live="polite" aria-label="추첨된 번호">${Array.from({ length: drawCount }, () => '<span class="ball empty">?</span>').join('')}</div><button id="draw-button" class="primary-button" data-action="draw">${icon('sparkles')} ${drawButtonLabel()}</button><div class="draw-status" id="draw-status">${drawCount}개의 행운을 기다리고 있어요.</div><div id="result-actions" class="result-actions" hidden><button data-action="save">${icon('bookmark')} 이 행운 저장하기</button><button data-action="copy">${icon('copy')} 번호 복사</button></div></div>
    <div class="draw-settings"><div class="draw-count-row"><label for="draw-count">뽑을 공</label><div class="count-stepper"><button data-count-step="-1" aria-label="공 개수 1개 줄이기">−</button><input id="draw-count" type="number" min="1" max="6" step="1" inputmode="numeric" aria-label="뽑을 공 개수" value="${drawCount}"><button data-count-step="1" aria-label="공 개수 1개 늘리기">+</button></div><span>개</span></div>
      <div class="draw-method" role="group" aria-label="공을 고르는 방법"><button data-method="auto" class="${selectionMethod === 'auto' ? 'active' : ''}" aria-pressed="${selectionMethod === 'auto'}">자동</button><button data-method="quick" class="${selectionMethod === 'quick' ? 'active' : ''}" aria-pressed="${selectionMethod === 'quick'}">빠른 자동</button><button data-method="manual" class="${selectionMethod === 'manual' ? 'active' : ''}" aria-pressed="${selectionMethod === 'manual'}">수동</button></div>
    </div>
  </section>`;
}
function drawButtonLabel() { return selectionMethod === 'manual' ? '공을 섞고 직접 고르기' : `행운번호 ${drawCount}개 뽑기`; }
window.onLuckyLabMotion = (x, y, z, dt) => machine?.applyShake(x, y, z, dt);

function modeTip() { return selectionMethod === 'manual' ? '45개의 공을 섞은 뒤, 내가 누른 공의 번호만 공개돼요.' : mode === 'hot' ? '자주 등장한 숫자에 조금 더 높은 가중치를 줘요.' : mode === 'cold' ? '상대적으로 적게 등장한 숫자를 더 자주 골라요.' : '모든 번호에 똑같은 기회를 주는 무작위 추첨이에요.'; }

function updateDrawPreferences() {
  selected = [];
  machine?.clearOutlet();
  machine?.drum?.setAutomatic(selectionMethod === 'auto');
  setDrawControlsDisabled(false);
  $('#number-slots').innerHTML = Array.from({ length: drawCount }, () => '<span class="ball empty">?</span>').join('');
  $('#draw-count').value = drawCount;
  $('#draw-button').innerHTML = `${icon('sparkles')} ${drawButtonLabel()}`;
  $('#draw-status').textContent = `${drawCount}개의 행운을 기다리고 있어요.`;
  $('#result-actions').hidden = true;
  document.querySelectorAll('[data-method]').forEach(button => { button.classList.toggle('active', button.dataset.method === selectionMethod); button.setAttribute('aria-pressed', button.dataset.method === selectionMethod); });
  $('.draw-mode').hidden = selectionMethod === 'manual';
  $('#mode-tip').textContent = modeTip();
}

function setDrawCount(value) {
  if (drawing) return;
  const count = Number(value);
  if (!Number.isInteger(count) || count < 1 || count > 6) { $('#draw-count').value = drawCount; toast('뽑을 공은 1~6개 중에서 골라주세요.'); return; }
  drawCount = count;
  updateDrawPreferences();
}
let drawLayoutObserver;
function fitDrawMachine() {
  const card = $('.draw-card');
  if (!card || card.classList.contains('manual-ready')) return;
  const wrap = card.querySelector('.machine-wrap');
  const nav = $('.sidebar').getBoundingClientRect();
  const viewportBottom = nav.top > 0 && nav.width >= document.documentElement.clientWidth - 1 ? nav.top : innerHeight;
  const machineBox = wrap.getBoundingClientRect();
  const button = $('#draw-button').getBoundingClientRect();
  const stacked = button.top >= machineBox.bottom - 1;
  const occupied = scrollY + (stacked ? button.bottom - machineBox.height : machineBox.top);
  wrap.style.setProperty('--available-machine-height', Math.floor(viewportBottom - occupied - 10) + 'px');
}
window.addEventListener('resize', fitDrawMachine);

let spotsController;

function render() {
  spotsController?.abort();
  drawLayoutObserver?.disconnect();
  drawController?.abort(); drawing = false; selected = [];
  manualPool = []; manualChosen = new Set();
  machine?.destroy(); machine = null;
  const route = location.hash.slice(1);
  page = ['history','stats','spots','saved'].includes(route) ? route : 'draw';
  if (route === 'home') history.replaceState(null, '', '#draw');
  document.querySelectorAll('nav a').forEach(el => { el.classList.toggle('active',el.dataset.page === page); if (el.dataset.page === page) el.setAttribute('aria-current','page'); else el.removeAttribute('aria-current'); });
  $('#loyal-banner').hidden = page === 'spots';
  $('#main').dataset.page = page;
  updateCount();
  const content = page === 'draw' ? `<div class="draw-page">${drawCard()}</div>`
    : page === 'history' ? renderHistory() : page === 'stats' ? renderStats() : page === 'spots' ? '<section id="spots"></section>' : renderSaved();
  $('#main').innerHTML = content;
  if (page === 'spots') {
    spotsController = new AbortController();
    mountSpots($('#spots'), escapeHTML, spotsController.signal);
  }
  if (page === 'draw') {
    fitDrawMachine();
    drawLayoutObserver = new ResizeObserver(fitDrawMachine);
    for (const selector of ['#loyal-banner', '.draw-card-top', '.draw-intro', '.draw-console', '.sidebar']) {
      drawLayoutObserver.observe($(selector));
    }
    machine = new LotteryMachine($('#machine'));
    machine.drum?.setAutomatic(selectionMethod === 'auto');
    setDrawControlsDisabled(false);
  }
}

function historyRows() {
  const filtered = draws.filter(d => !historyQuery || String(d.drawNo).includes(historyQuery));
  return `${filtered.length ? filtered.slice(0,historyLimit).map(d => `<article class="history-entry" aria-label="${fmt(d.drawNo)}회 당첨번호"><div class="history-entry-heading"><div><b>${fmt(d.drawNo)}<small>회</small></b>${customDraws.some(c => c.drawNo === d.drawNo) ? '<span class="soft-tag">직접 기록</span>' : ''}</div><time datetime="${d.date}">${formatDate(d.date)}</time></div><div class="history-entry-balls" aria-label="당첨번호와 보너스 번호">${d.numbers.map(n => ball(n)).join('')}<span class="bonus-plus" aria-label="보너스">+</span>${ball(d.bonusNo,'bonus-ball')}</div><div class="history-entry-details"><span>홀 ${d.numbers.filter(n => n % 2).length} : 짝 ${d.numbers.filter(n => !(n % 2)).length}</span><span>합계 ${d.numbers.reduce((a,b) => a+b,0)}<span class="history-detail-divider">·</span>마지막 공은 보너스</span></div></article>`).join('') : '<div class="history-empty">해당 회차가 없어요.<br>다른 회차를 검색해 주세요.</div>'}<div class="history-load">${filtered.length > historyLimit ? `<button class="secondary-button" data-action="more">20개 회차 더 보기 <span>(${Math.min(historyLimit,filtered.length)} / ${fmt(filtered.length)})</span></button>` : `<span class="muted">${fmt(filtered.length)}개 회차를 모두 확인했어요.</span>`}</div>`;
}
function renderHistory() {
  return `<section class="archive-meta" aria-label="수록된 당첨번호">
    <dl class="archive-metrics">
      <div><dt>누적 회차</dt><dd class="archive-count"><strong>${fmt(draws.length)}</strong>회</dd></div>
      <div class="archive-latest"><dt>최근 추첨일</dt><dd>${latest() ? `<time datetime="${latest().date}">${formatDate(latest().date)}</time>` : '—'}</dd></div>
    </dl>
    <button class="archive-add" data-action="add">${icon('plus')} 당첨번호 추가</button>
  </section><section class="panel history-panel"><div class="table-toolbar"><h2>역대 당첨번호</h2><label class="search-field">${icon('search')}<input id="history-search" aria-label="회차 검색" type="search" placeholder="회차로 검색" value="${escapeHTML(historyQuery)}"></label></div><div id="history-rows" class="history-list">${historyRows()}</div></section>${sourceNote()}`;
}
function sourceNote() { return `<p class="source-note"><a href="https://www.dhlottery.co.kr/lt645/winNumber" target="_blank" rel="noopener noreferrer">동행복권 공식 결과</a> 기준으로 수록했어요. 수록 이후 회차는 추가할 수 있어요.</p>`; }
function renderStats() {
  const subset = statsRange === 'all' ? draws : draws.slice(0,Number(statsRange));
  const frequencies = getFrequency(subset);
  const sorted = [...frequencies].sort((a,b) => statsSort === 'hot' ? b.count-a.count || a.number-b.number : statsSort === 'cold' ? a.count-b.count || a.number-b.number : a.number-b.number);
  const max = Math.max(...frequencies.map(n => n.count),1);
  const hot = [...frequencies].sort((a,b) => b.count-a.count || a.number-b.number)[0];
  const cold = [...frequencies].sort((a,b) => a.count-b.count || a.number-b.number)[0];
  const odd = subset.reduce((sum,d) => sum+d.numbers.filter(n => n % 2).length,0);
  const total = subset.length*6;
  return `<div class="stats-toolbar"><span>${latest() ? `1~${fmt(latest().drawNo)}회 · 보너스 제외` : '당첨 기록 없음'}</span><select id="stats-range" aria-label="분석 회차"><option value="all" ${statsRange==='all'?'selected':''}>전체 회차</option><option value="100" ${statsRange==='100'?'selected':''}>최근 100회</option><option value="30" ${statsRange==='30'?'selected':''}>최근 30회</option><option value="10" ${statsRange==='10'?'selected':''}>최근 10회</option></select></div><div class="stats-summary"><div class="panel stat-tile"><span>가장 자주 찾아온 번호</span><div>${ball(hot.number)}<b>${fmt(hot.count)}<small>회 출현</small></b><span class="stat-decoration">✦</span></div></div><div class="panel stat-tile"><span>조용히 기다린 번호</span><div>${ball(cold.number)}<b>${fmt(cold.count)}<small>회 출현</small></b><span class="stat-decoration">✧</span></div></div><div class="panel stat-tile"><span>홀수와 짝수의 균형</span><div><b>${total ? (odd/total*100).toFixed(1) : '0'}<small>% 홀수</small></b><b class="stat-even">${total ? ((total-odd)/total*100).toFixed(1) : '0'}<small>% 짝수</small></b></div></div></div><section class="panel frequency-panel"><div class="section-heading"><div><h2>45개 번호의 출현 기록</h2><p>분석 ${fmt(subset.length)}회 · 총 ${fmt(total)}개 당첨번호</p></div><label class="sort-label">정렬 <select id="stats-sort"><option value="hot" ${statsSort==='hot'?'selected':''}>많이 나온 순</option><option value="cold" ${statsSort==='cold'?'selected':''}>적게 나온 순</option><option value="number" ${statsSort==='number'?'selected':''}>번호 순</option></select></label></div><div class="frequency-grid">${sorted.map(n => `<div class="stat-frequency">${ball(n.number)}<div><div class="frequency-line"><b>${fmt(n.count)}<small>회</small></b><span>${subset.length ? (n.count/subset.length*100).toFixed(1) : '0'}%</span></div><div class="stat-track"><span style="width:${n.count/max*100}%"></span></div></div></div>`).join('')}</div></section><div class="gentle-note">${icon('sparkles')} 과거의 출현 빈도는 다음 당첨을 예측하지 않아요. 숫자를 탐구하는 즐거움으로 만나보세요.</div>${sourceNote()}`;
}
function renderSaved() {
  const collection = saved.length ? `<div class="saved-grid">${saved.map(s => `<article class="saved-card">
    <h2>${modeNames[s.mode]}<span class="soft-tag">${s.numbers.length}개</span></h2>
    <div class="saved-balls">${s.numbers.map(n => ball(n)).join('')}</div>
    <p>${new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'medium',timeStyle:'short'}).format(new Date(s.created))}</p>
    <div class="saved-actions"><button data-copy-id="${escapeHTML(s.id)}">${icon('copy')} 번호 복사</button><button data-delete-id="${escapeHTML(s.id)}">삭제</button></div>
  </article>`).join('')}</div>` : `<section class="empty-state"><h2>아직 모아둔 행운이 없어요.</h2><p>마음에 드는 번호를 뽑고 저장해 보세요.<br>나만의 작은 행운 컬렉션이 시작돼요.</p><a href="#draw" class="primary-button">첫 번째 행운 뽑기</a></section>`;
  return `<div class="page-heading"><div><h1>마음에 들어 모아둔 행운.</h1><p>설레는 마음으로 뽑은 숫자, 나만의 컬렉션에 차곡차곡.</p></div></div><div class="saved-heading"><h2>나의 행운 컬렉션 <span>${saved.length}</span></h2><a href="#draw" class="text-link">새로운 행운 뽑기 ${icon('chevron')}</a></div>${collection}<p class="source-note">저장한 번호는 이 기기에 보관돼요. 앱 데이터를 삭제하면 함께 지워집니다. 로또 한 조합은 6개 번호예요.</p>`;
}

function chime(index) {
  window.LuckyLab?.haptic();
  if (!soundEnabled) return;
  try {
    audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = audioContext.createOscillator(), gain = audioContext.createGain();
    oscillator.type = 'sine'; oscillator.frequency.value = [523.25,587.33,659.25,783.99,880,1046.5][index % 6];
    gain.gain.setValueAtTime(.065,audioContext.currentTime); gain.gain.exponentialRampToValueAtTime(.001,audioContext.currentTime+.55);
    oscillator.connect(gain);gain.connect(audioContext.destination);oscillator.start();oscillator.stop(audioContext.currentTime+.55);
  } catch { soundEnabled = false; }
}
function wait(ms, signal) { return new Promise((resolve,reject) => { if(signal.aborted) return reject(new DOMException('Aborted','AbortError')); const timer = setTimeout(resolve,ms); signal.addEventListener('abort',() => {clearTimeout(timer);reject(new DOMException('Aborted','AbortError'));},{once:true}); }); }
async function startDraw() {
  if(drawing) return;
  drawing = true; selected = []; drawController = new AbortController();
  const { signal } = drawController;
  const button = $('#draw-button'); const slots = $('#number-slots');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const quick = selectionMethod === 'quick';
  let awaitingManual = false;
  $('.draw-card').classList.remove('manual-ready');
  $('#manual-stage').hidden = true;
  manualPool = []; manualChosen = new Set();
  machine ??= new LotteryMachine($('#machine'));
  machine.drum?.setAutomatic(selectionMethod === 'auto');
  $('#result-actions').hidden = true;
  button.disabled = true; button.innerHTML = '<span class="spinner"></span> 행운을 섞고 있어요';
  setDrawControlsDisabled(true);
  slots.innerHTML = Array.from({length:drawCount},() => '<span class="ball empty waiting">?</span>').join('');
  $('#draw-status').textContent = '45개의 가능성이 만나고 있어요. 잠시만 기다려 주세요.';
  machine.startMixing();
  if (!quick && (selectionMethod === 'manual' || machine.drum)) {
    $('#machine').scrollIntoView({ behavior: reduced ? 'instant' : 'smooth', block: 'nearest' });
  }
  try {
    const result = selectionMethod === 'manual' ? pickNumbers('random', [], 45) : pickNumbers(mode, draws, drawCount);
    await wait(reduced ? 50 : quick ? 1000 : 2200,signal);
    if (quick) machine.stopMixing();
    if (selectionMethod === 'manual') {
      machine.stopMixing();
      if (!reduced) {
        const fade = $('.draw-content').animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 420, easing: 'ease-in-out', fill: 'forwards'
        });
        const cancelFade = () => fade.cancel();
        signal.addEventListener('abort', cancelFade, { once: true });
        try { await fade.finished; }
        finally {
          signal.removeEventListener('abort', cancelFade);
          fade.cancel();
        }
      }
      if (signal.aborted) return;
      manualPool = result;
      awaitingManual = true;
      showManualBoard();
      return;
    }
    for(let i=0;i<drawCount;i++) {
      if (quick && i > 0 && !reduced) await wait(120,signal);
      if (!quick && machine.drum) {
        await machine.release(result[i],i,signal);
      }
      selected.push(result[i]);
      slots.children[i].outerHTML = ball(result[i],'revealed');
      chime(i);
      $('#draw-status').textContent = `${i+1}번째 행운, ${result[i]}번이 찾아왔어요.`;
      if (!quick && !machine.drum) await wait(reduced ? 15 : Math.max(80,Math.min(500,3200/drawCount)),signal);
    }
    completeDraw();
  } catch(error) { if(error.name !== 'AbortError') toast('추첨 중 문제가 생겼어요. 다시 시도해 주세요.'); }
  finally { if(!signal.aborted && !awaitingManual) { drawing = false; machine.stopMixing(); button.disabled=false; setDrawControlsDisabled(false); } }
}

function setDrawControlsDisabled(disabled) {
  document.querySelectorAll('[data-mode], [data-method], #draw-count').forEach(control => { control.disabled = disabled; });
  $('[data-count-step="-1"]').disabled = disabled || drawCount === 1;
  $('[data-count-step="1"]').disabled = disabled || drawCount === 6;
}

function showManualBoard() {
  machine.destroy();
  machine = null;
  const stage = $('#manual-stage');
  stage.innerHTML = `<div class="manual-stage-heading"><div><span class="eyebrow">PICK YOUR OWN LITTLE LUCK</span><h3>마음이 가는 공을 터치해 보세요.</h3><p>번호는 고른 순간에만 공개돼요.</p></div><button class="manual-settings" data-action="manual-settings">설정으로</button></div><div class="manual-board-meta"><span>45개의 공, 나만의 선택</span><b id="manual-progress" role="status">0 / ${drawCount}개 공개</b></div><div id="manual-grid" class="manual-grid">${manualPool.map((n,i) => `<button type="button" class="mystery-ball" data-ball-index="${i}" aria-label="숨겨진 공 ${i+1}" aria-pressed="false"><span class="mystery-orb" aria-hidden="true"><span class="mystery-back">${cloverStamp}</span><span class="mystery-front">${ball(n)}</span></span></button>`).join('')}</div>`;
  stage.hidden = false;
  $('.draw-card').classList.add('manual-ready');
  $('#draw-button').innerHTML = `${icon('sparkles')} 위에서 ${drawCount}개의 공을 골라주세요`;
  $('#draw-status').textContent = '직감이 이끄는 대로, 하나씩 골라보세요.';
  stage.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
}

function selectManualBall(button) {
  const index = Number(button.dataset.ballIndex);
  if (!drawing || selectionMethod !== 'manual' || !Number.isInteger(index) || index < 0 || index >= manualPool.length || manualChosen.has(index) || selected.length >= drawCount) return;
  manualChosen.add(index);
  const number = manualPool[index];
  selected.push(number);
  button.classList.add('is-revealed');
  button.setAttribute('aria-pressed', 'true');
  button.setAttribute('aria-label', `공개된 번호 ${number}, 선택 완료`);
  button.disabled = true;
  $('#number-slots').children[selected.length-1].outerHTML = ball(number, 'revealed');
  $('#manual-progress').textContent = `${selected.length} / ${drawCount}개 공개`;
  $('#draw-status').textContent = `${selected.length}번째 선택은 ${number}번. ${drawCount-selected.length}개 남았어요.`;
  chime(selected.length-1);
  if (selected.length === drawCount) {
    document.querySelectorAll('.mystery-ball').forEach(control => { control.disabled = true; });
    completeDraw();
  }
}

function completeDraw() {
  drawing = false;
  if (machine) machine.stopMixing();
  if (selectionMethod === 'manual') selected.sort((a,b) => a-b);
  if (selectionMethod !== 'quick') $('#number-slots').innerHTML = selected.map(n => ball(n, 'revealed')).join('');
  $('#draw-status').textContent = `나만의 ${drawCount}개 번호 완성! 마음에 든다면 저장해 보세요.`;
  $('#result-actions').hidden = false;
  $('#draw-button').disabled = false;
  $('#draw-button').innerHTML = `${icon('sparkles')} ${selectionMethod === 'manual' ? '다시 섞고 새로 고르기' : '새로운 행운 다시 뽑기'}`;
  setDrawControlsDisabled(false);
}
async function copyNumbers(numbers) {
  try {
    if (window.LuckyLab?.copyNumbers) window.LuckyLab.copyNumbers(numbers.join(', '));
    else await navigator.clipboard.writeText(numbers.join(', '));
    toast(`${numbers.length}개의 행운번호를 복사했어요.`);
  }
  catch { toast(`나의 행운번호: ${numbers.join(', ')}`); }
}
function openAdd() {
  const form = $('#add-form'); form.reset(); $('#form-error').textContent = '';
  $('#draw-screenshot-status').textContent = '';
  form.elements.round.value = latest() ? latest().drawNo+1 : 1;
  const next = latest() ? new Date(latest().date.slice(0,10)+'T12:00:00Z') : new Date();
  if(latest()) next.setUTCDate(next.getUTCDate()+7);
  form.elements.date.value = next.toISOString().slice(0,10);
  $('#add-dialog').showModal();
}

let screenshotRead;
$('#pick-draw-screenshot').onclick = () => $('#draw-screenshot').click();
$('#add-dialog').addEventListener('close', () => screenshotRead?.abort());
$('#draw-screenshot').addEventListener('change', async event => {
  const input = event.currentTarget;
  const file = input.files[0];
  if (!file) return;
  input.value = '';
  screenshotRead?.abort();
  screenshotRead = new AbortController();
  const {signal} = screenshotRead;
  const form = $('#add-form');
  const status = $('#draw-screenshot-status');
  const submit = form.querySelector('[type=submit]');
  submit.disabled = true;
  $('#form-error').textContent = '';
  status.textContent = '스크린샷을 읽고 있어요…';
  try {
    const result = await readDrawScreenshot(file, draws, signal);
    if (signal.aborted) return;
    form.elements.round.value = result.drawNo ?? '';
    form.elements.date.value = result.date ?? '';
    form.elements.numbers.value = result.numbers?.join(', ') ?? '';
    form.elements.bonus.value = result.bonusNo ?? '';
    status.textContent = draws.some(draw => draw.drawNo === result.drawNo)
      ? '이미 수록된 회차예요. 아래에서 번호를 확인할 수 있어요.'
      : result.drawNo && result.date && result.numbers
        ? '읽어온 내용이 맞는지 확인한 뒤 저장해 주세요.'
        : '읽을 수 있는 항목만 채웠어요. 빈칸을 확인해 주세요.';
  } catch (error) {
    if (!signal.aborted) status.textContent = file.size > 20 * 1024 * 1024 ? error.message : '사진을 읽을 수 없어요. 다시 선택하거나 직접 입력해 주세요.';
  } finally {
    if (screenshotRead.signal === signal) submit.disabled = false;
  }
});

document.addEventListener('click', event => {
  const modeButton = event.target.closest('[data-mode]');
  if(modeButton && !drawing) { mode = modeButton.dataset.mode; document.querySelectorAll('[data-mode]').forEach(b=>b.classList.toggle('active',b.dataset.mode===mode)); updateDrawPreferences(); }
  const methodButton = event.target.closest('[data-method]');
  if(methodButton && !drawing) { selectionMethod = methodButton.dataset.method; updateDrawPreferences(); }
  const countStep = event.target.closest('[data-count-step]');
  if(countStep && !drawing) setDrawCount(Math.max(1, Math.min(6, drawCount + Number(countStep.dataset.countStep))));
  const mysteryBall = event.target.closest('[data-ball-index]');
  if(mysteryBall) selectManualBall(mysteryBall);
  const action = event.target.closest('[data-action]')?.dataset.action;
  if(action === 'draw') startDraw();
  if(action === 'manual-settings') render();
  if(action === 'sound') { soundEnabled=!soundEnabled; const b=event.target.closest('button'); b.classList.toggle('enabled',soundEnabled);b.setAttribute('aria-pressed',soundEnabled);b.setAttribute('aria-label',`추첨 효과음 ${soundEnabled?'끄기':'켜기'}`);b.innerHTML=`${icon('sound')}<span>${soundEnabled?'ON':'OFF'}</span>`; if(soundEnabled) chime(0); }
  if(action === 'add') openAdd();
  if(action === 'close-dialog') $('#add-dialog').close();
  if(action === 'loyal-open') openLoyalDialog();
  if(action === 'loyal-close') $('#loyal-dialog').close();
  if(action === 'loyal-clear' && persist('lucky-loyal-v1', null)) {
    loyalNumbers = null;
    $('#loyal-dialog').close();
    renderLoyalBanner();
    toast('고정 번호 등록을 해제했어요.');
  }
  if(action === 'copy' && !drawing && selected.length === drawCount) copyNumbers(selected);
  if(action === 'save' && !drawing && selected.length === drawCount) {
    if(saved.some(s=>s.numbers.length===selected.length && selected.every(n=>s.numbers.includes(n)))) { toast('이미 컬렉션에 모아둔 번호예요.'); return; }
    const next = [{id:crypto.randomUUID(),numbers:[...selected],mode:selectionMethod === 'manual' ? 'manual' : mode,created:new Date().toISOString()},...saved];
    if(persist('lucky-saved-v1',next)) {saved=next;updateCount();toast('내가 모은 행운에 저장했어요. 🍀');}
  }
  if(action === 'more') {historyLimit+=20;$('#history-rows').innerHTML=historyRows();}
  const copyId = event.target.closest('[data-copy-id]')?.dataset.copyId;
  if(copyId) {const s=saved.find(s=>s.id===copyId);if(s)copyNumbers(s.numbers);}
  const deleteId = event.target.closest('[data-delete-id]')?.dataset.deleteId;
  if(deleteId) {const next=saved.filter(s=>s.id!==deleteId);if(persist('lucky-saved-v1',next)){saved=next;render();toast('컬렉션에서 삭제했어요.');}}
});
document.addEventListener('input',event => {
  if(event.target.id==='history-search') {historyQuery=event.target.value.trim();historyLimit=20;$('#history-rows').innerHTML=historyRows();}
  if(event.target.id==='draw-count' && event.target.value !== '') {
    const count = Number(event.target.value);
    if(Number.isInteger(count) && count >= 1 && count <= 6) setDrawCount(count);
  }
  if(event.target.closest('.loyal-inputs')) {
    event.target.value = event.target.value.replace(/\D/g, '').slice(0,2);
    $('#loyal-error').textContent = '';
    updateLoyalPreview();
  }
});

$('#loyal-form').addEventListener('submit', event => {
  event.preventDefault();
  const numbers = loyalFormNumbers();
  if(!validNumberSet(numbers)) {
    $('#loyal-error').textContent = '1~45 사이의 서로 다른 번호 여섯 개를 입력해 주세요.';
    return;
  }
  numbers.sort((a,b) => a-b);
  if(persist('lucky-loyal-v1', numbers)) {
    loyalNumbers = numbers;
    $('#loyal-dialog').close();
    renderLoyalBanner(true);
    toast('오래 함께할 여섯 숫자를 등록했어요. ✦');
  }
});
document.addEventListener('change',event => {if(event.target.id==='stats-range'){statsRange=event.target.value;render();}if(event.target.id==='stats-sort'){statsSort=event.target.value;render();}if(event.target.id==='draw-count')setDrawCount(event.target.value);});
$('#add-form').addEventListener('submit',event => {
  event.preventDefault();
  const form=event.currentTarget;
  const draw={drawNo:Number(form.elements.round.value),date:form.elements.date.value,numbers:form.elements.numbers.value.trim().split(/[,\s]+/).map(Number).sort((a,b)=>a-b),bonusNo:Number(form.elements.bonus.value)};
  const error=validateDraw(draw);
  if(error){$('#form-error').textContent=error;return;}
  if(draws.some(d=>d.drawNo===draw.drawNo)){$('#form-error').textContent='이미 수록된 회차예요. 다른 회차를 입력해 주세요.';return;}
  const todayKST=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  if(draw.date>todayKST){$('#form-error').textContent='미래 날짜의 당첨번호는 기록할 수 없어요.';return;}
  const next=[...customDraws,draw];
  if(persist('lucky-custom-v1',next)){customDraws=next;mergeDraws();$('#add-dialog').close();render();toast(`${fmt(draw.drawNo)}회 기록을 추가했어요. 통계도 함께 업데이트했어요.`);}
});
window.addEventListener('hashchange',() => {render();window.scrollTo({top:0,behavior:'instant'});});

renderLoyalBanner();
$('#main').innerHTML='<div class="loading-state"><span class="loading-flower">✳</span><p>행운의 기록을 펼치고 있어요.</p></div>';
try {
  const response=await fetch('/data/draws.json');
  if(!response.ok)throw new Error('Data load failed');
  const data=await response.json();
  if(!Array.isArray(data.draws)||!data.draws.length||data.draws.some(d=>validateDraw(d)))throw new Error('Invalid draw data');
  baseDraws=data.draws;
} catch { toast('기본 당첨 기록을 불러오지 못했어요. 새로고침해 주세요.'); }
mergeDraws();render();
