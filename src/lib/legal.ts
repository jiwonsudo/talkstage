// 약관·개인정보처리방침과 동의에 쓰는 사실(운영자, 외부로 보내는 정보). 서버와 화면이 같이 써요.
// 여기 적힌 내용은 실제 동작과 같아야 해요: 보내는 곳·항목·보관 기간을 바꾸면 VERSION 을 올려 다시 동의받으세요.

/** 처리방침에 공개하는 운영자. email 이 비어 있거나 학습 사용을 끄지 않았으면 약관·방침과 가입 동의를 아직 공개하지 않아요. */
export const OPERATOR = { name: '정지원', email: 'gomintafa@gmail.com' };
/** ElevenLabs 계정의 Data use 에서 학습 사용을 껐는지(2026-12-24 운영자가 끔). 다시 켜면 false 로 바꿔야 해요. 방침의 "학습에 쓰지 않아요"가 여기에 달려 있어요. */
export const STT_TRAINING_OFF: boolean = true;
export const LEGAL_READY = !!OPERATOR.email && STT_TRAINING_OFF;
export const TERMS_VERSION = '2026-12-24';
/** 받아쓰기 업체(ElevenLabs) 약관이 만 18세 미만 이용을 금지해서 서비스 전체를 만 18세부터로 둬요. */
export const MIN_AGE = 18;

export type TransferKind = 'browser_stt' | 'elevenlabs' | 'anthropic';
/** 개인정보 보호법 제28조의8 제2항이 정한 고지 항목 */
export type Transfer = { version: string; title: string; to: string; contact: string; country: string; items: string; how: string; purpose: string; keep: string; refuse: string };
export const TRANSFERS: Record<TransferKind, Transfer> = {
  browser_stt: {
    version: '1', title: '녹화 중 음성 받아쓰기',
    to: '쓰는 브라우저의 회사(Chrome은 Google LLC, Edge는 Microsoft Corporation)', contact: 'policies.google.com/privacy · privacy.microsoft.com',
    country: '미국 등 그 회사의 서버가 있는 나라', items: '녹화 중 마이크로 들어온 음성',
    how: '녹화하는 동안 브라우저가 암호화 통신으로 바로 보냄(Talkstage 서버를 거치지 않음)',
    purpose: '음성을 글로 바꾸기', keep: '각 회사의 개인정보처리방침에 따름',
    refuse: '동의하지 않아도 리허설할 수 있어요. 다만 군더더기 말·내용 구조·말한 내용 코칭은 볼 수 없어요.',
  },
  elevenlabs: {
    version: '1', title: '녹화 뒤 음성 받아쓰기',
    to: 'Eleven Labs Inc.(ElevenLabs)', contact: 'dpo@elevenlabs.io',
    country: '미국', items: '녹화한(또는 올린) 영상의 음성. 영상 화면은 보내지 않음',
    how: '녹화가 끝난 뒤 Talkstage 서버를 거쳐 암호화 통신으로 보냄',
    purpose: `음성을 글로 바꾸기${STT_TRAINING_OFF ? '. ElevenLabs의 AI 학습에는 쓰지 않도록 설정했어요' : '. ElevenLabs가 서비스 개선과 AI 학습에 쓸 수 있음'}`, keep: '받아쓴 뒤에도 ElevenLabs의 보관 정책에 따라 남을 수 있음(Talkstage 서버에는 저장하지 않음)',
    refuse: '동의하지 않아도 리허설할 수 있어요. 다만 군더더기 말·내용 구조·말한 내용 코칭은 볼 수 없어요.',
  },
  anthropic: {
    version: '1', title: 'AI 코칭',
    to: 'Anthropic, PBC', contact: 'privacy@anthropic.com',
    country: '미국', items: '대본, 받아쓴 말, 리허설 제목·핵심 메시지·원하는 결과, 발표 상황과 시간',
    how: 'AI 코칭을 누를 때 Talkstage 서버를 거쳐 암호화 통신으로 보냄',
    purpose: '생성형 AI(Claude)로 코칭 글 만들기. AI 학습에는 쓰지 않음', keep: '원칙적으로 30일 안에 삭제. 이용 정책 위반 확인이나 법에 따라 더 보관될 수 있음',
    refuse: '동의하지 않아도 리허설과 점수·기본 코칭은 그대로 쓸 수 있어요. AI 코칭만 받을 수 없어요.',
  },
};
export const TRANSFER_KINDS = Object.keys(TRANSFERS) as TransferKind[];

/** 계정(user_metadata.consent)에 남기는 동의 기록 */
export type Consent = { terms?: { v: string; at: string; age: number }; transfers?: Partial<Record<TransferKind, { v: string; at: string }>> };
type Meta = { user_metadata?: Record<string, unknown> | null };
const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});

export const readConsent = (u: Meta | null | undefined): Consent => obj(u?.user_metadata?.consent) as Consent;
export const hasTerms = (c: Consent) => c.terms?.v === TERMS_VERSION && (c.terms.age ?? 0) >= MIN_AGE;
export const hasTransfer = (c: Consent, kind: TransferKind) => obj(c.transfers)[kind] !== undefined && c.transfers?.[kind]?.v === TRANSFERS[kind].version;
export const termsNow = () => ({ v: TERMS_VERSION, at: new Date().toISOString(), age: MIN_AGE });
/** 동의를 더하거나(on) 거둔(off) 새 기록 */
export function withTransfer(c: Consent, kind: TransferKind, on: boolean): Consent {
  const transfers = { ...c.transfers };
  if (on) transfers[kind] = { v: TRANSFERS[kind].version, at: new Date().toISOString() }; else delete transfers[kind];
  return { ...c, transfers };
}
