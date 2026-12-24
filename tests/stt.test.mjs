import test from 'node:test';
import assert from 'node:assert/strict';
import { splitPoints, toTranscript } from '../src/lib/coach/serverStt.ts';

test('긴 소리는 최대 길이 안에서 조용한 곳을 골라 빈틈없이 나눠요', () => {
  const rate = 1000, x = new Float32Array(250 * rate).fill(0.5);
  x.fill(0, 112 * rate, 113 * rate);
  const p = splitPoints(x, rate, 120);
  assert.ok(p[0][1] >= 112 * rate && p[0][1] <= 113 * rate);
  assert.ok(p.every(([a, b], i) => b - a <= 120 * rate && a === (i ? p[i - 1][1] : 0)));
  assert.equal(p.at(-1)[1], x.length);
});
test('단어를 문장으로 묶고 시각을 지켜요', () => {
  const r = toTranscript([['안녕하세요.', 1, 1.5], ['어...', 2, 2.2], ['저희는', 2.3, 2.6], ['시작합니다', 4, 4.6]].map(([text, t0, t1]) => ({ text, t0, t1 })));
  assert.deepEqual(r.finals.map((f) => [f.text, f.t0]), [['안녕하세요.', 1], ['어... 저희는', 2], ['시작합니다', 4]]);
  assert.equal(r.via, 'server');
});
