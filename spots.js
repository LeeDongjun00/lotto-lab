import { atlasViewport } from './atlas-viewport.js';
import { drawAtlasDetails } from './atlas-detail.js';
import { mountStreetMap } from './atlas-street.js';

const labelPositions = {
  서울: [109, 98, 54, 77], 인천: [82, 107, 39, 118], 경기: [123, 129],
  강원: [200, 86], 충북: [164, 168], 충남: [88, 192],
  세종: [125, 191, 45, 156], 대전: [139, 205, 172, 222], 경북: [239, 201],
  전북: [112, 263], 대구: [223, 249, 269, 244], 울산: [273, 272, 312, 275],
  경남: [202, 297], 부산: [258, 299, 290, 320], 광주: [96, 302, 57, 292],
  전남: [101, 335], 제주: [75, 452]
};

let recordsPromise;
let neighborhoodsPromise;
let region = '전국';
let prize = 1;
let product = 'lotto';
let months = 0;

const productNames = { lotto: '로또', pension: '연금복권', scratch: '스피또' };
const detailModes = {
  density: ['분포','파란 영역을 누르거나 확대하면 개별 판매점을 볼 수 있어요.'],
  ranked: ['상위 명소','당첨 건수 상위 판매점을 먼저 보여줘요. 확대하면 더 많은 판매점이 나와요.'],
  groups: ['묶음','가까운 판매점을 하나로 표시해요. 묶음을 누르면 확대돼요.'],
  points: ['전체 점','파란 점을 누르면 판매점 주소를 볼 수 있어요.']
};
let detailMode = 'density';
const periods = [[0,'전체'],[1,'1개월'],[3,'3개월'],[6,'6개월'],[12,'1년'],[24,'2년'],[36,'3년']];
const officialStores = 'https://www.dhlottery.co.kr/wnprchsplcsrch/home';
const dayMillis = 86400000;

function periodRange(date, months) {
  const end = new Date(date + 'T00:00:00Z');
  const start = new Date(end);
  start.setUTCDate(1);
  start.setUTCMonth(start.getUTCMonth() - months);
  const last = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate();
  start.setUTCDate(Math.min(end.getUTCDate(), last));
  return [start.getTime()/dayMillis, end.getTime()/dayMillis];
}

function districtMap(area, geometry, escapeHTML) {
  const outlines = geometry.districts.map(([name, , , , path]) =>
    `<path class="district-shape" d="${path}" fill-rule="evenodd"><title>${escapeHTML(name)}</title></path>`).join('');
  const labels = geometry.districts.map(([name, short, x, y]) =>
    `<text class="district-label" x="${x}" y="${y}">${escapeHTML(short)}</text>`).join('');
  const inset = geometry.inset ? '<rect class="district-inset" x="8" y="386" width="151" height="57" rx="8"/><text class="district-inset-label" x="18" y="437">서해 도서</text>' : '';
  return `<svg class="atlas-map" viewBox="0 0 420 450" aria-label="${area} 상세 지도">
    <defs><radialGradient id="atlas-density-spot"><stop stop-color="#186bd8"/><stop offset="50%" stop-color="#3a9eed" stop-opacity=".72"/><stop offset="100%" stop-color="#50b1f6" stop-opacity="0"/></radialGradient></defs>
    ${inset}${outlines}<g class="atlas-neighborhoods"></g><g class="atlas-cells"></g><g class="atlas-district-labels">${labels}</g>
    <g class="atlas-neighborhood-labels"></g><g class="atlas-markers"></g>
  </svg>`;
}

function regionMap(regions) {
  const paths = regions.map(({name, path}) => `<path class="province" data-region="${name}" d="${path}" />`).join('');
  const labels = regions.map(({name}) => {
    const [x,y,tx=x,ty=y] = labelPositions[name];
    const leader = tx === x ? '' : `<path d="M${x} ${y} L${tx} ${ty}"/><circle cx="${x}" cy="${y}" r="2.4"/>`;
    return `<g class="province-label" data-region="${name}" role="button" tabindex="0" aria-label="${name} 판매점 보기">
      ${leader}<rect x="${tx-19}" y="${ty-12}" width="38" height="24" rx="12"/><text x="${tx}" y="${ty+4}">${name}</text></g>`;
  }).join('');
  return `<svg class="atlas-map" viewBox="0 0 342 480" aria-label="대한민국 시도별 당첨 판매점">${paths}${labels}</svg>`;
}

