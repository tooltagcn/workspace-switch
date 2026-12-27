import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { getToolById, toolRegistry } from '../tools/registry.js';
import { useUiStore } from '../stores/uiStore.js';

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

export default function Tools() {
  const { t } = useTranslation();
  const { toolsHeaderVisible, toggleToolsHeader, setToolsHeaderVisible } = useUiStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTool = getToolById(searchParams.get('tool'));
  const ActiveComponent = activeTool.component;

  const selectTool = (id: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('tool', id);
    setSearchParams(next);
    if (toolsHeaderVisible) {
      setToolsHeaderVisible(false);
    }
  };

  return (
    <div className="relative flex h-full min-h-[560px] flex-col">
      {toolsHeaderVisible ? (
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-800 dark:text-gray-100">
              {t('tools.title')}
            </h1>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              {t('tools.subtitle')}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div
              role="tablist"
              aria-label={t('tools.tabsLabel')}
              className="inline-flex max-w-full gap-1 overflow-x-auto rounded-lg bg-gray-100 p-1 dark:bg-gray-800"
            >
              {toolRegistry.map((tool) => {
                const Icon = tool.icon;
                const active = tool.id === activeTool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-controls="tool-panel"
                    title={t(tool.descriptionKey)}
                    onClick={() => selectTool(tool.id)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                      active
                        ? 'bg-white text-blue-600 shadow-sm dark:bg-gray-700 dark:text-blue-200'
                        : 'text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-gray-100'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {t(tool.titleKey)}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={toggleToolsHeader}
              title={t('tools.hideHeader')}
              aria-label={t('tools.hideHeader')}
              className="rounded-lg p-2 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-gray-100"
            >
              <ChevronUpIcon className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : (
        <div className="absolute left-1/2 top-0 z-30 flex -translate-x-1/2 items-center gap-0.5 rounded-b-lg border border-t-0 border-gray-200 bg-white/95 px-1 py-0.5 shadow-sm backdrop-blur dark:border-gray-700 dark:bg-gray-800/95">
          <button
            type="button"
            onClick={toggleToolsHeader}
            title={t('tools.showHeader')}
            aria-label={t('tools.showHeader')}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-gray-100"
          >
            <ChevronDownIcon className="h-4 w-4" />
          </button>
        </div>
      )}

      <section id="tool-panel" role="tabpanel" className="min-h-0 flex-1">
        <ActiveComponent />
      </section>
    </div>
  );
}
