import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { TransferTable } from '@/components/auth/ConsentProvider';
import { LEGAL_READY, MIN_AGE, OPERATOR, TERMS_VERSION, TRANSFERS, TRANSFER_KINDS } from '@/lib/legal';

export const metadata: Metadata = { title: '개인정보처리방침' };

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="legal-scroll"><table className="legal-tbl">
      <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>{rows.map((r) => <tr key={r[0]}>{r.map((c, i) => <td key={i}>{c}</td>)}</tr>)}</tbody>
    </table></div>
  );
}

export default function Privacy() {
  if (!LEGAL_READY && process.env.NODE_ENV !== 'development') notFound();
  const mail = OPERATOR.email || '(공개 전)';
  return (
    <section className="screen"><article className="page legal">
      <h1 className="title1">개인정보처리방침</h1>
      <p className="subtitle">시행일 {TERMS_VERSION} · Talkstage 운영자 {OPERATOR.name}</p>

      <div className="legal-key">
        <p><b>영상과 음성은 Talkstage 서버에 저장하지 않아요.</b> 얼굴과 자세는 이용자의 기기 안에서만 분석해요.</p>
        <p>음성 받아쓰기와 AI 코칭은 <b>따로 동의한 경우에만</b> 해외 회사로 보내요.</p>
        <p>개인정보를 팔거나 광고에 쓰지 않고, AI를 학습시키는 데도 쓰지 않아요.</p>
      </div>

      <h2>1. 처리하는 정보와 목적, 보유 기간</h2>
      <Table head={['언제', '항목', '목적', '근거', '보유 기간']} rows={[
        ['가입·로그인', '이메일, 이름, 비밀번호(암호화). 카카오·Google로 가입하면 그 서비스의 회원번호와 이용자가 제공에 동의한 이름·이메일·프로필 사진 주소', '본인 확인, 계정 관리', '계약 이행', '계정을 삭제할 때까지'],
        ['리허설', '제목, 발표 상황·자세, 항목별 점수, 먼저 고칠 점, 길이, 날짜', '기록과 변화 보여 주기', '계약 이행', '기록이나 계정을 삭제할 때까지'],
        ['이용 기록', '크레딧 사용, 받아쓰기에 쓴 시간, AI 코칭을 받은 여부, 요금제를 바꾼 이유, 동의한 시각', '크레딧 계산, 남용 방지, 동의 확인', '계약 이행', '계정을 삭제할 때까지'],
        ['지원 문의', '이메일, 문의 분류·내용', '답변', '동의', '계정을 삭제하거나 삭제를 요청할 때까지'],
        ['도입 문의', '소속, 이름, 이메일, 인원, 문의 내용', '상담과 견적', '동의', '상담이 끝나고 1년. 그전에 요청하면 바로'],
        ['접속', 'IP 주소, 브라우저 정보, 접속 시각', '보안, 오류 확인', '정당한 이익', '서버 회사(Vercel·Supabase)의 로그 보관 기간'],
      ]} />
      <p>“계약 이행”은 개인정보 보호법 제15조 제1항 제4호, “정당한 이익”은 제6호, “동의”는 제1호를 뜻해요. 베타 기간에는 결제를 받지 않아 새 결제 정보를 모으지 않아요.</p>

      <h2>2. 기기 안에서만 처리하는 정보</h2>
      <ul>
        <li><b>카메라 영상과 얼굴·자세 분석값:</b> 브라우저 안에서 시선, 고개, 어깨, 손의 위치를 재요. 누구인지 알아보거나 본인을 인증하는 데 쓰지 않고, 그런 특징 정보를 만들지 않아요. 서버로 보내지 않아요.</li>
        <li><b>녹화 영상:</b> 리포트를 보는 동안 브라우저 메모리에만 있고, 이용자가 저장하지 않으면 사라져요.</li>
        <li><b>대본, 자세한 리포트, AI 코칭 결과, 화면 설정:</b> 이 기기의 브라우저 저장 공간에 남아요. 계정을 삭제하면 그 기기의 리포트를 지우고, 나머지는 브라우저의 사이트 데이터 삭제로 지울 수 있어요.</li>
      </ul>

      <h2>3. 동의한 경우에만 해외로 보내는 정보</h2>
      <p>동의는 기능마다 따로 받고, 동의하지 않아도 리허설은 할 수 있어요. 근거는 개인정보 보호법 제28조의8 제1항 제1호(별도 동의)예요. <Link href="/me/account">계정 관리</Link>에서 언제든 거둘 수 있어요.</p>
      {TRANSFER_KINDS.map((k) => <div key={k} className="consent legal-tr"><h3>{TRANSFERS[k].title}</h3><TransferTable kind={k} /></div>)}

      <h2>4. 서비스를 돌리는 데 필요한 처리 위탁과 해외 보관</h2>
      <p>아래 회사의 서버가 해외에 있어서 이용자의 정보가 해외로 옮겨져요. 이용 계약을 지키는 데 필요한 위탁·보관이고, 근거는 제28조의8 제1항 제3호예요.</p>
      <Table head={['받는 곳(연락처)', '나라', '항목', '시기·방법', '목적', '보유 기간']} rows={[
        ['Supabase, Inc. (privacy@supabase.com)', '인도(뭄바이 데이터센터)', '1번 표의 가입·리허설·이용 기록·문의 정보, 접속 정보', '이용할 때마다 암호화 통신으로', '로그인과 데이터베이스 운영', '1번 표와 같음'],
        ['Vercel Inc. (privacy@vercel.com)', '미국', '접속 정보, 요청에 담긴 정보', '이용할 때마다 암호화 통신으로', '웹사이트와 서버 운영', '요청을 처리하는 동안. 접속 로그는 Vercel의 보관 기간'],
      ]} />
      <p>이 이전을 원하지 않으면 가입하지 않거나 계정 관리에서 계정을 삭제하면 돼요. 그러면 서비스를 쓸 수 없어요. 자세 인식 프로그램을 내려받을 때 jsDelivr와 Google의 파일 서버에 IP 주소가 전달되지만, 영상이나 분석값은 보내지 않아요.</p>

      <h2>5. 제3자 제공</h2>
      <p>3번처럼 이용자가 동의했거나 법에 근거한 요청이 있을 때를 빼고는 다른 곳에 제공하지 않아요.</p>

      <h2>6. 생성형 AI</h2>
      <ul>
        <li>AI 코칭은 Anthropic의 Claude를 써요. 입력한 대본과 받아쓴 말은 코칭을 만드는 동안만 다루고 Talkstage 서버에 저장하지 않아요.</li>
        <li>Talkstage는 입력한 내용과 결과를 AI 학습에 쓰지 않아서, 학습 거부를 따로 신청하지 않아도 돼요.</li>
      </ul>

      <h2>7. 파기</h2>
      <p>보유 기간이 끝나거나 목적을 이루면 바로 지워요. 계정을 삭제하면 데이터베이스의 계정·리허설·이용 기록·지원 문의가 함께 지워지고 되살릴 수 없어요. 서버 회사의 백업에 남은 사본은 그 백업의 보관 주기가 끝나면 지워져요. 다른 법에 따라 보관해야 하는 정보가 생기면 따로 나누어 보관하고 이 방침에 적을게요.</p>

      <h2>8. 이용자의 권리</h2>
      <ul>
        <li>개인정보의 열람, 정정, 삭제, 처리 정지, 동의 철회, 전송을 요구할 수 있어요. 이름 변경, 기록·계정 삭제, 동의 철회는 화면에서 바로 할 수 있고, 나머지는 {mail}로 요청해 주세요.</li>
        <li>요청을 받으면 본인인지 확인하고 10일 안에 답해요. 대리인은 위임장을 내고 요청할 수 있어요.</li>
        <li>만 {MIN_AGE}세 미만의 가입을 받지 않아요. 미만인 것을 알게 되면 계정과 정보를 지워요.</li>
      </ul>

      <h2>9. 쿠키와 저장 공간</h2>
      <p>로그인을 유지하는 쿠키와, 화면 설정·작성 중인 대본을 담는 브라우저 저장 공간만 써요. 광고나 방문 행동을 추적하는 도구는 쓰지 않아요. 브라우저 설정에서 쿠키를 막을 수 있지만, 막으면 로그인할 수 없어요.</p>

      <h2>10. 안전하게 지키는 방법</h2>
      <p>통신을 암호화하고, 비밀번호는 되돌릴 수 없게 암호화해 저장해요. 데이터베이스는 본인의 기록만 읽을 수 있게 막아 두고, 관리 권한은 운영자에게만 있어요.</p>

      <h2>11. 개인정보 보호책임자</h2>
      <p>{OPERATOR.name} · {mail}</p>
      <p>도움이 더 필요하면 아래 기관에 상담이나 분쟁 해결을 신청할 수 있어요.</p>
      <ul>
        <li>개인정보분쟁조정위원회 1833-6972 · kopico.go.kr</li>
        <li>개인정보침해신고센터 118 · privacy.kisa.or.kr</li>
        <li>대검찰청 1301 · spo.go.kr</li>
        <li>경찰청 182 · ecrm.police.go.kr</li>
      </ul>

      <h2>12. 방침을 바꿀 때</h2>
      <p>바뀌는 내용을 시행 7일 전부터 이 화면에 알리고, 중요한 변경은 30일 전부터 알려요. 해외로 보내는 정보가 바뀌면 다시 동의를 받아요.</p>
      <p className="legal-more"><Link href="/terms">이용약관 보기</Link></p>
    </article></section>
  );
}
