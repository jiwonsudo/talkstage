import test from 'node:test';
import assert from 'node:assert/strict';
import { PURPOSES } from '../src/lib/scenarios.ts';
import { coachFor } from '../src/lib/coach/coach.ts';

test('말 빠르기 범위는 개인차를 담을 만큼 넓고, 대본 예상 시간 속도는 그 안에 있어요', () => {
  for (const p of PURPOSES) {
    const [lo, hi] = p.targets.spm;
    assert.ok(hi - lo >= 140, p.id);
    assert.ok(p.targets.read > lo && p.targets.read < hi, p.id);
  }
});

test('조금 느린 말투(면접 225음절)는 지적하지 않고, 많이 벗어날 때만 짚어요', () => {
  const p = PURPOSES.find((x) => x.id === 'interview');
  const say = (v) => {
    const [lo, hi] = p.targets.spm;
    const dir = v < lo ? 'low' : v > hi ? 'high' : 'ok';
    return coachFor({ id: 'pace', dir, value: v, raw: v, score: 80, extra: {} }, p, { posture: 'sit' }).headline;
  };
  assert.match(say(225), /듣기 편한 속도/);
  assert.match(say(170), /많이 느려요/);
  assert.match(say(390), /많이 빨라요/);
});
