import { useTranslation } from 'react-i18next';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSkillStore, type Skill } from '../../stores/skillStore.js';
import SkillCodeEditor from './SkillCodeEditor.js';

interface SkillFileEntry {
  path: string;
  name: string;
  isDirectory: boolean;
  depth: number;
  size: number;
}

const SKILL_MD = 'SKILL.md';

/** Conventional subdirectories used by Agent Skills. */
const COMMON_SKILL_DIRS = ['scripts', 'references', 'templates', 'assets', 'examples'];

function isSkillMd(relPath: string): boolean {
  return relPath.toLowerCase() === SKILL_MD.toLowerCase();
}

function normalizeNewPath(input: string): string {
  return input
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/\/+$/, '');
}

export default function SkillContentEditor({
  skill,
  onClose,
}: {
  skill: Skill;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const {
    getSkillContent,
    saveSkillContent,
    listSkillFiles,
    getSkillFile,
    saveSkillFile,
    deleteSkillFile,
  } = useSkillStore();

  const [files, setFiles] = useState<SkillFileEntry[]>([]);
  const [selectedPath, setSelectedPath] = useState(SKILL_MD);
  const [content, setContent] = useState('');
  const [initialContent, setInitialContent] = useState('');
  const [binary, setBinary] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [loadError, setLoadError] = useState('');

  const [showNewFile, setShowNewFile] = useState(false);
  const [newPath, setNewPath] = useState('scripts/');
  const [creating, setCreating] = useState(false);
  const [newFileError, setNewFileError] = useState('');

  const loadSeq = useRef(0);
  const pathInputRef = useRef<HTMLInputElement>(null);

  const dirty = content !== initialContent;

  useEffect(() => {
    if (showNewFile) pathInputRef.current?.focus();
  }, [showNewFile]);

  const startNewFile = (prefix = '') => {
    setShowNewFile(true);
    setNewFileError('');
    if (prefix) setNewPath(prefix);
    pathInputRef.current?.focus();
  };

  const refreshFiles = useCallback(async (): Promise<SkillFileEntry[]> => {
    try {
      const entries = (await listSkillFiles(skill.id)) as SkillFileEntry[];
      setFiles(entries);
      return entries;
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
      return [];
    }
  }, [listSkillFiles, skill.id]);

  const loadFile = useCallback(
    async (relPath: string) => {
      const seq = ++loadSeq.current;
      setSelectedPath(relPath);
      setLoading(true);
      setLoadError('');
      setErrors([]);
      setSaved(false);
      try {
        if (isSkillMd(relPath)) {
          const result = await getSkillContent(skill.id);
          if (seq !== loadSeq.current) return;
          if (!result) {
            setLoadError(t('skill.editor.loadError'));
            return;
          }
          setBinary(false);
          setContent(result.content);
          setInitialContent(result.content);
        } else {
          const result = await getSkillFile(skill.id, relPath);
          if (seq !== loadSeq.current) return;
          setBinary(Boolean(result?.binary));
          const next = result?.binary ? '' : (result?.content ?? '');
          setContent(next);
          setInitialContent(next);
        }
      } catch (err) {
        if (seq !== loadSeq.current) return;
        setLoadError(err instanceof Error ? err.message : String(err));
        setBinary(false);
        setContent('');
        setInitialContent('');
      } finally {
        if (seq === loadSeq.current) setLoading(false);
      }
    },
    [getSkillContent, getSkillFile, skill.id, t],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const entries = await refreshFiles();
      if (cancelled) return;
      const skillMd = entries.find((entry) => !entry.isDirectory && isSkillMd(entry.path));
      const firstFile = entries.find((entry) => !entry.isDirectory);
      if (skillMd) await loadFile(skillMd.path);
      else if (firstFile) await loadFile(firstFile.path);
      else setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [skill.id]);

  const handleSelect = (relPath: string) => {
    if (relPath === selectedPath) return;
    if (dirty && !window.confirm(t('skill.editor.unsavedSwitchConfirm'))) return;
    void loadFile(relPath);
  };

  const handleClose = () => {
    if (dirty && !window.confirm(t('skill.editor.unsavedConfirm'))) return;
    onClose();
  };

  const handleSave = async () => {
    setSaving(true);
    setErrors([]);
    setSaved(false);
    try {
      if (isSkillMd(selectedPath)) {
        const result = await saveSkillContent(skill.id, content);
        if (!result.saved) {
          setErrors(result.validation?.errors ?? [t('skill.editor.saveFailed')]);
          return;
        }
      } else {
        await saveSkillFile(skill.id, selectedPath, content);
        await refreshFiles();
      }
      setSaved(true);
      setInitialContent(content);
    } catch (err) {
      setErrors([err instanceof Error ? err.message : String(err)]);
    } finally {
      setSaving(false);
    }
  };

  const handleCreateFile = async () => {
    const rawPath = newPath.trim().replace(/\\/g, '/');
    if (!rawPath) {
      setNewFileError(t('skill.editor.newFilePathRequired'));
      return;
    }
    if (rawPath.endsWith('/')) {
      setNewFileError(t('skill.editor.newFilePathIncomplete'));
      return;
    }
    const relPath = normalizeNewPath(newPath);
    if (isSkillMd(relPath)) {
      setNewFileError(t('skill.editor.skillMdProtected'));
      return;
    }
    if (dirty && !window.confirm(t('skill.editor.unsavedSwitchConfirm'))) return;

    setCreating(true);
    setNewFileError('');
    try {
      await saveSkillFile(skill.id, relPath, '');
      await refreshFiles();
      setShowNewFile(false);
      setNewPath('scripts/');
      await loadFile(relPath);
    } catch (err) {
      setNewFileError(err instanceof Error ? err.message : String(err));
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteFile = async () => {
    if (isSkillMd(selectedPath)) return;
    if (!window.confirm(t('skill.editor.deleteFileConfirm', { path: selectedPath }))) return;

    try {
      await deleteSkillFile(skill.id, selectedPath);
      const entries = await refreshFiles();
      const next = entries.find((entry) => !entry.isDirectory);
      if (next) await loadFile(next.path);
      else setSelectedPath(SKILL_MD);
    } catch (err) {
      setErrors([err instanceof Error ? err.message : String(err)]);
    }
  };

  const isMarkdown = selectedPath.toLowerCase().endsWith('.md');

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-6 w-[1100px] max-w-[94vw] h-[92vh] flex flex-col">
        <div className="flex justify-between items-center mb-2">
          <h3 className="text-lg font-semibold">
            {t('skill.editor.title', { name: skill.name })}
          </h3>
          <button
            onClick={handleClose}
            className="text-gray-400 dark:text-gray-500 hover:text-gray-600"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 min-h-0 flex gap-4">
          <aside className="w-64 shrink-0 flex flex-col border dark:border-gray-700 rounded-lg overflow-hidden">
            <div className="flex items-center justify-between px-3 py-2 border-b dark:border-gray-700 bg-gray-50 dark:bg-gray-900">
              <span className="text-sm font-medium">{t('skill.editor.files')}</span>
              <button
                onClick={() => startNewFile()}
                className="text-xs px-2 py-1 bg-blue-500 text-white rounded hover:bg-blue-600"
              >
                {t('skill.editor.newFile')}
              </button>
            </div>

            {showNewFile && (
              <div className="p-2 border-b dark:border-gray-700 space-y-2">
                <input
                  ref={pathInputRef}
                  type="text"
                  autoFocus
                  value={newPath}
                  onChange={(e) => setNewPath(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleCreateFile();
                    if (e.key === 'Escape') setShowNewFile(false);
                  }}
                  placeholder={t('skill.editor.newFilePath')}
                  className="w-full px-2 py-1 text-xs font-mono border dark:border-gray-700 rounded focus:ring-2 focus:ring-blue-500"
                />
                <div className="flex gap-2">
                  <button
                    onClick={handleCreateFile}
                    disabled={creating}
                    className="flex-1 px-2 py-1 text-xs bg-blue-500 text-white rounded hover:bg-blue-600 disabled:opacity-50"
                  >
                    {creating ? t('skill.editor.creating') : t('common.create')}
                  </button>
                  <button
                    onClick={() => setShowNewFile(false)}
                    className="px-2 py-1 text-xs text-gray-600 dark:text-gray-300"
                  >
                    {t('common.cancel')}
                  </button>
                </div>
                {newFileError && (
                  <p className="text-xs text-red-600 dark:text-red-400 break-all">{newFileError}</p>
                )}
              </div>
            )}

            <div className="flex-1 overflow-auto py-1">
              {files.length === 0 && (
                <p className="px-3 py-2 text-xs text-gray-400 dark:text-gray-500">
                  {t('skill.editor.noFiles')}
                </p>
              )}
              {files.map((entry) => {
                const active = !entry.isDirectory && entry.path === selectedPath;
                return (
                  <button
                    key={entry.path}
                    disabled={entry.isDirectory}
                    onClick={() => handleSelect(entry.path)}
                    title={entry.path}
                    style={{ paddingLeft: entry.depth * 14 + 12 }}
                    className={`w-full text-left pr-2 py-1 text-xs font-mono truncate ${
                      entry.isDirectory
                        ? 'text-gray-500 dark:text-gray-400 cursor-default'
                        : active
                          ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300'
                          : 'hover:bg-gray-50 dark:hover:bg-gray-700/50'
                    }`}
                  >
                    <span className="mr-1">{entry.isDirectory ? '📁' : '📄'}</span>
                    {entry.name}
                  </button>
                );
              })}
            </div>

            <div className="border-t dark:border-gray-700 px-2 py-2 shrink-0">
              <p className="text-[10px] uppercase tracking-wide text-gray-400 dark:text-gray-500 mb-1">
                {t('skill.editor.commonFolders')}
              </p>
              <div className="flex flex-wrap gap-1">
                {COMMON_SKILL_DIRS.map((dir) => (
                  <button
                    key={dir}
                    onClick={() => startNewFile(`${dir}/`)}
                    title={t('skill.editor.addFileTo', { dir })}
                    className="px-1.5 py-0.5 text-[11px] font-mono rounded border border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 hover:text-blue-700 dark:hover:text-blue-300"
                  >
                    + {dir}/
                  </button>
                ))}
              </div>
            </div>
          </aside>

          <div className="flex-1 min-w-0 flex flex-col">
            <div className="flex items-center justify-between gap-2 mb-2">
              <p className="text-xs font-mono text-gray-500 dark:text-gray-400 truncate">
                {t('skill.editor.filePath')}: {selectedPath}
              </p>
              <button
                onClick={handleDeleteFile}
                disabled={isSkillMd(selectedPath) || loading}
                title={
                  isSkillMd(selectedPath) ? t('skill.editor.skillMdProtected') : undefined
                }
                className="shrink-0 px-2 py-1 text-xs text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900 rounded hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {t('skill.editor.deleteFile')}
              </button>
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
              {isSkillMd(selectedPath) ? t('skill.editor.hint') : t('skill.editor.fileHint')}
            </p>

            {loading ? (
              <div className="flex-1 flex items-center justify-center">
                <p className="text-gray-500 dark:text-gray-400">{t('common.loading')}</p>
              </div>
            ) : loadError ? (
              <div className="flex-1 flex items-center justify-center">
                <p className="text-sm text-red-600 dark:text-red-400 break-all px-4 text-center">
                  {loadError}
                </p>
              </div>
            ) : binary ? (
              <div className="flex-1 flex items-center justify-center border border-gray-300 dark:border-gray-700 rounded-lg">
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  {t('skill.editor.binaryFile')}
                </p>
              </div>
            ) : (
              <>
                <div className="flex-1 min-h-0">
                  <SkillCodeEditor
                    value={content}
                    markdown={isMarkdown}
                    onChange={(val) => {
                      setContent(val);
                      setSaved(false);
                    }}
                  />
                </div>
                {errors.length > 0 && (
                  <div className="mt-3 p-3 bg-red-50 dark:bg-red-900/30 rounded-lg">
                    <p className="text-sm font-medium text-red-700 dark:text-red-300">
                      {t('skill.editor.validationFailed')}
                    </p>
                    <ul className="list-disc list-inside text-xs text-red-600 dark:text-red-400 mt-1">
                      {errors.map((err, i) => (
                        <li key={i}>{err}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {saved && errors.length === 0 && (
                  <p className="mt-3 text-sm text-green-600 dark:text-green-400">
                    {t('skill.editor.saveSuccess')}
                  </p>
                )}
              </>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-3 mt-4 pt-4 border-t dark:border-gray-700">
          <button
            onClick={handleClose}
            className="px-4 py-2 text-gray-600 dark:text-gray-300 hover:text-gray-800"
          >
            {t('common.cancel')}
          </button>
          <button
            onClick={handleSave}
            disabled={saving || loading || !!loadError || binary}
            className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 disabled:opacity-50"
          >
            {saving ? t('skill.editor.saving') : t('common.save')}
          </button>
        </div>
      </div>
    </div>
  );
}
