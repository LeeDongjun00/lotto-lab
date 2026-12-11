const neighborhoodScale = 2.7;
const neighborhoodLabelScale = 4.4;
const labelStep = Math.SQRT2;
const layerStates = new WeakMap();
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

function unitRound(value) { return Math.round(value*1000)/1000; }

function mapLayer(element) {
  const nodes = new Map();
  const leaving = new Map();
  return {
    update(items, render, fade = false) {
      const next = new Set();
      for (const item of items) {
        next.add(item.key);
        let node = nodes.get(item.key);
        if (!node) {
          node = leaving.get(item.key);
          if (node) {
            node.getAnimations().forEach(animation => animation.cancel());
            node.removeAttribute('inert');
            leaving.delete(item.key);
          } else {
            element.insertAdjacentHTML('beforeend', render(item));
            node = element.lastElementChild;
            if (fade) node.animate([{opacity:0},{opacity:1}], {duration:180,easing:'ease-out'});
          }
          nodes.set(item.key,node);
        }
        item.update?.(node);
      }
      for (const [key,node] of nodes) {
        if (next.has(key)) continue;
        nodes.delete(key);
        if (!fade) { node.remove(); continue; }
        node.setAttribute('inert','');
        leaving.set(key,node);
        const animation = node.animate([{opacity:1},{opacity:0}], {duration:150,easing:'ease-out',fill:'forwards'});
        animation.onfinish = () => {
          if (leaving.get(key) !== node) return;
          leaving.delete(key);
          node.remove();
        };
      }
    },
    clear() {
      element.replaceChildren();
      nodes.clear();
      leaving.clear();
    }
  };
}

function createState(svg) {
  return {
    markers: mapLayer(svg.querySelector('.atlas-markers')),
    cells: mapLayer(svg.querySelector('.atlas-cells')),
    boundaries: mapLayer(svg.querySelector('.atlas-neighborhoods')),
    labels: mapLayer(svg.querySelector('.atlas-neighborhood-labels'))
  };
}

function pinMarker(pin, selected) {
  return {
    key:pin.position, pin, selected,
    update(node) {
      if (node.classList.contains('selected') === selected) return;
      node.classList.toggle('selected',selected);
      if (selected) node.parentNode.append(node);
    }
  };
}

function markerHTML({pin,selected}, escapeHTML) {
  const name = escapeHTML(pin.row[0]);
  return `<g class="atlas-pin${selected ? ' selected' : ''}" transform="translate(${pin.x} ${pin.y})" data-pin="${pin.position}" tabindex="0" role="button" aria-label="${name}"><circle class="atlas-pin-glow"/><circle class="atlas-pin-hit"/><circle class="atlas-pin-dot"/><title>${name}</title></g>`;
}

function cellPins(pins, size) {
  const cells = new Map();
  for (const pin of pins) {
    const key = `${Math.floor(pin.x/size)},${Math.floor(pin.y/size)}`;
    let cell = cells.get(key);
    if (!cell) {
      cell = {x:0,y:0,pins:[]};
      cells.set(key,cell);
    }
    cell.x += pin.x;
    cell.y += pin.y;
    cell.pins.push(pin);
  }
  return cells;
}

function cellMarker(key, cell, density, units) {
  const count = cell.pins.length;
  const x = unitRound(cell.x/count), y = unitRound(cell.y/count);
  const radius = density ? 16+Math.min(10,Math.sqrt(count)*1.4) : 7+Math.min(10,Math.sqrt(count)*1.25);
  const r = unitRound(radius*units);
  return {key,x,y,r,density,opacity:Math.min(.75,.13+Math.sqrt(count)*.11),update(node) {
    const dot = node.querySelector('circle');
    if (Number(dot.getAttribute('r')) !== r) dot.setAttribute('r',r);
  }};
}

function cellHTML({x,y,r,density,opacity}) {
  return `<g class="atlas-cell ${density ? 'atlas-density-cell' : 'atlas-group-cell'}" data-map-x="${x}" data-map-y="${y}" transform="translate(${x} ${y})" role="button" tabindex="0" aria-label="이 위치 확대"><circle r="${r}"${density ? ` opacity="${opacity}"` : ''}/></g>`;
}

