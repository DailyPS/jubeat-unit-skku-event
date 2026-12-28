import Link from 'next/link';

export function PagePanel({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <section className="page-panel">
      <p className="eyebrow">{eyebrow}</p>
      <h1>{title}</h1>
      <p className="page-description">{description}</p>
      {children}
    </section>
  );
}

export function PrototypeNotice() {
  return (
    <div className="notice-card">
      <strong>현재 단계: Next.js 프로젝트 골격 구성</strong>
      <p>기존 기능을 한 번에 옮기지 않고, URL 구조를 먼저 준비한 뒤 화면과 데이터 기능을 단계별로 이전합니다.</p>
      <Link className="text-link" href="/prototype/index.html">기존 동작 버전 열기 ↗</Link>
    </div>
  );
}
