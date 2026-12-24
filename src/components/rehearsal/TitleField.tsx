'use client';
import { useEffect, useState, type RefObject } from 'react';
import { useAuth } from '@/components/auth/AuthProvider';
import { groupPractices, type Practice } from '@/lib/data/groups';
import { listRehearsals } from '@/lib/data/rehearsals';
import { suggestTitles } from '@/lib/rehearsal/titleSuggest';
import { PURPOSE_BY_ID } from '@/lib/scenarios';

type Props = { value: string; onChange: (v: string) => void; placeholder: string; error: string; inputRef: RefObject<HTMLInputElement | null> };

/** 리허설 제목 칸. 누르면 최근 발표, 적으면 자동완성을 보여 줘서 같은 제목으로 묶기 쉽게 해요. 기록이 없거나 못 불러오면 보통 입력 칸이에요. */
export function TitleField({ value, onChange, placeholder, error, inputRef }: Props) {
  const uid = useAuth().user?.id;
  const [all, setAll] = useState<{ uid: string; list: Practice[] } | null>(null);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(-1);
  useEffect(() => {
    if (!uid) return;
    let live = true;
    listRehearsals().then((r) => { if (live) setAll({ uid, list: groupPractices(r) }); }).catch(() => {});
    return () => { live = false; };
  }, [uid]);

  const mine = all && all.uid === uid ? all.list : [];
  const items = open ? suggestTitles(mine, value) : [];
  const recent = !value.trim() || mine.some((p) => p.title === value.trim());
  const show = items.length > 0;
  const close = () => { setOpen(false); setAt(-1); };
  const pick = (p: Practice) => { onChange(p.title.slice(0, 60)); close(); };

  function onKey(e: React.KeyboardEvent) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!show) { setOpen(true); return; }
      const d = e.key === 'ArrowDown' ? 1 : -1;
      setAt((i) => (i < 0 ? (d > 0 ? 0 : items.length - 1) : (i + d + items.length) % items.length));
    } else if (e.key === 'Enter' && show && items[at]) { e.preventDefault(); e.stopPropagation(); pick(items[at]); }
    else if (e.key === 'Escape' && show) { e.preventDefault(); e.stopPropagation(); close(); }
  }

  return (
    <div className="title-box">
      <label className={`field w-title${error ? ' is-bad' : ''}`}><span>리허설 제목 <em className="req">필수</em> <small>(같은 제목끼리 연습 기록이 모여요)</small></span>
        <input ref={inputRef} type="text" maxLength={60} required aria-required="true" aria-invalid={!!error || undefined} value={value} placeholder={placeholder}
          autoComplete="off" role="combobox" aria-autocomplete="list" aria-expanded={show} aria-controls="titleList" aria-activedescendant={show && items[at] ? `titleOpt${at}` : undefined}
          onChange={(e) => { onChange(e.target.value); setOpen(true); setAt(-1); }}
          onClick={() => setOpen(true)} onBlur={close} onKeyDown={onKey} />
        {error && <em className="field-err" role="alert">{error}</em>}
      </label>
      {show && (
        // 누르는 동안 입력 칸의 초점을 뺏지 않아야 목록이 먼저 닫히지 않아요
        <div className="menu title-menu" onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}>
          <small className="title-menu-h">{recent ? '최근 리허설' : '이 제목으로 이어서 연습'}</small>
          <div role="listbox" id="titleList" aria-label={recent ? '최근 리허설' : '비슷한 제목'}>
            {items.map((p, i) => (
              <button key={p.title} id={`titleOpt${i}`} type="button" role="option" tabIndex={-1} aria-selected={i === at} onClick={() => pick(p)}>
                <b>{p.title}</b>
                <small>{PURPOSE_BY_ID[p.last.purpose_id]?.label ?? '발표'} · {p.runs.length}회 · {new Date(p.last.created_at).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })}</small>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
