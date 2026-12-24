'use client';
// 리포트 보관함: 다시 열어 볼 수 있게 리포트 전체를 이 기기(IndexedDB)에만 저장해요.
// 서버에는 지금처럼 점수만 있어요. 영상·음성은 용량이 커서 저장하지 않아요.
import type { Analysis } from '@/lib/coach/analysis';
import type { TalkCoach } from '@/lib/coach/rehearsalCoach';
import type { Setup } from '@/lib/coach/types';

export type SavedReport = { id: string; uid: string; at: number; title: string; setup: Setup; result: Analysis; coach: TalkCoach | null };

/** 보관 개수(요금표의 "리포트 보관"): 무료는 최근 3개, 유료는 전부 */
export const KEEP_FREE = 3, KEEP_PAID = Infinity;
const STORE = 'reports';

const open = () => new Promise<IDBDatabase>((res, rej) => {
  const q = indexedDB.open('talkstage', 1);
  q.onupgradeneeded = () => { q.result.createObjectStore(STORE, { keyPath: 'id' }); };
  q.onsuccess = () => res(q.result);
  q.onerror = () => rej(q.error);
});
async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((res, rej) => {
      const tx = db.transaction(STORE, mode), q = fn(tx.objectStore(STORE));
      tx.oncomplete = () => res(q.result);
      tx.onerror = tx.onabort = () => rej(tx.error);
    });
  } finally { db.close(); }
}

/** 이 계정의 리포트(최신순). 보관함을 못 쓰는 브라우저(시크릿 모드 등)면 빈 목록 */
export async function listReports(uid: string): Promise<SavedReport[]> {
  try { return (await run('readonly', (s) => s.getAll() as IDBRequest<SavedReport[]>)).filter((r) => r.uid === uid).sort((a, b) => b.at - a.at); }
  catch { return []; }
}
export async function getReport(uid: string, id: string): Promise<SavedReport | null> {
  try { const r = await run('readonly', (s) => s.get(id) as IDBRequest<SavedReport | undefined>); return r?.uid === uid ? r : null; }
  catch { return null; }
}
/** 저장하고 넘치는 오래된 리포트를 지워요. 실패해도 리포트 화면은 그대로 보여요. */
export async function saveReport(r: SavedReport, keep: number): Promise<boolean> {
  try {
    await run('readwrite', (s) => s.put(r));
    await removeReports((await listReports(r.uid)).slice(keep).map((x) => x.id));
    return true;
  } catch (e) { console.warn('리포트 보관 실패', e); return false; }
}
export async function saveCoach(uid: string, id: string, coach: TalkCoach) {
  const r = await getReport(uid, id);
  if (r) try { await run('readwrite', (s) => s.put({ ...r, coach })); } catch { /* 화면에는 그대로 보여요 */ }
}
export async function removeReports(ids: string[]) {
  for (const id of ids) try { await run('readwrite', (s) => s.delete(id)); } catch { /* 보관함이 없으면 지울 것도 없어요 */ }
}
export async function clearReports(uid: string) { await removeReports((await listReports(uid)).map((r) => r.id)); }
/** 같은 발표의 지난 리포트에서 정한 다음 목표 */
export async function lastGoal(uid: string, title: string): Promise<string> {
  return (await listReports(uid)).find((r) => r.title === title && r.coach)?.coach?.next.goal ?? '';
}
