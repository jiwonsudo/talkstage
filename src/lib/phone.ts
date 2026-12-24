/** 폰 화면: 세로로 좁거나, 눕힌 폰(터치 + 낮은 높이). globals.css 의 "폰" 미디어 쿼리와 같은 값이에요. */
export const PHONE_MQ = '(max-width: 760px), (pointer: coarse) and (max-height: 500px)';
export const isPhone = () => matchMedia(PHONE_MQ).matches;

/** 눕힌 폰에서 앞 카메라 렌즈가 있는 쪽(폰 위쪽이 향한 방향). 세로면 null */
export function lensSide(): '왼쪽' | '오른쪽' | null {
  // 모니터·태블릿도 각도를 90으로 알려 주는 경우가 있어서 눕힌 폰에서만 봐요
  if (!matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 500px)').matches) return null;
  const a = screen.orientation?.angle;
  return a === 90 ? '왼쪽' : a === 270 ? '오른쪽' : null;
}
