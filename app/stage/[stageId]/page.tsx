import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PagePanel, PrototypeNotice } from '@/components/page-panel';

export default async function StagePage({ params }: { params: Promise<{ stageId: string }> }) {
  const { stageId } = await params;
  const id = Number(stageId);
  if (!Number.isInteger(id) || id < 1 || id > 4) notFound();

  return (
    <PagePanel eyebrow={`YOUR 4×4 PANEL · STAGE 0${id}`} title={`STAGE 0${id}`} description="이 주소는 개별 스테이지를 가리킵니다. 다음 작업에서 실제 4×4 미션 보드와 인증 흐름을 이 페이지로 이전합니다.">
      <div className="stage-preview-grid">
        {Array.from({ length: 16 }, (_, index) => <div className={[2, 7, 8, 11, 13, 14].includes(index) ? 'active' : ''} key={index}>{[2, 7, 8, 11, 13, 14].includes(index) ? 'MISSION' : ''}</div>)}
      </div>
      <PrototypeNotice />
      <div className="inline-links"><Link href={`/stage/${Math.max(1, id - 1)}`}>이전 단계</Link><Link href={`/stage/${Math.min(4, id + 1)}`}>다음 단계</Link></div>
    </PagePanel>
  );
}
