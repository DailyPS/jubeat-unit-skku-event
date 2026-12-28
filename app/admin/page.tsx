import Link from 'next/link';
import { PagePanel, PrototypeNotice } from '@/components/page-panel';

const items = [
  ['/admin/submissions', '제출물 검수', '참가자 인증 사진 확인 및 승인·반려'],
  ['/admin/content', '미션·퀴즈 관리', '스테이지, 패널 위치, 퀴즈 편집'],
  ['/admin/participants', '참가자 관리', '닉네임과 진행 현황 확인'],
];

export default function AdminPage() {
  return <PagePanel eyebrow="U'NIT CONTROL" title="운영진 대시보드" description="공용 PIN 확인 화면과 운영 통계가 들어갈 운영진 메인 페이지입니다.">
    <div className="admin-link-grid">{items.map(([href, title, text]) => <Link href={href} key={href}><strong>{title}</strong><span>{text}</span><b>열기 →</b></Link>)}</div>
    <PrototypeNotice />
  </PagePanel>;
}
