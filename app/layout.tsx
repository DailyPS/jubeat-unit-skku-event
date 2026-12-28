import type { Metadata } from 'next';
import { Suspense } from 'react';
import './globals.css';
import { EventAppShell } from '@/components/event-app-shell';

export const metadata: Metadata = {
  title: "jubeat U'nit — Beginner Quest",
  description: 'jubeat U\'nit 입문 이벤트 - 미션에 도전하고 유비트의 재미를 발견해보세요!',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Gmarket+Sans:wght@400;500;700&family=Pretendard:wght@400;500;600;700;800;900&display=swap" rel="stylesheet" />
        <meta name="theme-color" content="#ffda45" />
      </head>
      <body>
        <Suspense fallback={null}>
          <EventAppShell />
        </Suspense>
        {children}
      </body>
    </html>
  );
}
