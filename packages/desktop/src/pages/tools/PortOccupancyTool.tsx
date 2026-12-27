import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { KillSignal, PortOwner } from '@ws/core';
import { useToolsStore } from '../../stores/toolsStore.js';
import {
  CheckCircleIcon,
  CheckIcon,
  CopyIcon,
  RefreshCwIcon,
} from '../../components/tools/ToolIcons.js';

type OsTab = 'macos' | 'linux' | 'windows';

interface CommandEntry {
  id: string;
  labelKey: string;
  command: string;
}

const OS_TABS: OsTab[] = ['macos', 'linux', 'windows'];

function buildCommands(port: string): Record<OsTab, CommandEntry[]> {
  return {
    macos: [
      {
        id: 'mac-check',
        labelKey: 'tools.port.commands.check',
        command: `lsof -nP -iTCP:${port} -sTCP:LISTEN`,
      },
      {
        id: 'mac-kill',
        labelKey: 'tools.port.commands.kill',
        command: `lsof -ti :${port} | xargs kill -9`,
      },
    ],
    linux: [
      {
        id: 'linux-check',
        labelKey: 'tools.port.commands.check',
        command: `ss -ltnp | grep :${port}`,
      },
      {
        id: 'linux-kill',
        labelKey: 'tools.port.commands.kill',
        command: `fuser -k ${port}/tcp`,
      },
    ],
    windows: [
      {
        id: 'win-ps-check',
        labelKey: 'tools.port.commands.checkPowerShell',
        command: `Get-NetTCPConnection -LocalPort ${port} -State Listen | Select-Object LocalAddress,LocalPort,OwningProcess`,
      },
      {
        id: 'win-ps-kill',
        labelKey: 'tools.port.commands.killPowerShell',
        command: `Get-NetTCPConnection -LocalPort ${port} -State Listen | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }`,
      },
      {
        id: 'win-cmd-check',
        labelKey: 'tools.port.commands.checkCmd',
        command: `netstat -ano | findstr :${port}`,
      },
      {
        id: 'win-cmd-kill',
        labelKey: 'tools.port.commands.killCmd',
        command: 'taskkill /PID <PID> /F',
      },
    ],
  };
}

