import { ballColor, ballPalettes } from './lib.js';
import { Drum3D } from './drum3d.js';

function makeBallSurface(colors) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 120;
  const ctx = tile.getContext('2d');
  ctx.translate(60, 60);
  ctx.scale(3, 3);
  const gradient = ctx.createRadialGradient(-5, -6, 1, 0, 0, 14);
  gradient.addColorStop(0, colors[0]); gradient.addColorStop(.43, colors[1]); gradient.addColorStop(1, colors[2]);
  ctx.fillStyle = gradient;
  ctx.shadowColor = '#203c3540'; ctx.shadowBlur = 5; ctx.shadowOffsetY = 4;
  ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = '#fffdf4'; ctx.beginPath(); ctx.arc(0, 0, 8.2, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#00000022'; ctx.lineWidth = .5; ctx.stroke();
  ctx.fillStyle = '#ffffffb3'; ctx.beginPath(); ctx.ellipse(-5.3, -7.1, 3.8, 1.7, -.65, 0, Math.PI * 2); ctx.fill();
  return tile;
}

export class LotteryMachine {
  constructor(canvas) {
    this.canvas = canvas;
    try {
      this.drum = new Drum3D(canvas);
    } catch (error) {
      console.warn('3D drum unavailable', error);
      this.canvas = canvas.cloneNode(false);
      canvas.replaceWith(this.canvas);
      this.ctx = this.canvas.getContext('2d');
    }
    this.mixing = false;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const surfaces = this.drum ? {} : Object.fromEntries(Object.entries(ballPalettes).map(([color, shades]) => [color, makeBallSurface(shades)]));
    this.balls = Array.from({ length: 45 }, (_, i) => {
      const angle = Math.random() * Math.PI * 2;
      const z = Math.random() * 2 - 1;
      const radius = 119 * Math.cbrt(Math.random());
      const ring = radius * Math.sqrt(1 - z * z);
      return { n: i + 1, x: ring * Math.cos(angle), y: ring * Math.sin(angle), z: radius * z,
        vx: 0, vy: 0, vz: 0, r: 16, tilt: 0, spin: 0, surface: surfaces[ballColor(i + 1)] };
    });
    this.paintOrder = this.balls.slice();
    this.inside = this.balls.slice();
    this.previousFrame = performance.now();
    this.remainder = 0;
    this.shakeTime = 0;
    this.settleTime = 1;
    for (let i = 0; i < 150; i++) this.step(1 / 90);
    this.render = this.render.bind(this);
    this.frame = requestAnimationFrame(this.render);
    window.LuckyLab?.setShakeEnabled?.(true);
  }

  startMixing() {
    this.clearOutlet();
    this.mixing = true;
    for (const ball of this.balls) {
      const bearing = Math.random() * Math.PI * 2;
      const speed = 290 + Math.random() * 180;
      const vertical = -.25 - Math.random() * .7;
      const horizontal = speed * Math.sqrt(1 - vertical * vertical);
      ball.vx = horizontal * Math.cos(bearing);
      ball.vy = speed * vertical;
      ball.vz = horizontal * Math.sin(bearing);
      ball.spin = (Math.random() - .5) * 4;
    }
  }

  clearOutlet() {
    this.inside = this.balls.slice();
    if (this.drum) {
      this.drum.rack.reset();
      this.drum.needsRedraw = true;
    }
  }

  release(number, index, signal) {
    const ball = this.balls[number-1];
    this.inside = this.inside.filter(b => b !== ball);
    this.drum.needsRedraw = true;
    return this.drum.rack.release(ball,index,this.drum.poses[number-1],this.drum.camera,this.reduced,signal);
  }

