import { validNumberSet } from './lib.js';

export function parseDrawScreenshot(value, archive) {
  const text = value.normalize('NFKC').replace(/(\d),(?=\d{3}(?:\s|회|$))/g, '$1')
    .replace(/당\s*첨\s*번\s*호/g, '당첨번호').replace(/보\s*너\s*스/g, '보너스');
  const roundMatches = [...new Set([...text.matchAll(/\b(\d{1,4})\s*회/g)].map(match => Number(match[1])))];
  if (roundMatches.length > 1) return {};
  const drawNo = roundMatches[0];
  const dateMatch = text.match(/\b(20\d{2})\s*[년./-]\s*(\d{1,2})\s*[월./-]\s*(\d{1,2})(?!\d)/);
  const date = dateMatch && dateMatch.slice(1).map((part, index) => index ? part.padStart(2, '0') : part).join('-');
  const known = archive.find(draw => draw.drawNo === drawNo || (!drawNo && draw.date === date));
  if (known && (!date || known.date === date)) return known;

  const lines = text.replace(/\b20\d{2}\s*[년./-]\s*\d{1,2}\s*[월./-]\s*\d{1,2}\s*일?/g, '\n')
    .replace(/\b\d{1,4}\s*회(?:차)?/g, '\n').split(/\r?\n/);
  const numeric = [];
  for (const line of lines) {
    const cleaned = line.replace(/당첨번호|보너스\s*번호|보너스|번호/g, '').trim();
    if (/^\+?[\d\s,|·()]+(?:\+\s*\d+)?$/u.test(cleaned)) numeric.push(cleaned);
    else if (numeric.at(-1) !== '') numeric.push('');
  }
  const groups = numeric.join('\n').split(/\n{2,}/);
  const candidates = new Map();
  for (const group of groups) {
    const parts = group.split('+');
    const found = (group.match(/\d+/g) ?? []).map(Number);
    if (parts.length === 2 && parts[1].match(/\d+/g)?.length !== 1) continue;
    if (parts.length > 2 || !validNumberSet(found, 7)) continue;
    const numbers = found.slice(0,6).sort((a,b) => a-b);
    candidates.set(numbers.join(',')+'+'+found[6], { numbers, bonusNo: found[6] });
  }
  return { drawNo, date, ...(candidates.size === 1 ? candidates.values().next().value : {}) };
}

function ballNumberStrip(image) {
  const reduced = document.createElement('canvas');
  const scale = Math.min(1, 1250/Math.max(image.width,image.height));
  const width = reduced.width = Math.round(image.width*scale);
  const height = reduced.height = Math.round(image.height*scale);
  const ctx = reduced.getContext('2d', {willReadFrequently:true});
  ctx.drawImage(image, 0, 0, width, height);
  const pixels = ctx.getImageData(0,0,width,height).data;
  const mask = new Uint8Array(width*height);
  for (let i = 0; i < mask.length; i++) {
    const [r,g,b] = [pixels[4*i],pixels[4*i+1],pixels[4*i+2]];
    const high = Math.max(r,g,b), low = Math.min(r,g,b);
    mask[i] = high-low > 28 || (low > 85 && high < 180) ? 1 : 0;
  }
  const pending = new Int32Array(mask.length);
  const balls = [];
  for (let pixel = 0; pixel < mask.length; pixel++) {
    if (!mask[pixel]) continue;
    mask[pixel] = 0;
    pending[0] = pixel;
    let length = 1, left = width, right = 0, top = height, bottom = 0;
    for (let index = 0; index < length; index++) {
      const next = pending[index], x = next%width, y = Math.floor(next/width);
      left = Math.min(left,x); right = Math.max(right,x);
      top = Math.min(top,y); bottom = Math.max(bottom,y);
      for (const adjacent of [x ? next-1 : -1,x+1<width ? next+1 : -1,next-width,next+width]) {
        if (mask[adjacent]) { mask[adjacent] = 0; pending[length++] = adjacent; }
      }
    }
    const w = right-left+1, h = bottom-top+1;
    const density = length/(w*h);
    if (w >= 12 && w <= width*.2 && w/h >= .72 && w/h <= 1.28 && density >= .25 && density <= .9) {
      balls.push({ x:(left+right)/2, y:(top+bottom)/2, w, h });
    }
  }
  const rows = new Map();
  for (const ball of balls) {
    const aligned = balls.filter(item => Math.abs(item.y-ball.y) < ball.h*.26 && item.h/ball.h>.75 && item.h/ball.h<1.33)
      .sort((a,b) => a.x-b.x);
    if (aligned.length === 7 && aligned.slice(1).every((item,i) => item.x-aligned[i].x > ball.w*.8)) {
      rows.set(aligned.map(item=>item.x).join(','), aligned);
    }
  }
  if (rows.size !== 1) return null;
  const strip = document.createElement('canvas');
  strip.width = 700; strip.height = 92;
  const box = strip.getContext('2d');
  box.fillStyle = '#fff'; box.fillRect(0,0,strip.width,strip.height);
  for (const [i,{x,y,w,h}] of rows.values().next().value.entries()) {
    const glyph = ctx.getImageData(Math.round(x-w*.33),Math.round(y-h*.32),Math.ceil(w*.66),Math.ceil(h*.64));
    let white = 0, black = 0;
    for (let q = 0; q < glyph.data.length; q += 4) {
      if (Math.min(...glyph.data.subarray(q,q+3)) > 205) white++;
      if (Math.max(...glyph.data.subarray(q,q+3)) < 88) black++;
    }
    const lightInk = white < glyph.width*glyph.height*.6 && white>black;
    for (let q = 0; q < glyph.data.length; q += 4) {
      const dark = lightInk ? Math.min(...glyph.data.subarray(q,q+3)) > 205 : Math.max(...glyph.data.subarray(q,q+3)) < 88;
      glyph.data[q] = glyph.data[q+1] = glyph.data[q+2] = dark ? 0 : 255;
      glyph.data[q+3] = 255;
    }
    const crop = document.createElement('canvas');
    crop.width = glyph.width; crop.height = glyph.height;
    crop.getContext('2d').putImageData(glyph,0,0);
    box.drawImage(crop,i*100+14,12,70,68);
  }
  return strip;
}

