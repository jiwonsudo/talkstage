'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useAuth } from '@/components/auth/AuthProvider';
import { Report } from '@/components/rehearsal/Report';
import { practiceHref } from '@/lib/data/groups';
import { getReport, saveCoach, type SavedReport } from '@/lib/data/reportStore';
import { useRouter } from '@/lib/nav';
import { PURPOSE_BY_ID } from '@/lib/scenarios';

/** 이 기기에 저장된 지난 리포트 다시 보기(영상 없음) */
export default function SavedReportPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const uid = useAuth().user?.id;
  const [r, setR] = useState<SavedReport | null | undefined>(undefined);
  useEffect(() => {
    if (!uid) return;
    let live = true;
    getReport(uid, id).then((x) => { if (live) setR(x); });
    return () => { live = false; };
  }, [uid, id]);

  if (r === undefined) return <div className="page"><p className="subtitle">불러오는 중…</p></div>;
  const purpose = r && PURPOSE_BY_ID[r.setup.purposeId];
  if (!r || !purpose) {
    return (
      <div className="page">
        <h1 className="title">이 기기에 리포트가 없어요</h1>
        <p className="subtitle">리포트는 녹화한 기기의 브라우저에만 저장돼요. 점수는 내 리허설에서 볼 수 있어요.</p>
        <div className="next-actions"><Link className="btn" href="/me/rehearsals">내 리허설로</Link></div>
      </div>
    );
  }
  const again = () => router.push(`/rehearsal/new?purpose=${r.setup.purposeId}&posture=${r.setup.posture}&title=${encodeURIComponent(r.title)}&again=1`);
  return (
    <Report result={r.result} videoURL={null} rehearsalId={r.id} setup={r.setup} purpose={purpose} prev={null} history={[]}
      coach={r.coach} onCoach={(coach) => { setR({ ...r, coach }); void saveCoach(r.uid, r.id, coach); }}
      onRetry={again} onEdit={again} onHome={() => router.push(practiceHref(r.title))} />
  );
}
