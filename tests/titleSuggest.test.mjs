import test from 'node:test';
import assert from 'node:assert/strict';
import { suggestTitles } from '../src/lib/rehearsal/titleSuggest.ts';

const all = ['졸업 발표', '카카오 면접', 'IR Demo', '중간 발표', '발표 연습'].map((title) => ({ title }));
const names = (q) => suggestTitles(all, q).map((p) => p.title);

test('비어 있으면 최근 3개, 이미 고른 제목이면 그걸 뺀 최근 3개', () => {
  assert.deepEqual(names(''), ['졸업 발표', '카카오 면접', 'IR Demo']);
  assert.deepEqual(names('졸업 발표'), ['카카오 면접', 'IR Demo', '중간 발표']);
});

test('적으면 그 말이 든 제목만, 앞부분이 같은 것 먼저. 띄어쓰기·대소문자 무시', () => {
  assert.deepEqual(names('발표'), ['발표 연습', '졸업 발표', '중간 발표']);
  assert.deepEqual(names('irdemo'), ['IR Demo']);
  assert.deepEqual(names('없는 제목'), []);
});

test('한글을 조합하는 중간에도 찾아요', () => {
  for (const q of ['ㅋ', '캌', '카캉', '카카오ㅁ', '카카옴']) assert.ok(names(q).includes('카카오 면접'), q);
  assert.ok(names('밢').includes('발표 연습'));
});