export async function mountSpots(root, escapeHTML, signal) {
  root.innerHTML = '<p role="status">전국 판매점 기록을 펼치고 있어요.</p>';
  let data;
  try {
    recordsPromise ??= Promise.all(['/data/spots.json', '/data/print-spots.json', '/data/district-maps.json', '/data/lotto-store-history.json'].map(async url => {
      const response = await fetch(url);
      if (!response.ok) throw new Error('Store records unavailable');
      return response.json();
    }));
    data = await recordsPromise;
  } catch {
    recordsPromise = null;
    root.innerHTML = '<p role="status">판매점 기록을 열 수 없어요.</p><button class="secondary-button">다시 열기</button>';
    root.querySelector('button').onclick = () => mountSpots(root, escapeHTML);
    return;
  }
  if (!root.isConnected || signal?.aborted) return;
  const [lotto, printProducts, districtMaps, lottoHistory] = data;
  const datasets = { lotto, ...printProducts };
  const regions = Object.keys(lotto.regions);
  const storesByProduct = Object.fromEntries(Object.entries(datasets).map(([key, dataset]) =>
    [key, regions.flatMap(area => (dataset.regions[area] ?? []).map((row, index) => ({
      area, row, history: key === 'lotto' ? lottoHistory[area][index] : row.slice(5)
    }))) ]));
  root.innerHTML = `<div class="atlas-layout"><div class="atlas-chart">
      <div class="atlas-tools"><h1>전국 명소</h1><div class="atlas-products" role="group" aria-label="복권 상품">
        ${Object.entries(productNames).map(([key,name]) => `<button type="button" data-product="${key}">${name}</button>`).join('')}
      </div></div>
      <div class="atlas-map-frame">
        <div class="atlas-detail-bar" hidden><button type="button" class="atlas-back">‹ 전국 지도</button><strong aria-live="polite"></strong></div>
        <div class="atlas-mode-switch" role="group" aria-label="지도 표시 방식 비교" hidden>
          ${Object.entries(detailModes).map(([mode,[label]]) =>
            `<button type="button" data-detail-mode="${mode}" aria-pressed="${mode === detailMode}">${label}</button>`).join('')}
        </div>
        <div class="atlas-map-stage">
          <div class="atlas-map-content"></div>
          <div class="atlas-street-map" hidden inert></div>
          <span class="atlas-map-mode" role="status" hidden></span>
          <div class="atlas-zoom" role="group" aria-label="지도 확대·축소" hidden>
            <button type="button" data-zoom="in" aria-label="지도 확대">+</button>
            <button type="button" data-zoom="out" aria-label="지도 축소">−</button>
            <button type="button" data-zoom="reset" aria-label="지도 원래 크기" title="원래 크기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 4H4v6m10-6h6v6M4 14v6h6m10-6v6h-6"/><circle cx="12" cy="12" r="2"/></svg></button>
          </div>
        </div>
        <div class="atlas-map-message" hidden aria-live="polite"></div>
        <label class="atlas-picker">지역 선택<select aria-label="지역 선택">${['전국',...regions].map(name=>`<option>${name}</option>`).join('')}</select></label>
      </div>
      <div class="atlas-caption"></div>
    </div><section class="atlas-ranking" aria-label="판매점 순위">
      <div class="atlas-list-head"><div><h2 aria-live="polite"></h2><small class="atlas-total"></small></div>
        <div class="atlas-sort" aria-label="판매점 정렬"><button data-prize="1">1등순</button><button data-prize="2">2등순</button></div></div>
      <div class="atlas-period" role="group" aria-label="집계 기간">
        <button type="button" data-months="0">전체</button>
        <label class="atlas-recent">최신순 <select aria-label="최근 집계 기간">${periods.slice(1).map(([key,label])=>`<option value="${key}">${label}</option>`).join('')}</select></label>
      </div>
      <p class="atlas-period-note" aria-live="polite"></p>
      <ol class="atlas-stores"></ol><p class="atlas-empty" hidden>수록된 당첨 판매점이 없어요.</p><button class="atlas-more">판매점 더 보기</button>
    </section></div>
    <p class="source-note"><span class="atlas-source"></span><br>
      <a href="${officialStores}">동행복권 당첨 판매점</a><span class="atlas-lotto-source"> · <a href="https://www.lottodraw.kr/store-map.html">로또 판매점 집계 자료</a> · <a href="https://www.data.go.kr/data/15086355/fileData.do">복권판매점 주소 명단</a></span><br>
      전국 지도 <a href="https://www.geoboundaries.org/">geoBoundaries / Natural Earth</a><br>
      도로 지도 <a href="https://openfreemap.org/">OpenFreeMap</a> · <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a><br>
      대한민국 표시 범위 및 간략 지도 <a href="https://sgis.kostat.go.kr/">통계청 통계지리정보서비스(SGIS)</a> 공공누리 제1유형 경계 · <a href="https://github.com/vuski/admdongkor">vuski/admdongkor</a> 가공(<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>)</p>`;
  const list = root.querySelector('ol');
  const more = root.querySelector('.atlas-more');
  const heading = root.querySelector('h2');
  const picker = root.querySelector('select');
  const mapFrame = root.querySelector('.atlas-map-frame');
  const mapContent = root.querySelector('.atlas-map-content');
  const streetElement = root.querySelector('.atlas-street-map');
  const mapMode = root.querySelector('.atlas-map-mode');
  const modeSwitch = root.querySelector('.atlas-mode-switch');
  const detailBar = root.querySelector('.atlas-detail-bar');
  const mapMessage = root.querySelector('.atlas-map-message');
  const zoomControls = root.querySelector('.atlas-zoom');
  const recent = root.querySelector('.atlas-recent');
  const recentSelect = recent.querySelector('select');
  const viewport = atlasViewport(mapContent, view => {
    detailView = view;
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = null; paintDetails(); });
  });
  let sorted = [];
  let shown = 0;
  let activePin = -1;
  let displayedRegion;
  let recentMonths = 1;
  let detailView;
  let detailPins = [];
  let pinSource;
  let pinArea;
  let detailLayer;
  let frame;
  let street;
  let streetReady = false;
  signal?.addEventListener('abort', () => {
    street?.destroy();
    if (frame) cancelAnimationFrame(frame);
  }, {once:true});

  const address = ({area,row}) => [area,row[1]].filter(Boolean).join(' ');
  const hasStreet = ({row}) => /\p{L}[^\s]*[로길]\s*\d|(?:동|읍|면|리)\s*\d/u.test(row[1]);
  const mapQuery = store => hasStreet(store) ? address(store) : [store.row[0],address(store)].join(' ');
  function openNaver(store) {
    const query = mapQuery(store);
    if (window.LuckyLab?.openNaverMap) window.LuckyLab.openNaverMap(query);
    else window.open('https://map.naver.com/p/search/'+encodeURIComponent(query),'_blank','noopener');
  }
  function paintDetails() {
    const svg = mapContent.querySelector('svg');
    if (streetReady || !root.isConnected || !districtMaps[displayedRegion] || !svg || !detailView) return;
    drawAtlasDetails(svg,detailView,detailLayer?.[displayedRegion],detailPins,activePin,detailMode,escapeHTML);
  }

  function describeMode() {
    const effectiveMode = detailMode === 'density' && detailPins.length < 35 ? 'points' : detailMode;
    mapMessage.textContent = detailPins.length ? detailModes[effectiveMode][1] : '이 조건에서 표시할 판매점 좌표가 없어요.';
  }

  function mapPins(area, geometry) {
    const pins = [];
    for (const {row, history, position, area: storeArea} of sorted) {
      if (storeArea !== area) continue;
      const [lat, lng] = history;
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const remoteIsland = geometry.inset && (lng < 126.28 || lat < 37.27);
      const [x0,y0,sx,sy] = remoteIsland ? geometry.inset : geometry.projection;
      const x = Math.round((x0 + lng*sx)*1000)/1000;
      const y = Math.round((y0 - lat*sy)*1000)/1000;
      pins.push({x,y,row,position,coordinates:[lng,lat]});
    }
    return pins;
  }

  function showOverlap(positions) {
    const choice = document.createElement('div');
    choice.className = 'atlas-overlap';
    const label = document.createElement('strong');
    label.textContent = '가까운 위치의 판매점';
    choice.append(label);
    for (const position of positions) {
      const store = sorted[position];
      if (!store) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = store.row[0];
      button.onclick = () => selectPin(position);
      choice.append(button);
    }
    mapMessage.replaceChildren(choice);
  }

  function renderMap(focusStore = false) {
    const active = sorted[activePin];
    const area = active?.area ?? region;
    const changedArea = area !== displayedRegion;
    if (changedArea) {
      viewport.reset();
      street?.destroy();
      street = undefined;
      streetReady = false;
      mapContent.inert = false;
      mapFrame.classList.remove('has-street-map');
      streetElement.inert = true;
      streetElement.hidden = true;
      mapMode.hidden = true;
    }
    displayedRegion = area;
    const geometry = districtMaps[area];
    detailBar.hidden = !geometry;
    modeSwitch.hidden = !geometry;
    zoomControls.hidden = !geometry;
    mapFrame.classList.toggle('is-detail', Boolean(geometry));
    mapMessage.hidden = !geometry;
    if (!geometry) {
      if (changedArea) {
        mapContent.innerHTML = regionMap(lotto.map);
        mapContent.classList.remove('is-zoomed');
      }
      return;
    }
    detailBar.querySelector('strong').textContent = area + ' 상세 지도';
    if (pinSource !== sorted || pinArea !== area) {
      detailPins = mapPins(area,geometry);
      pinSource = sorted;
      pinArea = area;
    }
    if (changedArea) {
      mapContent.innerHTML = districtMap(area, geometry, escapeHTML);
      streetElement.hidden = false;
      mapMode.hidden = false;
      mapMode.textContent = '도로 지도 불러오는 중';
      street = mountStreetMap(streetElement,{
        area, projection:geometry.projection,
        onReady() {
          streetReady = true;
          mapFrame.classList.add('has-street-map');
          mapContent.inert = true;
          streetElement.inert = false;
          mapMode.hidden = true;
        },
        onUnavailable() {
          streetElement.hidden = true;
          mapMode.textContent = '간략 지도';
        },
        onSelect:position => selectPin(position),
        onOverlap:showOverlap
      });
      street.setMode(detailMode);
    }
    neighborhoodsPromise ??= fetch('/data/atlas-neighborhoods.json').then(response => {
      if (!response.ok) throw new Error('Detailed boundaries unavailable');
      return response.json();
    }).catch(error => { neighborhoodsPromise = null; throw error; });
    if (!detailLayer) neighborhoodsPromise.then(data => { detailLayer = data; paintDetails(); }).catch(() => {});
    const pin = detailPins.find(({position}) => position === activePin);
    if (active) {
      const place = escapeHTML(address(active));
      const note = !hasStreet(active) ? ' · 상세 주소 미공개' : '';
      mapMessage.innerHTML = `<div class="atlas-place"><strong>${escapeHTML(active.row[0])}</strong><span>${place}${note}</span><small>${prize}등 ${active.counts[prize-1]}건${pin ? '' : ' · 지도 좌표 미공개'}</small></div><button type="button" data-naver="${activePin}">네이버지도</button>`;
    } else {
      describeMode();
    }
    street?.update(detailPins,active && {position:activePin,name:active.row[0],address:address(active)},focusStore);
    if (!streetReady) {
      viewport.update();
      if (pin) viewport.reveal(pin.x,pin.y);
      paintDetails();
    }
  }
  function nextRows() {
    const slice = sorted.slice(shown, shown+20);
    list.insertAdjacentHTML('beforeend',slice.map((store,i) => {
      const {row, counts, position} = store;
      return `<li><span class="atlas-rank">${shown+i+1}</span>
        <div class="atlas-shop"><div class="atlas-shop-name"><button type="button" class="atlas-store-select" data-store="${position}" aria-pressed="false">${escapeHTML(row[0])}</button><button type="button" class="atlas-open-map" data-naver="${position}" aria-label="${escapeHTML(row[0]+' 네이버지도에서 보기')}" title="네이버지도에서 보기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6m0-6-9 9m7-1v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg></button></div>
        <small>${escapeHTML(address(store))}${row[4] ? ' · 과거 판매점' : ''}</small></div>
        <div class="atlas-wins"><b>${prize}등 ${counts[prize-1]}건</b><small>${3-prize}등 ${counts[2-prize]}건</small></div></li>`;
    }).join(''));
    shown += slice.length;
    more.hidden = shown >= sorted.length;
  }
  function refresh() {
    const dataset = datasets[product];
    const range = months ? periodRange(dataset.date, months) : null;
    const count = events => events.filter(day => day >= range[0] && day <= range[1]).length;
    sorted = storesByProduct[product].filter(({area}) => region === '전국' || area === region)
      .map(store => ({...store, counts: range ? store.history.slice(2,4).map(count) : store.row.slice(2,4)}))
      .filter(({counts}) => counts[prize-1] > 0)
      .sort((a,b) => b.counts[prize-1]-a.counts[prize-1] || b.counts[2-prize]-a.counts[2-prize] || a.row[0].localeCompare(b.row[0],'ko'));
    sorted.forEach((store, position) => { store.position = position; });
    activePin = -1;
    renderMap();
    picker.value = region;
    root.querySelectorAll('[data-region]').forEach(el => {
      const active = el.dataset.region === region;
      el.classList.toggle('selected',active);
      if (el.hasAttribute('role')) el.setAttribute('aria-pressed', String(active));
    });
    root.querySelectorAll('[data-prize]').forEach(button => button.setAttribute('aria-pressed', String(+button.dataset.prize === prize)));
    root.querySelectorAll('[data-product]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.product === product)));
    root.querySelectorAll('[data-months]').forEach(button => button.setAttribute('aria-pressed', String(+button.dataset.months === months)));
    recent.classList.toggle('active', Boolean(months));
    recentSelect.value = recentMonths;
    const dates = range?.map(day => new Date(day*dayMillis).toISOString().slice(0,10)).join(' ~ ');
    const basis = product === 'scratch'
      ? `회차·등수별 공식 집계일 기준 · 날짜 미공개 ${dataset.undated.toLocaleString('ko-KR')}건은 전체에서 확인`
      : '추첨일 기준';
    root.querySelector('.atlas-period-note').textContent = months ? `${dates} · ${basis} · 당첨 건수 순` : '';
    root.querySelector('.atlas-caption').textContent = product === 'lotto'
      ? `제${lotto.firstRound}–${lotto.lastRound}회 · 오프라인 판매점`
      : dataset.coverage;
    root.querySelector('.atlas-source').textContent = `당첨 건수 기준 · 인터넷 구매 제외 · ${dataset.date} 기준 집계`;
    root.querySelector('.atlas-lotto-source').hidden = product !== 'lotto';
    heading.textContent = region+' 판매점';
    root.querySelector('.atlas-total').textContent = `${prize}등 당첨 판매점 ${sorted.length.toLocaleString('ko-KR')}곳`;
    list.replaceChildren();
    root.querySelector('.atlas-empty').hidden = sorted.length !== 0;
    shown = 0;
    nextRows();
  }
  function selectRegion(name) {
    region = name;
    refresh();
  }
  function selectPin(position, focusStore = false) {
    activePin = position;
    const previous = list.querySelector('[aria-pressed="true"]');
    previous?.setAttribute('aria-pressed','false');
    previous?.closest('li').classList.remove('selected');
    const current = list.querySelector(`[data-store="${position}"]`);
    current?.setAttribute('aria-pressed','true');
    current?.closest('li').classList.add('selected');
    renderMap(focusStore);
  }
  function selectFallbackPin(node, event) {
    const transform = node.ownerSVGElement.getScreenCTM();
    if (transform && event.detail) {
      const {x,y} = new DOMPoint(event.clientX,event.clientY).matrixTransform(transform.inverse());
      const nearby = [...mapContent.querySelectorAll('[data-pin]')].filter(marker => {
        const point = marker.transform.baseVal.getItem(0).matrix;
        return Math.hypot(point.e-x,point.f-y)*transform.a <= 9;
      });
      if (nearby.length > 1) {
        showOverlap(nearby.map(pin => Number(pin.dataset.pin)));
        return;
      }
    }
    selectPin(Number(node.dataset.pin));
    mapContent.querySelector('.atlas-pin.selected')?.focus({preventScroll:true});
  }
  picker.onchange = () => selectRegion(picker.value);
  recentSelect.onchange = () => { recentMonths = Number(recentSelect.value); months = recentMonths; refresh(); };
  recent.onclick = () => { if (!months) { months = recentMonths; refresh(); } };
  root.onclick = event => {
    const modeButton = event.target.closest('[data-detail-mode]');
    if (modeButton) {
      const next = modeButton.dataset.detailMode;
      if (next === detailMode) return;
      detailMode = next;
      modeSwitch.querySelectorAll('button').forEach(button =>
        button.setAttribute('aria-pressed',String(button === modeButton)));
      if (activePin < 0) describeMode();
      street?.setMode(detailMode);
      paintDetails();
      return;
    }
    const area = event.target.closest('[data-region]');
    if (area) selectRegion(area.dataset.region);
    if (event.target.closest('.atlas-back')) {
      selectRegion('전국');
      picker.focus({preventScroll:true});
    }
    const period = event.target.closest('[data-months]');
    if (period) { months = Number(period.dataset.months); refresh(); }
    const zoom = event.target.closest('[data-zoom]')?.dataset.zoom;
    if (zoom && streetReady) street.zoom(zoom);
    else if (zoom) {
      if (zoom === 'reset') viewport.reset(true);
      else {
        const multiplier = zoom === 'in' ? 1.65 : 1/1.65;
        const pin = zoom === 'in' && detailView?.scale === 1 && detailPins.find(item => item.position === activePin);
        if (pin) viewport.focus(pin.x,pin.y,multiplier);
        else viewport.zoom(multiplier);
      }
    }
    const naver = event.target.closest('[data-naver]');
    if (naver) { openNaver(sorted[Number(naver.dataset.naver)]); return; }
    const cell = event.target.closest('[data-map-x]');
    if (cell) {
      viewport.focus(Number(cell.dataset.mapX),Number(cell.dataset.mapY),2);
      return;
    }
    const pin = event.target.closest('[data-pin]');
    if (pin) {
      event.preventDefault();
      selectFallbackPin(pin,event);
    }
    const listRow = event.target.closest('.atlas-stores li');
    if (listRow) {
      selectPin(Number(listRow.querySelector('[data-store]').dataset.store),true);
      return;
    }
    const productButton = event.target.closest('[data-product]');
    if (productButton && productButton.dataset.product !== product) {
      product = productButton.dataset.product;
      prize = 1;
      refresh();
    }
    const button = event.target.closest('[data-prize]');
    if (button) { prize = Number(button.dataset.prize); refresh(); }
    if (event.target.closest('.atlas-more')) nextRows();
  };
  root.onkeydown = event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    if (event.target.matches('[data-map-x]')) {
      event.preventDefault();
      event.target.dispatchEvent(new MouseEvent('click',{bubbles:true}));
      return;
    }
    if (event.target.matches('.province-label')) {
      event.preventDefault();
      selectRegion(event.target.dataset.region);
      root.querySelector('.atlas-back').focus({preventScroll:true});
    } else if (event.target.matches('.atlas-pin')) {
      event.preventDefault();
      selectPin(Number(event.target.dataset.pin));
      mapContent.querySelector('.atlas-pin.selected')?.focus({preventScroll:true});
    }
  };
  refresh();
}
