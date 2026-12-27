import { Outlet, Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useState, useEffect } from 'react';
import { useUiStore } from '../stores/uiStore.js';
import GlobalSearch from './GlobalSearch.js';
import logo from '../assets/logo.png';

function MenuIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  );
}

function SearchIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4.35-4.35" />
    </svg>
  );
}

function ChevronUpIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="m6 15 6-6 6 6" />
    </svg>
  );
}

function ChevronDownIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export default function Layout() {
  const { t } = useTranslation();
  const location = useLocation();
  const { sidebarOpen, headerVisible, toggleSidebar, toggleHeader, theme } = useUiStore();
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const applyTheme = () => {
      const isDark =
        theme === 'dark' ||
        (theme === 'system' &&
          window.matchMedia('(prefers-color-scheme: dark)').matches);
      root.classList.toggle('dark', isDark);
    };
    applyTheme();
    if (theme === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener('change', applyTheme);
      return () => mq.removeEventListener('change', applyTheme);
    }
  }, [theme]);

  const navItems = [
    { path: '/', label: t('nav.dashboard') },
    { path: '/agents', label: t('nav.agents') },
    { path: '/skills', label: t('nav.skills') },
    { path: '/mcps', label: t('nav.mcps') },
    { path: '/projects', label: t('nav.projects') },
    { path: '/providers', label: t('nav.providers') },
    { path: '/tools', label: t('nav.tools') },
    { path: '/settings', label: t('nav.settings') },
  ];

  return (
    <div className="flex h-screen bg-gray-100 dark:bg-gray-900">
      {sidebarOpen && (
        <aside className="w-64 bg-white dark:bg-gray-800 shadow-lg">
          <div className="p-4 border-b dark:border-gray-700 flex items-center gap-2.5">
            <img src={logo} alt="Workspace Switch" className="h-8 w-8 object-contain" />
            <h1 className="text-xl font-bold text-gray-800 dark:text-gray-100">{t('app.title')}</h1>
          </div>
          <nav className="p-4">
            {navItems.map((item) => (
              <Link
                key={item.path}
                to={item.path}
                className={`block px-4 py-2 mb-2 rounded-lg transition-colors ${
                  location.pathname === item.path
                    ? 'bg-blue-500 text-white'
                    : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100'
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </aside>
      )}
      <div className="relative flex min-w-0 flex-1 flex-col">
        {headerVisible ? (
          <header className="bg-white dark:bg-gray-800 shadow-sm border-b dark:border-gray-700">
            <div className="px-6 py-4 flex items-center justify-between">
              <button
                type="button"
                onClick={toggleSidebar}
                title={sidebarOpen ? t('layout.hideSidebar') : t('layout.showSidebar')}
                aria-label={sidebarOpen ? t('layout.hideSidebar') : t('layout.showSidebar')}
                className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <MenuIcon className="h-5 w-5" />
              </button>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  className="px-3 py-1.5 text-sm text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-900 rounded-lg hover:bg-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  ⌘K {t('search.placeholder')}
                </button>
                <div className="text-sm text-gray-600 dark:text-gray-300">{t('app.description')}</div>
                <button
                  type="button"
                  onClick={toggleHeader}
                  title={t('layout.hideHeader')}
                  aria-label={t('layout.hideHeader')}
                  className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-gray-200"
                >
                  <ChevronUpIcon className="h-4 w-4" />
                </button>
              </div>
            </div>
          </header>
        ) : (
          <div className="absolute left-1/2 top-0 z-30 flex -translate-x-1/2 items-center gap-0.5 rounded-b-lg border border-t-0 border-gray-200 bg-white/95 px-1 py-0.5 shadow-sm backdrop-blur dark:border-gray-700 dark:bg-gray-800/95">
            <button
              type="button"
              onClick={toggleSidebar}
              title={sidebarOpen ? t('layout.hideSidebar') : t('layout.showSidebar')}
              aria-label={sidebarOpen ? t('layout.hideSidebar') : t('layout.showSidebar')}
              className="rounded-md p-1.5 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-gray-100"
            >
              <MenuIcon className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              title={t('search.title')}
              aria-label={t('search.title')}
              className="rounded-md p-1.5 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-gray-100"
            >
              <SearchIcon className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={toggleHeader}
              title={t('layout.showHeader')}
              aria-label={t('layout.showHeader')}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-gray-100"
            >
              <ChevronDownIcon className="h-4 w-4" />
            </button>
          </div>
        )}
        <main className="flex-1 overflow-auto p-6">
          <Outlet />
        </main>
      </div>
      <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
