import Link from 'next/link';

const navItems = [
  { href: '/', label: 'CHALLENGE' },
  { href: '/guide', label: 'HOW TO PLAY' },
  { href: '/admin', label: 'ADMIN' },
];

export function SiteHeader() {
  return (
    <header className="topbar">
      <Link className="brand" href="/" aria-label="jubeat U'nit 이벤트 홈">
        <span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>
        <span className="brand-word">jubeat <b>U&apos;nit</b></span>
      </Link>
      <nav className="main-nav" aria-label="주 메뉴">
        {navItems.map((item) => (
          <Link className="nav-link" href={item.href} key={item.href}>{item.label}</Link>
        ))}
      </nav>
      <div className="top-actions">
        <span className="event-chip"><span className="live-dot" /> BEGINNER EVENT</span>
        <a className="admin-entry" href="/admin">운영진</a>
      </div>
    </header>
  );
}
