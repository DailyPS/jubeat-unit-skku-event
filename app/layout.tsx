import type { Metadata } from 'next';
import './globals.css';
import { SiteHeader } from '@/components/site-header';

export const metadata: Metadata = {
  title: "jubeat U'nit — Beginner Quest",
  description: '성균관대학교 리듬게임 커뮤니티의 유비트 입문 이벤트',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body>
        <div className="site-shell">
          <SiteHeader />
          <main className="main-content">{children}</main>
          <footer className="site-footer">
            <span>jubeat U&apos;nit Beginner Quest</span>
            <span>성균관대학교 리듬게임 커뮤니티 · 비공식 팬 이벤트</span>
          </footer>
        </div>
      </body>
    </html>
  );
}
