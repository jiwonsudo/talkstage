import test from 'node:test';
import assert from 'node:assert/strict';
const L = await import('../src/lib/legal.ts');

test('동의 기록이 없거나 이상하면 보내지 않아요', () => {
  for (const u of [null, {}, { user_metadata: null }, { user_metadata: { consent: 'x' } }, { user_metadata: { consent: { transfers: 'anthropic' } } }]) {
    const c = L.readConsent(u);
    for (const k of L.TRANSFER_KINDS) assert.equal(L.hasTransfer(c, k), false);
    assert.equal(L.hasTerms(c), false);
  }
});
test('기능마다 따로 동의하고 거둘 수 있어요', () => {
  const a = L.withTransfer({ terms: L.termsNow() }, 'anthropic', true);
  assert.equal(L.hasTransfer(a, 'anthropic'), true);
  assert.equal(L.hasTransfer(a, 'elevenlabs'), false);
  const b = L.withTransfer(a, 'anthropic', false);
  assert.equal(L.hasTransfer(b, 'anthropic'), false);
  assert.equal(L.hasTransfer(a, 'anthropic'), true);
  assert.equal(L.hasTerms(b), true);
});
test('내용이 바뀌면(버전) 다시 동의받아요', () => {
  assert.equal(L.hasTransfer({ transfers: { anthropic: { v: '0', at: '' } } }, 'anthropic'), false);
  assert.equal(L.hasTerms({ terms: { v: '2020-01-01', at: '', age: 18 } }), false);
  assert.equal(L.hasTerms({ terms: { ...L.termsNow(), age: 14 } }), false);
});