  step(dt, time = this.previousFrame) {
    const lively = this.shakeTime > 0 || this.mixing;
    this.shakeTime = Math.max(0, this.shakeTime - dt);
    const drag = Math.exp(-(lively ? .10 : 1.25) * dt);
    const contact = this.drum?.rack.chamberContact(time);
    for (const ball of this.inside) {
      ball.vx *= drag;
      ball.vz *= drag;
      ball.vy = ball.vy * drag + 460 * dt;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      ball.z += ball.vz * dt;
      ball.tilt += ball.spin * dt;
      ball.spin *= drag;
    }
    for (let i = 0; i < this.inside.length; i++) {
      const a = this.inside[i];
      for (let j = i + 1; j < this.inside.length; j++) {
        const b = this.inside[j];
        const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
        const gap = a.r + b.r, squared = dx * dx + dy * dy + dz * dz;
        if (squared >= gap * gap) continue;
        const distance = Math.sqrt(squared);
        const nx = distance ? dx / distance : 1, ny = distance ? dy / distance : 0, nz = distance ? dz / distance : 0;
        const correction = (gap - distance) * .5;
        a.x -= nx * correction; a.y -= ny * correction; a.z -= nz * correction;
        b.x += nx * correction; b.y += ny * correction; b.z += nz * correction;
        const approach = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny + (a.vz - b.vz) * nz;
        if (approach <= 0) continue;
        const impulse = approach * (lively ? .96 : .55);
        a.vx -= nx * impulse; a.vy -= ny * impulse; a.vz -= nz * impulse;
        b.vx += nx * impulse; b.vy += ny * impulse; b.vz += nz * impulse;
      }
    }
    for (const ball of this.inside) {
      if (contact) {
        const dx = ball.x - contact.x, dy = ball.y + contact.y, dz = ball.z - contact.z;
        const gap = Math.hypot(dx,dy,dz);
        if (gap < ball.r * 2 && gap > .001) {
          const shift = (ball.r * 2 - gap) / gap;
          ball.x += dx * shift; ball.y += dy * shift; ball.z += dz * shift;
          const push = Math.min(110, (ball.r * 2 - gap) * 25) / gap;
          ball.vx += dx * push; ball.vy += dy * push; ball.vz += dz * push;
        }
      }
      const distance = Math.hypot(ball.x, ball.y, ball.z), limit = 143 - ball.r;
      if (distance <= limit) continue;
      const nx = ball.x / distance, ny = ball.y / distance, nz = ball.z / distance;
      ball.x = nx * limit; ball.y = ny * limit; ball.z = nz * limit;
      const normalSpeed = ball.vx * nx + ball.vy * ny + ball.vz * nz;
      if (normalSpeed <= 0) continue;
      const impulse = normalSpeed * (lively ? 1.94 : 1.18);
      ball.vx -= nx * impulse; ball.vy -= ny * impulse; ball.vz -= nz * impulse;
      if (this.mixing && ny > .48 && ball.vy > -360) {
        ball.vy = -360 - 100 * Math.random();
      }
      ball.spin = Math.max(-4, Math.min(4, (ball.vx * ny - ball.vy * nx) / 100));
    }
  }

  applyShake(x, y, z, dt) {
    const magnitude = Math.hypot(x, y, z);
    if (!Number.isFinite(magnitude) || !Number.isFinite(dt) || magnitude < 1.1) return;
    this.shakeTime = .9;
    this.settleTime = 3;
    const impulse = Math.min(1, 32 / magnitude) * 145 * Math.min(.065, Math.max(0, dt));
    for (const ball of this.inside) {
      ball.vx -= x * impulse;
      ball.vy += y * impulse;
      ball.vz -= z * impulse;
    }
  }

  stopMixing() {
    if (!this.mixing) return;
    this.mixing = false;
    this.settleTime = 3;
  }

  destroy() {
    window.LuckyLab?.setShakeEnabled?.(false);
    this.stopMixing();
    cancelAnimationFrame(this.frame);
    if (this.drum) {
      this.drum.destroy();
      const freshCanvas = this.canvas.cloneNode(false);
      delete freshCanvas.dataset.renderer;
      this.canvas.replaceWith(freshCanvas);
    }
  }