export async function readDrawScreenshot(file, archive, signal) {
  if (!file || file.size > 20 * 1024 * 1024) throw new Error('20MB 이하의 스크린샷을 선택해 주세요.');
  signal.throwIfAborted();
  if (!window.Tesseract) {
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = '/vendor/ocr/tesseract.min.js';
      script.onload = resolve;
      script.onerror = () => { script.remove(); reject(new Error('이미지 인식 도구를 열 수 없어요.')); };
      document.head.append(script);
    });
  }
  signal.throwIfAborted();
  const bitmap = await createImageBitmap(file);
  const image = document.createElement('canvas');
  const scale = Math.min(1, 2500/Math.max(bitmap.width, bitmap.height));
  image.width = Math.round(bitmap.width*scale);
  image.height = Math.round(bitmap.height*scale);
  image.getContext('2d').drawImage(bitmap, 0, 0, image.width, image.height);
  bitmap.close();

  const path = new URL('/vendor/ocr/', location.href);
  const worker = await window.Tesseract.createWorker(['kor', 'eng'], 1, {
    workerPath: new URL('worker.min.js', path).href,
    corePath: new URL('tesseract-core-lstm.wasm.js', path).href,
    langPath: path.href.slice(0, -1),
    workerBlobURL: false
  });
  let stop;
  const cancelled = new Promise((_, reject) => {
    stop = () => reject(signal.reason);
    signal.addEventListener('abort', stop, {once:true});
  });
  try {
    signal.throwIfAborted();
    await Promise.race([cancelled, worker.setParameters({tessedit_pageseg_mode: '11'})]);
    const {data} = await Promise.race([cancelled, worker.recognize(image)]);
    const result = parseDrawScreenshot(data.text, archive);
    if (result.numbers) return result;
    const strip = ballNumberStrip(image);
    if (!strip) return result;
    await Promise.race([cancelled, worker.setParameters({tessedit_pageseg_mode:'7', tessedit_char_whitelist:'0123456789 '})]);
    const numbers = await Promise.race([cancelled, worker.recognize(strip)]);
    const recognized = parseDrawScreenshot(numbers.data.text, []);
    return recognized.numbers ? {...result, numbers:recognized.numbers, bonusNo:recognized.bonusNo} : result;
  } finally {
    signal.removeEventListener('abort', stop);
    await worker.terminate();
  }
}
