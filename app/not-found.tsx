import Link from 'next/link';
export default function NotFound() {
  return <section className="page-panel"><p className="eyebrow">404 · NOT FOUND</p><h1>페이지를 찾을 수 없어요.</h1><p className="page-description">주소를 확인하거나 이벤트 홈으로 돌아가 주세요.</p><Link className="primary-button" href="/">홈으로 이동 →</Link></section>;
}
