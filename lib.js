export function validNumberSet(numbers, count = 6) {
  return Number.isInteger(count) && count >= 1 && count <= 45 && Array.isArray(numbers) && numbers.length === count && new Set(numbers).size === count && numbers.every(n => Number.isInteger(n) && n >= 1 && n <= 45);
}

export function validateDraw(draw) {
  if (!Number.isInteger(draw.drawNo) || draw.drawNo < 1) return '회차는 1 이상의 정수로 입력해 주세요.';
  if (!validNumberSet(draw.numbers)) return '당첨번호는 1~45 사이의 서로 다른 숫자 6개여야 해요.';
  if (!Number.isInteger(draw.bonusNo) || draw.bonusNo < 1 || draw.bonusNo > 45 || draw.numbers.includes(draw.bonusNo)) return '보너스 번호는 당첨번호와 다른 1~45 사이의 숫자여야 해요.';
  if (typeof draw.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(draw.date) || !Number.isFinite(Date.parse(draw.date)) || new Date(draw.date).toISOString().slice(0, 10) !== draw.date) return '올바른 추첨일을 입력해 주세요.';
  return '';
}

export function getFrequency(draws) {
  const counts = Array.from({ length: 45 }, (_, i) => ({ number: i + 1, count: 0 }));
  for (const draw of draws) for (const number of draw.numbers) counts[number - 1].count++;
  return counts;
}

export function randomInt(max, cryptoSource = globalThis.crypto) {
  const limit = 4294967296 - (4294967296 % max);
  const buffer = new Uint32Array(1);
  do { cryptoSource.getRandomValues(buffer); } while (buffer[0] >= limit);
  return buffer[0] % max;
}

export function pickNumbers(mode = 'random', draws = [], count = 6) {
  if (!Number.isInteger(count) || count < 1 || count > 45) throw new RangeError('Pick count must be an integer from 1 to 45.');
  const counts = getFrequency(draws);
  const maxCount = Math.max(...counts.map(n => n.count));
  const pool = counts.map(n => ({ number: n.number, weight: mode === 'hot' ? n.count + 1 : mode === 'cold' ? maxCount - n.count + 1 : 1 }));
  const result = [];
  while (result.length < count) {
    let cursor = randomInt(pool.reduce((sum, n) => sum + n.weight, 0));
    const index = pool.findIndex(n => (cursor -= n.weight) < 0);
    result.push(pool.splice(index, 1)[0].number);
  }
  return result;
}

export function ballColor(number) {
  return number <= 10 ? 'yellow' : number <= 20 ? 'blue' : number <= 30 ? 'coral' : number <= 40 ? 'slate' : 'green';
}

export const ballPalettes = {
  yellow: ['#ffe390', '#f4b900', '#a56900'],
  blue: ['#75b9ff', '#1969dd', '#082c7b'],
  coral: ['#ff827e', '#e23c3e', '#7d101b'],
  slate: ['#777c87', '#303746', '#0c1017'],
  green: ['#65e1a1', '#149752', '#064b2c'],
};
