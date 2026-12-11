const width = 420;
const height = 450;
const maxScale = 24;

export function atlasViewport(element, onChange) {
  let scale = 1, x = 0, y = 0;
  let pointerMoved = false;
  let transition;
  const pointers = new Map();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  function update() {
    x = Math.max(0, Math.min(x, width - width/scale));
    y = Math.max(0, Math.min(y, height - height/scale));
    element.classList.toggle('is-zoomed', scale > 1);
    element.querySelector('svg')?.setAttribute('viewBox', [x,y,width/scale,height/scale].join(' '));
    onChange({scale,x,y,width:width/scale,height:height/scale});
  }

  function stopTransition() {
    if (!transition) return;
    cancelAnimationFrame(transition.frame);
    transition = undefined;
  }

  function changeView(nextScale, left, top, animated) {
    stopTransition();
    const nextX = Math.max(0,Math.min(left,width-width/nextScale));
    const nextY = Math.max(0,Math.min(top,height-height/nextScale));
    if (animated && !reducedMotion.matches) {
      const start = performance.now(), fromX = x, fromY = y, fromScale = scale;
      transition = {scale:nextScale,x:nextX,y:nextY};
      const tick = now => {
        const raw = Math.min(1, Math.max(0,(now-start)/265));
        const progress = 1-(1-raw)**3;
        scale = fromScale+(nextScale-fromScale)*progress;
        x = fromX+(nextX-fromX)*progress;
        y = fromY+(nextY-fromY)*progress;
        update();
        if (raw < 1) transition.frame = requestAnimationFrame(tick);
        else transition = undefined;
      };
      transition.frame = requestAnimationFrame(tick);
      return;
    }
    scale = nextScale;
    x = nextX;
    y = nextY;
    update();
  }

  function changeScale(multiplier, px = .5, py = .5, animated = false) {
    const base = transition ?? {scale,x,y};
    const next = Math.max(1,Math.min(maxScale,base.scale*multiplier));
    changeView(next,base.x+px*width*(1/base.scale-1/next),base.y+py*height*(1/base.scale-1/next),animated);
  }

  function origin(clientX, clientY) {
    const screen = element.querySelector('svg').getScreenCTM().inverse();
    const point = new DOMPoint(clientX,clientY).matrixTransform(screen);
    return [(point.x-x)*scale/width,(point.y-y)*scale/height];
  }

  function distance([a,b]) { return Math.hypot(a.x-b.x,a.y-b.y); }

  element.addEventListener('pointerdown', event => {
    if (!element.querySelector('.district-shape') || event.button !== 0 || pointers.size >= 2) return;
    stopTransition();
    if (pointers.size === 0) pointerMoved = false;
    pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
  });
  element.addEventListener('pointermove', event => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const old = [...pointers.values()];
    pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    if (old.length === 2) {
      const next = [...pointers.values()];
      const gap = distance(old);
      if (gap <= 0) return;
      const cx = (next[0].x+next[1].x)/2, cy = (next[0].y+next[1].y)/2;
      changeScale(distance(next)/gap,...origin(cx,cy));
      pointerMoved = true;
    } else if (scale > 1) {
      const transform = element.querySelector('svg').getScreenCTM();
      x -= (event.clientX-previous.x)/transform.a;
      y -= (event.clientY-previous.y)/transform.d;
      pointerMoved = true;
      update();
    }
  });
  for (const type of ['pointerup','pointercancel','pointerleave']) {
    element.addEventListener(type, event => pointers.delete(event.pointerId));
  }
  element.addEventListener('click', event => {
    if (!pointerMoved) return;
    pointerMoved = false;
    event.stopPropagation();
    event.preventDefault();
  },true);

  const resize = new ResizeObserver(() => {
    if (!element.isConnected) resize.disconnect();
    else if (element.querySelector('.district-shape')) update();
  });
  resize.observe(element);

  return {
    update,
    zoom: multiplier => changeScale(multiplier,.5,.5,true),
    focus(px, py, multiplier = 1) {
      const next = Math.min(maxScale,(transition?.scale ?? scale)*multiplier);
      changeView(next,px-width/(2*next),py-height/(2*next),true);
    },
    reset(animated = false) {
      pointers.clear();
      pointerMoved = false;
      if (animated) changeView(1,0,0,true);
      else { stopTransition(); scale = 1; x = 0; y = 0; }
    },
    reveal(px,py) {
      if (px >= x && px <= x+width/scale && py >= y && py <= y+height/scale) return;
      x = px-width/(2*scale);
      y = py-height/(2*scale);
      update();
    }
  };
}
