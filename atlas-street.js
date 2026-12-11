const mapStyle = 'https://tiles.openfreemap.org/styles/liberty';
const shopSource = 'lottery-shops';
const selectedSource = 'selected-shop';
const groupedSource = 'lottery-shop-groups';
const empty = {type:'FeatureCollection',features:[]};
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const densityMinPins = 35;
const firstPinZoom = 10.6;
const closePinZoom = 11.8;
const singleShopLayers = ['shop-active','shop-dot','shop-group-dot'];
let library;
let koreaExtent;

function loadLibrary() {
  if (!library) {
    const stylesheet = document.createElement('link');
    stylesheet.rel = 'stylesheet';
    stylesheet.href = '/vendor/maplibre/maplibre-gl.css';
    document.head.append(stylesheet);
    library = import('./vendor/maplibre/maplibre-gl-csp.js').then(() => {
      const sdk = globalThis.maplibregl;
      sdk.setWorkerUrl(new URL('./vendor/maplibre/maplibre-gl-csp-worker.js',import.meta.url).href);
      return sdk;
    }).catch(error => {
      stylesheet.remove();
      library = undefined;
      throw error;
    });
  }
  return library;
}

function points(pins) {
  return {
    type:'FeatureCollection',
    features:pins.map(({position,coordinates},index) => ({
      type:'Feature', id:position, properties:{position,rank:index+1},
      geometry:{type:'Point',coordinates}
    }))
  };
}

function homeBounds([x,y,sx,sy]) {
  return [[-x/sx,(y-450)/sy],[(420-x)/sx,y/sy]];
}

function loadKoreaExtent() {
  koreaExtent ??= fetch('/data/korea-map-extent.json').then(response => {
    if (!response.ok) throw new Error('Korea map extent unavailable');
    return response.json();
  }).catch(error => {
    koreaExtent = undefined;
    throw error;
  });
  return koreaExtent;
}

function koreanStyle(style, mask) {
  for (const layer of style.layers) {
    const field = layer.layout?.['text-field'];
    if (field && JSON.stringify(field).includes('name:nonlatin')) {
      layer.layout['text-field'] = ['coalesce',['get','name:ko'],['get','name:nonlatin'],['get','name'],['get','name:latin']];
    }
  }
  const water = style.layers.find(layer => layer.id === 'water')?.paint?.['fill-color'];
  style.sources['outside-korea'] = {type:'geojson',data:mask,maxzoom:14,tolerance:.1};
  style.layers.push({id:'outside-korea',source:'outside-korea',type:'fill',paint:{
    'fill-color':water ?? '#9ebdff',
    'fill-antialias':false
  }});
  return style;
}

function zoomSize(small, large) {
  return ['interpolate',['linear'],['zoom'],8,small,15,large];
}

function addShops(map, pins) {
  const data = points(pins);
  map.addSource(shopSource,{type:'geojson',data,maxzoom:20});
  map.addSource(groupedSource,{type:'geojson',data,cluster:true,clusterRadius:33,clusterMaxZoom:13,maxzoom:20});
  map.addSource(selectedSource,{type:'geojson',data:empty});
  const label = map.getStyle().layers.find(layer => layer.type === 'symbol');
  map.addLayer({id:'shop-density',type:'circle',source:shopSource,maxzoom:closePinZoom,paint:{
    'circle-color':'#197fe9',
    'circle-blur':.92,
    'circle-radius':['interpolate',['linear'],['zoom'],6,12,9,15,closePinZoom,20]
  }},label?.id);
  const dotPaint = {
    'circle-color':'#2365db','circle-radius':zoomSize(2.1,5.1),
    'circle-stroke-color':'#f2faff','circle-stroke-width':zoomSize(.75,1.5)
  };
  map.addLayer({id:'shop-dot',type:'circle',source:shopSource,paint:dotPaint});
  map.addLayer({id:'shop-group-dot',type:'circle',source:groupedSource,filter:['!',['has','point_count']],paint:dotPaint});
  map.addLayer({id:'shop-group',type:'circle',source:groupedSource,filter:['has','point_count'],paint:{
    'circle-color':'#2d78dc','circle-opacity':.78,
    'circle-radius':['step',['get','point_count'],8,6,10,18,13,60,16,150,20],
    'circle-stroke-color':'#e2f1ff','circle-stroke-width':1.6
  }});
  map.addLayer({id:'shop-active-halo',type:'circle',source:selectedSource,paint:{
    'circle-radius':14,'circle-color':'#41a7ff','circle-blur':.64,'circle-opacity':.34,
    'circle-stroke-color':'#1d7dff','circle-stroke-width':2.1,'circle-stroke-opacity':.68,
    'circle-radius-transition':{duration:0},
    'circle-opacity-transition':{duration:0},
    'circle-stroke-opacity-transition':{duration:0}
  }});
  map.addLayer({id:'shop-active',type:'circle',source:selectedSource,paint:{
    'circle-color':'#1247bf','circle-radius':7.3,'circle-stroke-color':'#e5f5ff','circle-stroke-width':2.2
  }});
}