function drawNeighborhoods(svg, state, features, view, baseUnits, units, level, fade, escapeHTML) {
  if (state.features !== features || state.labelLevel !== level || state.labelUnits !== baseUnits) {
    const placed = [];
    const labelUnits = baseUnits/labelStep**level;
    if (features?.length) {
      features.forEach(([name,x,y],key) => {
        if (placed.some(other => Math.abs(other.x-x) < 55*labelUnits && Math.abs(other.y-y) < 20*labelUnits)) return;
        placed.push({key,name,x,y});
      });
    }
    Object.assign(state,{features,labelLevel:level,labelUnits:baseUnits,placed});
  }
  const left = view.x-42*units, right = view.x+view.width+42*units;
  const top = view.y-42*units, bottom = view.y+view.height+42*units;
  const paths = [];
  if (view.scale >= neighborhoodScale) {
    features?.forEach(([name,,, [l,t,r,b],path],key) => {
      if (l < right && r > left && t < bottom && b > top) paths.push({key,name,path});
    });
  }
  const showLabels = view.scale >= neighborhoodLabelScale && paths.length > 0;
  const labels = showLabels ? state.placed.filter(({x,y}) => x >= left && x <= right && y >= top && y <= bottom) : [];
  const districtLabels = svg.querySelector('.atlas-district-labels');
  districtLabels.classList.toggle('is-muted',showLabels);
  state.boundaries.update(paths, ({key,name,path}) =>
    `<path class="atlas-neighborhood" style="fill:${key % 3 === 2 ? '#d9e8c9' : key % 4 === 1 ? '#b3d6c1' : '#c3debd'}" fill-rule="evenodd" d="${path}"><title>${escapeHTML(name)}</title></path>`);
  state.labels.update(labels, ({name,x,y}) =>
    `<text class="district-label" x="${x}" y="${y}">${escapeHTML(name)}</text>`, fade || (!reducedMotion.matches && state.showLabels !== showLabels));
  state.showLabels = showLabels;
}

export function drawAtlasDetails(svg, view, features, pins, activePin, mode, escapeHTML) {
  const units = 1/(svg.getScreenCTM()?.a || 1);
  const baseUnits = unitRound(units*view.scale);
  let state = layerStates.get(svg);
  if (!state) {
    state = createState(svg);
    layerStates.set(svg,state);
  }

  const exponent = Math.log(view.scale)/Math.log(labelStep);
  const previousLevel = state.level ?? Math.floor(exponent);
  let level = previousLevel;
  if (exponent >= previousLevel+1.10) level = Math.floor(exponent-.10);
  if (exponent < previousLevel-.10) level = Math.max(0,Math.floor(exponent+.10));
  const fade = state.level !== undefined && level !== state.level && !reducedMotion.matches;
  if (state.pins !== pins) {
    state.markers.clear();
    state.cells.clear();
    state.bins = undefined;
    state.pins = pins;
  }
  state.level = level;
  svg.style.setProperty('--atlas-world-unit', units+'px');
  svg.style.setProperty('--atlas-pin-radius',Math.min(5.1,2.1+Math.log2(view.scale))*units+'px');
  drawNeighborhoods(svg,state,features,view,baseUnits,units,level,fade,escapeHTML);

  const padding = 50*units;
  const visible = (x,y) => x >= view.x-padding && x <= view.x+view.width+padding &&
    y >= view.y-padding && y <= view.y+view.height+padding;
  const density = mode === 'density' && pins.length >= 35 && view.scale < 3.2;
  const grouped = mode === 'groups' && view.scale < 8;
  const limit = mode === 'ranked' && view.scale < 8 ? (view.scale < 2 ? 12 : view.scale < 4 ? 42 : 95) : pins.length;
  const markers = [];
  const cells = [];
  if (density || grouped) {
    const size = baseUnits*(density ? 16 : 30)/labelStep**level;
    if (state.binSize !== size || !state.bins) {
      state.bins = cellPins(pins,size);
      state.binSize = size;
    }
    for (const [key,cell] of state.bins) {
      if (grouped && cell.pins.length === 1) {
        const [pin] = cell.pins;
        if (pin.position !== activePin && visible(pin.x,pin.y)) markers.push(pinMarker(pin,false));
      } else {
        const marker = cellMarker(`${mode}:${size}:${key}`,cell,density,units);
        if (visible(marker.x,marker.y)) cells.push(marker);
      }
    }
  } else {
    for (let index = 0; index < limit; index++) {
      const pin = pins[index];
      if (pin.position !== activePin && visible(pin.x,pin.y)) markers.push(pinMarker(pin,false));
    }
  }
  const selected = pins.find(pin => pin.position === activePin);
  if (selected && visible(selected.x,selected.y)) markers.push(pinMarker(selected,true));
  state.cells.update(cells,cellHTML);
  state.markers.update(markers, marker => markerHTML(marker,escapeHTML));
}