export function PortOccupancyTool() {
  const { t } = useTranslation();
  const {
    lookupPortNumber,
    lookupOwners,
    lookupSelfPid,
    lookingUp,
    lookupError,
    lookupPort,
    clearLookup,
    killingPid,
    lastKill,
    killProcess,
    clearFeedback,
    copyToClipboard,
    copyError,
  } = useToolsStore();

  const [portInput, setPortInput] = useState('3000');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [target, setTarget] = useState<PortOwner | null>(null);
  const [pendingSignal, setPendingSignal] = useState<KillSignal | null>(null);
  const [activeOs, setActiveOs] = useState<OsTab>('macos');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && killingPid === null) {
        setTarget(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, killingPid]);

  const commandPort = /^\d{1,5}$/.test(portInput.trim()) ? portInput.trim() : '3000';
  const commands = buildCommands(commandPort);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = Number(portInput.trim());
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
      setValidationError(t('tools.port.invalidPort'));
      return;
    }
    setValidationError(null);
    void lookupPort(parsed);
  };

  const handleKill = async (signal: KillSignal) => {
    if (!target) return;
    setPendingSignal(signal);
    const ok = await killProcess(target.pid, signal);
    setPendingSignal(null);
    if (ok) {
      setTarget(null);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    const ok = await copyToClipboard(text);
    if (!ok) return;
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((current) => (current === id ? null : current));
    }, 1500);
  };

  const hasResult = lookupPortNumber !== null;

  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-700 dark:bg-gray-800">
        <div className="mb-5">
          <h2 className="text-lg font-semibold text-gray-800 dark:text-gray-100">
            {t('tools.port.heading')}
          </h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {t('tools.port.description')}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-3">
          <div className="w-full max-w-[220px]">
            <label
              htmlFor="port-occupancy-input"
              className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-200"
            >
              {t('tools.port.portLabel')}
            </label>
            <input
              id="port-occupancy-input"
              type="text"
              inputMode="numeric"
              value={portInput}
              onChange={(event) => {
                setPortInput(event.target.value.replace(/[^\d]/g, '').slice(0, 5));
                setValidationError(null);
              }}
              placeholder={t('tools.port.portPlaceholder')}
              aria-invalid={validationError ? true : undefined}
              aria-describedby={validationError ? 'port-occupancy-error' : undefined}
              autoComplete="off"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 font-mono text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-gray-600"
            />
          </div>
          <button
            type="submit"
            disabled={lookingUp}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-500 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-60 dark:ring-offset-gray-800"
          >
            {lookingUp && (
              <RefreshCwIcon className="h-4 w-4 animate-spin motion-reduce:animate-none" />
            )}
            {lookingUp ? t('tools.port.querying') : t('tools.port.query')}
          </button>
          {hasResult && (
            <button
              type="button"
              onClick={() => {
                clearLookup();
                clearFeedback();
              }}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 transition-colors hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700"
            >
              {t('tools.port.clear')}
            </button>
          )}
        </form>

        {validationError && (
          <p
            id="port-occupancy-error"
            role="alert"
            className="mt-2 text-sm text-red-600 dark:text-red-400"
          >
            {validationError}
          </p>
        )}

        {lastKill && (
          <div
            role="status"
            className="mt-4 flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800 dark:border-green-900/60 dark:bg-green-900/20 dark:text-green-300"
          >
            <CheckCircleIcon className="h-4 w-4 shrink-0" />
            {t('tools.port.killSuccess', { pid: lastKill.pid, signal: lastKill.signal })}
          </div>
        )}

        {lookupError && (
          <p
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-900/20 dark:text-red-300"
          >
            {t('tools.port.lookupError', { error: lookupError })}
          </p>
        )}

        <div className="mt-5">
          {!hasResult && !lookingUp && !validationError && (
            <p className="rounded-lg border border-dashed border-gray-300 px-3 py-8 text-center text-sm text-gray-500 dark:border-gray-600 dark:text-gray-400">
              {t('tools.port.emptyHint')}
            </p>
          )}

          {hasResult && !lookingUp && lookupOwners.length === 0 && !lookupError && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800 dark:border-green-900/60 dark:bg-green-900/20 dark:text-green-300"
            >
              <CheckCircleIcon className="h-4 w-4 shrink-0" />
              {t('tools.port.notOccupied', { port: lookupPortNumber })}
            </div>
          )}

          {hasResult && !lookingUp && lookupOwners.length > 0 && (
            <div>
              <p className="mb-3 text-sm text-gray-700 dark:text-gray-200" role="status">
                {t('tools.port.occupied', {
                  port: lookupPortNumber,
                  count: lookupOwners.length,
                })}
              </p>
              <ul className="space-y-3">
                {lookupOwners.map((owner) => {
                  const isProtected = owner.pid === lookupSelfPid;
                  return (
                    <li
                      key={owner.pid}
                      className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-gray-200 p-4 dark:border-gray-700"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-gray-800 dark:text-gray-100">
                            {owner.command}
                          </span>
                          <span className="rounded bg-gray-100 px-2 py-0.5 font-mono text-xs text-gray-600 dark:bg-gray-700 dark:text-gray-300">
                            {t('tools.port.pid')} {owner.pid}
                          </span>
                          <span className="text-xs text-gray-500 dark:text-gray-400">
                            {owner.user}
                          </span>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <span className="text-xs text-gray-500 dark:text-gray-400">
                            {t('tools.port.address')}
                          </span>
                          {owner.addresses.map((address) => (
                            <span
                              key={address}
                              className="rounded bg-gray-100 px-2 py-0.5 font-mono text-xs text-gray-700 dark:bg-gray-700 dark:text-gray-200"
                            >
                              {address}
                            </span>
                          ))}
                        </div>
                      </div>
                      {isProtected ? (
                        <span className="text-xs text-gray-400 dark:text-gray-500">
                          {t('tools.port.protected')}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            clearFeedback();
                            setTarget(owner);
                          }}
                          className="rounded-md border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 focus:outline-none focus:ring-2 focus:ring-red-500 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-900/30"
                        >
                          {t('tools.port.kill')}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-700 dark:bg-gray-800">
        <div className="mb-4">
          <h3 className="text-base font-semibold text-gray-800 dark:text-gray-100">
            {t('tools.port.commands.title')}
          </h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {t('tools.port.commands.description', { port: commandPort })}
          </p>
        </div>

        <div
          role="tablist"
          aria-label={t('tools.port.commands.osLabel')}
          className="mb-4 flex flex-wrap gap-1 border-b border-gray-200 dark:border-gray-700"
        >
          {OS_TABS.map((os) => (
            <button
              key={os}
              type="button"
              role="tab"
              aria-selected={activeOs === os}
              onClick={() => setActiveOs(os)}
              className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                activeOs === os
                  ? 'border-blue-500 text-blue-600 dark:text-blue-300'
                  : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'
              }`}
            >
              {t(`tools.port.commands.${os}`)}
            </button>
          ))}
        </div>

        <div role="tabpanel" className="space-y-3">
          {commands[activeOs].map((entry) => (
            <div
              key={entry.id}
              className="overflow-hidden rounded-lg border border-gray-200 dark:border-gray-700"
            >
              <div className="flex items-center justify-between gap-2 border-b border-gray-200 bg-gray-50 px-3 py-2 dark:border-gray-700 dark:bg-gray-900/50">
                <span className="text-xs font-medium text-gray-600 dark:text-gray-300">
                  {t(entry.labelKey)}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy(entry.id, entry.command)}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-blue-600 transition-colors hover:bg-blue-50 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-blue-300 dark:hover:bg-blue-900/30"
                >
                  {copiedId === entry.id ? (
                    <CheckIcon className="h-3.5 w-3.5" />
                  ) : (
                    <CopyIcon className="h-3.5 w-3.5" />
                  )}
                  {copiedId === entry.id
                    ? t('tools.port.commands.copied')
                    : t('tools.port.commands.copy')}
                </button>
              </div>
              <pre className="overflow-x-auto bg-gray-50/50 px-3 py-3 text-xs leading-relaxed text-gray-800 dark:bg-gray-900/30 dark:text-gray-100">
                <code className="font-mono">{entry.command}</code>
              </pre>
            </div>
          ))}
        </div>

        <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
          {t('tools.port.commands.hint')}
        </p>
        {copyError && (
          <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">
            {t('tools.port.commands.copyFailed', { error: copyError })}
          </p>
        )}
      </div>

      {target && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget && killingPid === null) {
              setTarget(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="kill-port-dialog-title"
            className="w-full max-w-lg rounded-lg bg-white p-6 shadow-xl dark:bg-gray-800"
          >
            <h3
              id="kill-port-dialog-title"
              className="text-lg font-semibold text-gray-800 dark:text-gray-100"
            >
              {t('tools.port.confirmTitle', { pid: target.pid })}
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              {t('tools.port.confirmDesc')}
            </p>
            <dl className="mt-4 space-y-2 rounded-lg bg-gray-50 p-3 text-sm dark:bg-gray-900/60">
              <div className="flex gap-2">
                <dt className="w-20 shrink-0 text-gray-500 dark:text-gray-400">
                  {t('tools.port.pid')}
                </dt>
                <dd className="font-mono text-gray-800 dark:text-gray-100">{target.pid}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="w-20 shrink-0 text-gray-500 dark:text-gray-400">
                  {t('tools.port.user')}
                </dt>
                <dd className="text-gray-800 dark:text-gray-100">{target.user}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="w-20 shrink-0 text-gray-500 dark:text-gray-400">
                  {t('tools.port.commandLabel')}
                </dt>
                <dd className="min-w-0 break-all font-mono text-xs text-gray-800 dark:text-gray-100">
                  {target.command}
                </dd>
              </div>
            </dl>
            {lookupError && (
              <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">
                {t('tools.port.lookupError', { error: lookupError })}
              </p>
            )}
            <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                autoFocus
                onClick={() => setTarget(null)}
                disabled={killingPid !== null}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 transition-colors hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-60 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700"
              >
                {t('tools.port.cancel')}
              </button>
              <button
                type="button"
                onClick={() => void handleKill('SIGTERM')}
                disabled={killingPid !== null}
                title={t('tools.port.confirmGraceful')}
                className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-orange-600 focus:outline-none focus:ring-2 focus:ring-orange-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {pendingSignal === 'SIGTERM'
                  ? t('tools.port.killing')
                  : t('tools.port.terminate')}
              </button>
              <button
                type="button"
                onClick={() => void handleKill('SIGKILL')}
                disabled={killingPid !== null}
                title={t('tools.port.confirmForce')}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {pendingSignal === 'SIGKILL' ? t('tools.port.killing') : t('tools.port.forceKill')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