export function mountStreetMap(element, {area, projection, onReady, onUnavailable, onSelect, onOverlap}) {
  const bounds = homeBounds(projection);
  const styleRequest = new AbortController();
  let map, disposed = false, ready = false, styleLoaded = false, tilesLoaded = false;
  let timer, popup, pulse, intersection;
  let pins = [], pinsByPosition = new Map();
  let currentStore, focusStore = false;
  let inView = false;
  let mode = 'density';

  function fitOptions() {
    return {padding:Math.min(36,Math.round(element.clientWidth*.1)),maxZoom:13,duration:reducedMotion.matches ? 0 : 420};
  }

  function animateGlow() {
    if (!currentStore || !inView || document.hidden || reducedMotion.matches || !element.isConnected || map.isMoving()) return;
    const phase = (performance.now()%1850)/1850;
    const expansion = 1-(1-phase)**1.7;
    const light = Math.min(1,phase/.09)*(1-phase)**1.6;
    map.setPaintProperty('shop-active-halo','circle-radius',10+expansion*21);
    map.setPaintProperty('shop-active-halo','circle-opacity',.52*light);
    map.setPaintProperty('shop-active-halo','circle-stroke-opacity',light);
  }

  function applyMode() {
    const density = mode === 'density' && pins.length >= densityMinPins;
    const grouped = mode === 'groups';
    const ranked = mode === 'ranked';
    map.setLayoutProperty('shop-density','visibility',density ? 'visible' : 'none');
    map.setLayoutProperty('shop-dot','visibility',grouped ? 'none' : 'visible');
    map.setLayoutProperty('shop-group-dot','visibility',grouped ? 'visible' : 'none');
    map.setLayoutProperty('shop-group','visibility',grouped ? 'visible' : 'none');
    if (density) {
      const intensity = Math.min(.18,.074*Math.sqrt(900/pins.length));
      map.setPaintProperty('shop-density','circle-opacity',['interpolate',['linear'],['zoom'],10.4,intensity,closePinZoom,0]);
    }
    const opacity = density ? ['interpolate',['linear'],['zoom'],firstPinZoom,0,closePinZoom,1] : 1;
    map.setPaintProperty('shop-dot','circle-opacity',opacity);
    map.setPaintProperty('shop-dot','circle-stroke-opacity',opacity);
    map.setPaintProperty('shop-dot','circle-radius',zoomSize(ranked ? 4.2 : 2.1,5.1));
    map.setFilter('shop-dot',ranked
      ? ['step',['zoom'],['<=',['get','rank'],12],11,['<=',['get','rank'],42],12,['<=',['get','rank'],95],14,true]
      : null);
  }

  function openDensity({x,y}, coordinates) {
    const northwest = map.unproject([x-24,y-24]);
    const southeast = map.unproject([x+24,y+24]);
    const nearby = pins.some(({coordinates:[lng,lat]}) =>
      lng >= northwest.lng && lng <= southeast.lng && lat <= northwest.lat && lat >= southeast.lat);
    if (nearby) map.easeTo({center:coordinates,zoom:closePinZoom,duration:reducedMotion.matches ? 0 : 420});
  }

  async function openGroup(group) {
    try {
      const zoom = await map.getSource(groupedSource).getClusterExpansionZoom(group.properties.cluster_id);
      if (!disposed && mode === 'groups') {
        map.easeTo({center:group.geometry.coordinates,zoom,duration:reducedMotion.matches ? 0 : 390});
      }
    } catch {}
  }

  function choose(position) {
    if (pinsByPosition.has(position)) onSelect(position);
  }

  function renderSelection() {
    if (!ready) return;
    popup?.remove();
    popup = undefined;
    const pin = pinsByPosition.get(currentStore?.position);
    map.getSource(selectedSource).setData(pin ? points([pin]) : empty);
    if (!pin) return;
    if (focusStore) {
      map.easeTo({center:pin.coordinates,zoom:Math.max(15.5,map.getZoom()),duration:reducedMotion.matches ? 0 : 480});
    }
    const content = document.createElement('div');
    content.className = 'atlas-map-popover';
    const name = document.createElement('strong');
    name.textContent = currentStore.name;
    const address = document.createElement('span');
    address.textContent = currentStore.address;
    content.append(name,address);
    popup = new globalThis.maplibregl.Popup({offset:14,closeOnClick:false,maxWidth:'230px',focusAfterOpen:false})
      .setDOMContent(content).setLngLat(pin.coordinates).addTo(map);
  }

  function setup() {
    if (!styleLoaded || !tilesLoaded || ready || disposed) return;
    clearTimeout(timer);
    ready = true;
    addShops(map,pins);
    applyMode();
    map.on('click', event => {
      const {x,y} = event.point;
      const densityOverview = mode === 'density' && pins.length >= densityMinPins && map.getZoom() <= firstPinZoom;
      const layers = mode === 'groups' ? ['shop-active','shop-group-dot'] : densityOverview ? ['shop-active'] : ['shop-active','shop-dot'];
      const picked = map.queryRenderedFeatures([[x-4,y-4],[x+4,y+4]],{layers});
      const stores = [...new Set(picked.map(feature => Number(feature.properties.position)))];
      if (stores.length > 1) onOverlap(stores);
      else if (stores.length) choose(stores[0]);
      else if (mode === 'groups') {
        const [group] = map.queryRenderedFeatures(event.point,{layers:['shop-group']});
        if (group) openGroup(group);
      } else if (densityOverview) openDensity(event.point,event.lngLat);
    });
    for (const layer of [...singleShopLayers,'shop-group']) {
      map.on('mouseenter',layer,() => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave',layer,() => { map.getCanvas().style.cursor = ''; });
    }
    intersection = new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; });
    intersection.observe(element);
    pulse = setInterval(animateGlow,60);
    onReady();
    map.resize();
    renderSelection();
  }

  function destroy() {
    if (disposed) return;
    disposed = true;
    styleRequest.abort();
    clearTimeout(timer);
    clearInterval(pulse);
    intersection?.disconnect();
    map?.remove();
  }

  function unavailable() {
    if (disposed || ready) return;
    destroy();
    onUnavailable();
  }

  timer = setTimeout(unavailable,10500);
  const style = fetch(mapStyle,{signal:styleRequest.signal}).then(response => {
    if (!response.ok) throw new Error('Map style unavailable');
    return response.json();
  });
  Promise.all([loadLibrary(),style,loadKoreaExtent()]).then(([sdk,style,extent]) => {
    if (disposed) return;
    map = new sdk.Map({
      container:element,style:koreanStyle(style,extent.mask),bounds,fitBoundsOptions:fitOptions(),
      maxBounds:extent.bounds,
      maxZoom:20,minZoom:5,renderWorldCopies:false,dragRotate:false,pitchWithRotate:false,touchPitch:false,
      attributionControl:{compact:true},localIdeographFontFamily:'sans-serif'
    });
    map.touchZoomRotate.disableRotation();
    map.getCanvas().setAttribute('aria-label',area+' 도로 및 판매점 지도');
    map.on('error', event => {
      if (!ready && !event.sourceId && !event.tile && !map.getStyle()?.layers?.length) unavailable();
    });
    map.on('sourcedata',event => {
      if (event.sourceId === 'openmaptiles' && event.tile?.state === 'loaded') {
        tilesLoaded = true;
        setup();
      }
    });
    map.once('load',() => {
      styleLoaded = true;
      setup();
    });
  }).catch(unavailable);

  return {
    destroy,
    setMode(nextMode) {
      mode = nextMode;
      if (ready) applyMode();
    },
    update(nextPins, store, focus = false) {
      if (pins !== nextPins) {
        pins = nextPins;
        pinsByPosition = new Map(pins.map(pin => [pin.position,pin]));
        if (ready) {
          const data = points(pins);
          map.getSource(shopSource).setData(data);
          map.getSource(groupedSource).setData(data);
          applyMode();
        }
      }
      currentStore = store;
      focusStore = focus;
      renderSelection();
    },
    zoom(action) {
      if (!ready) return;
      if (action === 'reset') map.fitBounds(bounds,fitOptions());
      else map.easeTo({zoom:map.getZoom()+(action === 'in' ? 1 : -1),duration:reducedMotion.matches ? 0 : 310});
    }
  };
}