  render(time) {
    const ctx = this.ctx;
    const width = this.canvas.clientWidth || 480;
    const height = this.canvas.clientHeight || 400;
    const dt = Math.max(0, Math.min((time - this.previousFrame) / 1000, .06));
    this.previousFrame = time;
    this.frame = requestAnimationFrame(this.render);
    const moving = this.mixing || this.settleTime > 0;
    this.settleTime = Math.max(0, this.settleTime - dt);
    const animate = moving && (!this.reduced || this.shakeTime > 0);
    if (animate) {
      this.remainder += dt;
      while (this.remainder >= 1 / 90) {
        this.step(1 / 90, time - (this.remainder - 1 / 90) * 1000);
        this.remainder -= 1 / 90;
      }
    }
    if (this.drum) {
      if (animate || this.drum.width !== width || this.drum.height !== height || this.drum.needsRedraw) {
        this.drum.render(this.balls, width, height, animate ? dt : 0);
      }
      return;
    }
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);
    if (this.canvas.width !== pixelWidth || this.canvas.height !== pixelHeight) {
      this.canvas.width = pixelWidth;
      this.canvas.height = pixelHeight;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const scale = Math.min(width / 470, height / 395);
    ctx.translate(width / 2, height / 2 - 20 * scale);
    ctx.scale(scale, scale);
    const shadow = ctx.createRadialGradient(0, 181, 0, 0, 181, 155);
    shadow.addColorStop(0, '#1d5b3c25'); shadow.addColorStop(1, '#1d5b3c00');
    ctx.fillStyle = shadow; ctx.beginPath(); ctx.ellipse(0, 181, 158, 18, 0, 0, Math.PI * 2); ctx.fill();
    const stand = ctx.createLinearGradient(-50, 110, 60, 185);
    stand.addColorStop(0, '#7ea391'); stand.addColorStop(0.45, '#356c52'); stand.addColorStop(1, '#153f2c');
    ctx.fillStyle = stand; ctx.beginPath(); ctx.moveTo(-28, 117); ctx.lineTo(28, 117); ctx.lineTo(46, 169); ctx.lineTo(-46, 169); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.roundRect(-81, 162, 162, 23, [11,11,7,7]); ctx.fill();
    ctx.fillStyle = '#37684d'; ctx.beginPath(); ctx.ellipse(0, 164, 80, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.rotate(-0.35);
    ctx.strokeStyle = '#4e80646a'; ctx.lineWidth = 11; ctx.beginPath(); ctx.ellipse(0, -3, 162, 166, 0, 0.13, Math.PI - 0.13); ctx.stroke();
    ctx.restore();
    const glass = ctx.createRadialGradient(-65, -70, 5, 0, 0, 150);
    glass.addColorStop(0, '#ffffff95'); glass.addColorStop(0.7, '#d3eee22a'); glass.addColorStop(0.94, '#9ebca653'); glass.addColorStop(1, '#ffffffd9');
    ctx.fillStyle = glass; ctx.strokeStyle = '#ffffffcc'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, -3, 148, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.save(); ctx.beginPath(); ctx.arc(0, -3, 144, 0, Math.PI * 2); ctx.clip();
    this.paintOrder.sort((a, b) => a.z - b.z);
    for (const b of this.paintOrder) {
      const depthScale = 1 + b.z / 1050;
      const radius = b.r * depthScale;
      const halfTile = radius * 20 / 14;
      const x = b.x, y = b.y - 3;
      ctx.drawImage(b.surface, x - halfTile, y - halfTile, 2 * halfTile, 2 * halfTile);
      ctx.save(); ctx.translate(x, y); ctx.rotate(b.tilt);
      ctx.fillStyle = '#131820'; ctx.font = `700 ${radius * .78}px Arial`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(b.n, 0, .5);
      ctx.restore();
    }
    ctx.restore();
    const reflection = ctx.createLinearGradient(-100,-100,80,80); reflection.addColorStop(0,'#ffffff80');reflection.addColorStop(.35,'#ffffff05');reflection.addColorStop(1,'#ffffff00');
    ctx.fillStyle=reflection;ctx.beginPath();ctx.ellipse(-47,-43,70,92,.55,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#ffffffbd';ctx.lineWidth=5;ctx.lineCap='round';ctx.beginPath();ctx.arc(0,-3,137,Math.PI*1.1,Math.PI*1.39);ctx.stroke();
    ctx.strokeStyle='#ffffff60';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,-3,138,Math.PI*.05,Math.PI*.38);ctx.stroke();
    ctx.fillStyle='#f3f8f0';ctx.beginPath();ctx.arc(-151,47,10,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#557e62';ctx.lineWidth=3;ctx.stroke();
  }
}
