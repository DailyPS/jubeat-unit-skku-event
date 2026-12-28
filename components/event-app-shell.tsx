'use client';

import Script from 'next/script';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';

export function EventAppShell() {
  const pathname = usePathname() || '/';
  const router = useRouter();

  useEffect(() => {
    const handleNavigate = (event: Event) => {
      const target = (event as CustomEvent<string>).detail;
      if (typeof target === 'string' && target.startsWith('/') && target !== window.location.pathname) {
        router.push(target);
      }
    };

    window.addEventListener('jubeat:navigate', handleNavigate);
    return () => window.removeEventListener('jubeat:navigate', handleNavigate);
  }, [router]);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('jubeat:route-change', { detail: pathname }));
  }, [pathname]);

  const handleScriptReady = () => {
    window.dispatchEvent(new CustomEvent('jubeat:route-change', { detail: window.location.pathname }));
  };

  return (
    <>
      <div className="app-shell" data-next-shell="true">
        <header className="topbar">
          <a className="brand" href="/" aria-label="jubeat U'nit 이벤트 홈">
            <span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>
            <span className="brand-word">jubeat <b>U&apos;nit</b></span>
          </a>
          <nav className="main-nav" aria-label="주 메뉴">
            <button className="nav-link active" data-route="home" type="button">CHALLENGE</button>
            <button className="nav-link" data-route="guide" type="button">HOW TO PLAY</button>
          </nav>
          <div className="top-actions">
            <span className="event-chip"><span className="live-dot" /> BEGINNER EVENT</span>
            <button className="admin-entry" id="adminEntry" type="button"><span className="admin-icon">▦</span><span>운영진</span></button>
          </div>
        </header>

        <main id="app" className="main-content" aria-live="polite" />

        <footer className="footer">
          <div className="footer-brand"><span className="mini-mark">U</span> jubeat U&apos;nit Beginner Quest</div>
          <span>성균관대학교 리듬게임 커뮤니티 · 비공식 팬 이벤트</span>
        </footer>
      </div>

      <div className="toast-region" id="toastRegion" aria-live="polite" aria-atomic="true" />
      <div className="modal-backdrop" id="modalBackdrop" hidden>
        <section className="modal" id="modal" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
          <button className="modal-close" id="modalClose" type="button" aria-label="닫기">×</button>
          <div id="modalContent" />
        </section>
      </div>
      <input type="file" id="globalFileInput" accept="image/*" hidden />

      <Script src="/prototype/app.js" strategy="afterInteractive" onReady={handleScriptReady} />
    </>
  );
}
