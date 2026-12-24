import type { AidId } from '@/lib/delivery';
import type { CatId, Outcome, PostureId } from '@/lib/scenarios';

/** focus 'none' = 딱 맞는 코칭 항목이 없음(가중치 없이 목표 문구만 리포트에 반영) */
export type CustomGoal = { label: string; focus: CatId | 'none'; cta: boolean };

/** 리허설 설정(마법사에서 고른 값) */
export type Setup = {
  purposeId: string;
  /** 직접 입력한 발표 유형 이름(유료). 없으면 기본 유형 이름 */
  purposeName?: string;
  posture: PostureId;
  outcomeIdxs: number[];
  outcomeIdx?: number;
  customGoal?: CustomGoal | null;
  targetSec: number;
  topic?: string;
  keyMessage?: string;
  profile?: Record<string, number> | null;
  outcomeText?: string;
  /** 대본(있으면). 리포트에서 실제로 말한 것과 비교해요 */
  script?: string;
  /** 지난 리포트에서 정한 이번 목표 한 가지 */
  goal?: string;
  /** 리포트 다시 하기에서 고른 집중 항목. 실시간 알림을 이 항목에만 띄워요. */
  focus?: CatId | null;
  /** 무엇을 보여 주며 발표하나요 / 어떤 면접 자리인가요. 없으면 목적의 기본값 */
  aid?: AidId;
  /** 무엇을 분석했나: 카메라로 녹화(기본) · 올린 영상 파일. 영상 파일은 서버 음성 인식(serverStt)으로만 받아써요. */
  source?: 'camera' | 'file';
  /** full = 영상+음성, voice = 카메라 없이 음성만(시선·자세·제스처·보여 주기는 분석 안 함) */
  mode?: RecordMode;
};
export type RecordMode = 'full' | 'voice';

export type PickedOutcome = Omit<Outcome, 'focus'> & { focus: Outcome['focus'] | 'none'; custom?: boolean };
export type Dir = 'low' | 'high' | 'ok' | null;
export type Status = 'good' | 'warn' | 'bad' | 'na';

export type Issue = { id: string; t0: number; t1: number; cat: CatId; sev: number; title: string; detail: string; reason?: string };
export type Check = { id: string; label: string; pass: boolean | null; detail: string; fix: string; evidence: string[] };

/** 항목별 결과. extra 는 항목마다 담는 값이 달라요(리포트 표시용). */
export type CatResult = {
  id: CatId;
  label: string;
  score: number | null;
  status: Status;
  dir: Dir;
  value: number | string | null;
  raw: number | null;
  target: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- 항목별로 모양이 다른 표시용 값
  extra: Record<string, any>;
};

export type Highlight = {
  kind: 'strength' | 'weakness';
  t0: number; t1: number;
  title: string;
  reasons: string[];
  cat: CatId | string;
  score?: number;
  issueId?: string;
  sev?: number;
};
