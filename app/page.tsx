import Link from 'next/link';
import { PagePanel, PrototypeNotice } from '@/components/page-panel';

export default function HomePage() {
  return (
    <>
      <section className="hero-card">
        <div>
          <p className="eyebrow">WELCOME TO U&apos;NIT</p>
          <h1>유비트, 처음이어도<br /><span>괜찮아!</span></h1>
          <p className="hero-copy">4×4 패널의 미션을 하나씩 클리어하고<br />jubeat의 재미를 발견해 보세요.</p>
          <Link className="primary-button" href="/stage/1">첫 번째 스테이지 보기 <span>→</span></Link>
        </div>
        <div className="hero-grid" aria-label="4 곱하기 4 패널 장식">
          {Array.from({ length: 16 }, (_, index) => <span className={ [2, 7, 8, 11, 13, 14].includes(index) ? 'lit' : ''} key={index}>{[2, 7, 8, 11, 13, 14].includes(index) ? '✦' : ''}</span>)}
        </div>
      </section>
      <PagePanel eyebrow="PROJECT STEP 01" title="Next.js 라우팅 준비" description="기존 프로토타입을 보존한 상태에서 페이지별 URL과 프로젝트 기본 구조를 마련하고 있습니다.">
        <PrototypeNotice />
      </PagePanel>
    </>
  );
}
