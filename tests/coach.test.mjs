import test from 'node:test';
import assert from 'node:assert/strict';
import { matchScript, normText, sayScore } from '@/lib/coach/scriptMatch';
import { groundCoach, locate, maskNumbers } from '@/lib/coach/rehearsalCoach';
import { contentAnalysis } from '@/lib/coach/analysis';
import { PURPOSE_BY_ID } from '@/lib/scenarios';

const seg = (...texts) => texts.map((text, i) => ({ t0: i * 6, t: i * 6 + 5, text }));
const SCRIPT = `안녕하세요. 저희는 발표 연습을 돕는 서비스를 만들었습니다.
사용자는 지난 석 달 동안 이십 퍼센트 늘었습니다.
기존 학원은 한 달에 삼십만 원이 듭니다.
저희는 같은 연습을 커피 한 잔 값으로 제공합니다.
이제 다음 단계로 2억 원 투자를 요청드립니다.`;

test('숫자 읽기와 표기를 같게 본다', () => {
  assert.equal(normText('이십 퍼센트'), normText('20%'));
  assert.equal(normText('2배'), normText('두 배'));
  assert.equal(normText('삼십만 원'), normText('30만원'));
});
test('그대로 말하면 전부 said', () => {
  const m = matchScript(SCRIPT, seg('안녕하세요 저희는 발표 연습을 돕는 서비스를 만들었습니다', '사용자는 지난 석달 동안 20% 늘었습니다 기존 학원은', '한 달에 30만 원이 듭니다 저희는 같은 연습을 커피 한잔 값으로 제공합니다', '이제 다음 단계로 2억 원 투자를 요청 드립니다'));
  assert.deepEqual(m.rows.map((r) => r.status), m.rows.map(() => 'said'));
  assert.equal(m.saidPct, 100);
  assert.deepEqual(m.rows.flatMap((r) => r.lost), []);
});
test('빼먹은 문장과 멈춘 곳을 찾는다', () => {
  const skip = matchScript(SCRIPT, seg('안녕하세요 저희는 발표 연습을 돕는 서비스를 만들었습니다', '저희는 같은 연습을 커피 한잔 값으로 제공합니다', '이제 다음 단계로 2억 원 투자를 요청드립니다'));
  assert.deepEqual(skip.rows.filter((r) => r.status === 'missed').map((r) => r.text.slice(0, 4)), ['사용자는', '기존 학']);
  assert.equal(skip.stoppedAt, null);
  const stop = matchScript(SCRIPT, seg('안녕하세요 저희는 발표 연습을 돕는 서비스를 만들었습니다', '사용자는 지난 석 달 동안 많이 늘었습니다'));
  assert.ok(stop.stoppedAt > 0);
  assert.ok(stop.saidPct < 60);
});
test('전혀 다른 말은 대본을 말한 걸로 치지 않는다', () => {
  const m = matchScript(SCRIPT, seg('오늘 날씨가 정말 좋네요 점심은 뭐 먹을까요 저는 김치찌개가 먹고 싶습니다', '지난 주말에는 친구들과 등산을 다녀왔는데 단풍이 아주 예뻤습니다'));
  assert.ok(m.rows.every((r) => r.status === 'missed'), JSON.stringify(m.rows));
});
test('따라 말하기 점수', () => {
  assert.ok(sayScore('전환율을 두 배로 올렸습니다.', '전환율을 2배로 올렸습니다') > 95);
  assert.ok(sayScore('전환율을 두 배로 올렸습니다.', '오늘 점심 뭐 먹지') < 20);
});
test('숫자를 바꿔 말하면 알려 준다', () => {
  const m = matchScript('기존 학원은 한 달에 30만 원이 듭니다.\n사용자는 지난 석 달 동안 20% 늘었습니다.', seg('기존 학원은 한 달에 삼십만 원이 듭니다', '사용자는 지난 석 달 동안 많이 늘었습니다'));
  assert.deepEqual(m.rows.map((r) => r.lost), [[], ['20%']]);
});
test('지어낸 인용과 숫자를 걷어 낸다', () => {
  const segs = [{ t: 3, text: '사용자가 20% 늘었습니다' }, { t: 9, text: '투자를 부탁드립니다' }];
  assert.equal(locate('투자를 부탁 드립니다.', segs), 9);
  assert.equal(locate('매출이 늘었습니다', segs), null);
  assert.equal(maskNumbers('20퍼센트 늘어 3억 원을 벌었습니다', segs[0].text), '20퍼센트 늘어 [숫자]억 원을 벌었습니다');
  const g = groundCoach({ keep: [{ quote: '없는 말입니다', why: '' }], fixes: [{ title: 'a', why: '', quote: '없는 말입니다', rewrite: '매출 50% 상승', how: '' }], missing: [], questions: [] }, segs, '');
  assert.equal(g.keep.length, 0);
  assert.equal(g.fixes[0].quote, '');
  assert.equal(g.fixes[0].rewrite, '매출 [숫자]% 상승');
});
const checks = (purpose, text) => Object.fromEntries(contentAnalysis(seg(...text), PURPOSE_BY_ID[purpose], { purposeId: purpose, posture: 'seated', outcomeIdxs: [0], targetSec: 60, keyMessage: '' }, 60).map((c) => [c.id, c.pass]));
test('숫자가 아닌 말을 숫자 근거로 세지 않는다', () => {
  assert.equal(checks('ir', ['저희 프로젝트의 배경을 기억해 주세요', '이 프로그램은 배울 것이 많습니다 추억도 많습니다']).numbers, false);
  assert.equal(checks('ir', ['사용자가 두 배로 늘었습니다', '매출은 삼억 원입니다']).numbers, true);
});
test('면접 자기소개만으로 결론·STAR 를 통과시키지 않는다', () => {
  const c = checks('interview', ['안녕하세요 저는 오늘 면접을 보러 온 김하늘입니다', '저는 어릴 때부터 성실하게 살았습니다 잘 부탁드립니다']);
  assert.equal(c.conclusionFirst, false);
  assert.equal(c.star, false);
});
