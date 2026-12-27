import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useToolsStore } from '../../stores/toolsStore.js';
import { ExternalLinkIcon, RefreshCwIcon } from '../../components/tools/ToolIcons.js';

const TOOLTAG_URL = 'https://tooltag.cn';

export function ToolTagTool() {
  const { t } = useTranslation();
  const { openExternal, externalError } = useToolsStore();
  const [frameKey, setFrameKey] = useState(0);

  return (
    <div className="flex h-full min-h-[520px] flex-col rounded-lg border border-gray-200 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 px-4 py-3 dark:border-gray-700">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-gray-800 dark:text-gray-100">
            {t('tools.tooltag.heading')}
          </h2>
          <p className="truncate text-xs text-gray-500 dark:text-gray-400">{TOOLTAG_URL}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFrameKey((key) => key + 1)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-gray-700 transition-colors hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700"
          >
            <RefreshCwIcon className="h-4 w-4" />
            {t('tools.tooltag.reload')}
          </button>
          <button
            type="button"
            onClick={() => void openExternal(TOOLTAG_URL)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-500 px-3 py-1.5 text-sm text-white transition-colors hover:bg-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-1 dark:ring-offset-gray-800"
          >
            <ExternalLinkIcon className="h-4 w-4" />
            {t('tools.tooltag.openExternal')}
          </button>
        </div>
      </div>
      {externalError && (
        <p role="alert" className="px-4 pt-2 text-xs text-red-600 dark:text-red-400">
          {t('tools.tooltag.openFailed', { error: externalError })}
        </p>
      )}
      <div className="min-h-0 flex-1">
        <iframe
          key={frameKey}
          title={t('tools.tooltag.iframeTitle')}
          src={TOOLTAG_URL}
          className="h-full min-h-[460px] w-full rounded-b-lg border-0 bg-white"
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
        />
      </div>
    </div>
  );
}
