import { useTranslation } from 'react-i18next';
import { useEffect, useMemo, useState } from 'react';
import { useSkillStore, type Skill } from '../stores/skillStore.js';
import { useAgentStore } from '../stores/agentStore.js';
import { api } from '../lib/ipc.js';
import ApplyToAgentDialog from './components/ApplyToAgentDialog.js';
import type { ApplyResource } from './components/ApplyToAgentDialog.js';
import UnapplyFromAgentDialog from './components/UnapplyFromAgentDialog.js';
import BulkActionBar from '../components/BulkActionBar.js';
import SkillDiscoveryPanel from './components/SkillDiscoveryPanel.js';
import ApplyScanWizard from './components/ApplyScanWizard.js';
import SkillContentEditor from './components/SkillContentEditor.js';
import SkillCodeEditor from './components/SkillCodeEditor.js';

type AppliedAgent = { agentId: string; agentName: string };

function SkillDetail({
  skill,
  appliedAgents,
  onClose,
  onApply,
  onEditContent,
}: {
  skill: Skill;
  appliedAgents: AppliedAgent[];
  onClose: () => void;
  onApply: () => void;
  onEditContent: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-6 w-96 min-w-0 shrink-0 max-h-[80vh] flex flex-col sticky top-6 self-start">
      <div className="flex justify-between items-start gap-2 mb-4">
        <h3 className="text-lg font-semibold break-all">{skill.name}</h3>
        <button onClick={onClose} className="shrink-0 text-gray-400 dark:text-gray-500 hover:text-gray-600">✕</button>
      </div>
      <div className="flex-1 overflow-auto space-y-3">
        <div>
          <span className="text-sm text-gray-500 dark:text-gray-400">{t('skill.description')}</span>
          <p className="text-sm mt-1 break-all">{skill.description ?? '-'}</p>
        </div>
        <div>
          <span className="text-sm text-gray-500 dark:text-gray-400">{t('skill.appliedAgents')}</span>
          <div className="flex flex-wrap gap-1 mt-1">
            {appliedAgents.length === 0 ? (
              <span className="text-sm text-gray-400 dark:text-gray-500">{t('skill.notApplied')}</span>
            ) : (
              appliedAgents.map((agent) => (
                <span key={agent.agentId} className="text-xs px-2 py-0.5 bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300 rounded">{agent.agentName}</span>
              ))
            )}
          </div>
        </div>
        <div>
          <span className="text-sm text-gray-500 dark:text-gray-400">{t('skill.tags')}</span>
          <div className="flex flex-wrap gap-1 mt-1">
            {skill.tags.length === 0 ? (
              <span className="text-sm text-gray-400 dark:text-gray-500">{t('common.none')}</span>
            ) : (
              skill.tags.map((tag) => (
                <span key={tag} className="text-xs px-2 py-0.5 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded">{tag}</span>
              ))
            )}
          </div>
        </div>
        <div>
          <span className="text-sm text-gray-500 dark:text-gray-400">{t('skill.sourcePath')}</span>
          <p className="text-sm font-mono mt-1 truncate">{skill.sourcePath ?? '-'}</p>
        </div>
      </div>
      <div className="mt-4 pt-4 border-t dark:border-gray-700 space-y-2">
        <button
          onClick={onEditContent}
          className="w-full px-4 py-2 border dark:border-gray-700 border-gray-300 dark:border-gray-700 rounded-lg hover:bg-gray-50 text-sm"
        >
          {t('skill.editor.editFiles')}
        </button>
        <button
          onClick={onApply}
          className="w-full px-4 py-2 bg-green-500 text-white rounded-lg hover:bg-green-600 text-sm"
        >
          {t('skill.apply')}
        </button>
      </div>
    </div>
  );
}

function SkillAddWizard({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState(0);

  // Archive upload state
  const [archivePath, setArchivePath] = useState('');
  const [archiveName, setArchiveName] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [archiveImporting, setArchiveImporting] = useState(false);
  const [archiveError, setArchiveError] = useState('');
  const [archiveSuccess, setArchiveSuccess] = useState(false);

  // Local import state
  const [localPath, setLocalPath] = useState('');
  const [localName, setLocalName] = useState('');
  const [localImporting, setLocalImporting] = useState(false);
  const [localError, setLocalError] = useState('');
  const [localSuccess, setLocalSuccess] = useState(false);

  // Manual create state
  const [manualName, setManualName] = useState('');
  const [manualContent, setManualContent] = useState('');
  const [manualTouched, setManualTouched] = useState(false);
  const [manualCreating, setManualCreating] = useState(false);
  const [manualError, setManualError] = useState('');
  const [manualSuccess, setManualSuccess] = useState(false);

  const tabs = [
    { label: t('skill.addWizard.onlineSearch'), desc: t('skill.addWizard.onlineSearchDesc') },
    { label: t('skill.addWizard.archiveUpload'), desc: t('skill.addWizard.archiveUploadDesc') },
    { label: t('skill.addWizard.localImport'), desc: t('skill.addWizard.localImportDesc') },
    { label: t('skill.addWizard.manualCreate'), desc: t('skill.addWizard.manualCreateDesc') },
  ];

  const buildManualTemplate = (name: string) => {
    const desc = t('skill.addWizard.manualDefaultDescription');
    const n = name || 'my-skill';
    return `---
name: ${n}
description: ${desc}
---

# ${n}

${desc}

## Usage

Describe how to use this skill here.

## Examples

Add examples of how this skill is used.
`;
  };

  const handleManualNameChange = (name: string) => {
    setManualName(name);
    if (!manualTouched) {
      setManualContent(buildManualTemplate(name));
    }
  };

  const handleManualCreate = async () => {
    if (!manualName.trim()) return;
    setManualCreating(true);
    setManualError('');
    setManualSuccess(false);
    try {
      await api.createManualSkill(manualName.trim(), manualContent);
      await useSkillStore.getState().fetchSkills();
      setManualSuccess(true);
    } catch (err) {
      setManualError(err instanceof Error ? err.message : String(err));
    } finally {
      setManualCreating(false);
    }
  };

  const handleArchiveBrowse = async () => {
    const result = await api.openFileDialog();
    if (!result.canceled && result.path) {
      setArchivePath(result.path);
      const fileName = result.path.split('/').pop() ?? '';
      setArchiveName(fileName.replace(/\.(zip|tar\.gz|tgz|tar)$/i, ''));
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0] as (File & { path?: string }) | undefined;
    if (file?.path) {
      setArchivePath(file.path);
      const fileName = file.path.split('/').pop() ?? '';
      setArchiveName(fileName.replace(/\.(zip|tar\.gz|tgz|tar)$/i, ''));
    }
  };

  const handleArchiveImport = async () => {
    if (!archivePath || !archiveName) return;
    setArchiveImporting(true);
    setArchiveError('');
    setArchiveSuccess(false);
    try {
      await api.importSkillFromArchive(archivePath, archiveName);
      await useSkillStore.getState().fetchSkills();
      setArchiveSuccess(true);
    } catch (err) {
      setArchiveError(err instanceof Error ? err.message : String(err));
    } finally {
      setArchiveImporting(false);
    }
  };

  const handleLocalBrowse = async () => {
    const result = await api.openDirectoryDialog();
    if (!result.canceled && result.path) {
      setLocalPath(result.path);
      const folderName = result.path.split('/').pop() ?? '';
      setLocalName(folderName);
    }
  };

  const handleLocalImport = async () => {
    if (!localPath || !localName) return;
    setLocalImporting(true);
    setLocalError('');
    setLocalSuccess(false);
    try {
      await api.importSkillFromLocal(localPath, localName);
      await useSkillStore.getState().fetchSkills();
      setLocalSuccess(true);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : String(err));
    } finally {
      setLocalImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className={`bg-white dark:bg-gray-800 rounded-lg shadow-xl p-6 ${activeTab === 3 ? 'w-[768px] max-w-[94vw]' : 'w-[600px]'} max-h-[92vh] flex flex-col`}>
        <h3 className="text-lg font-semibold mb-4">{t('skill.addWizard.title')}</h3>
        <div className="flex border-b dark:border-gray-700 mb-4">
          {tabs.map((tab, i) => (
            <button
              key={i}
              onClick={() => setActiveTab(i)}
              className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px ${activeTab === i ? 'border-blue-500 text-blue-600 dark:text-blue-400' : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700'}`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">{tabs[activeTab].desc}</p>
        <div className="min-h-[180px]">
          {activeTab === 0 && <SkillDiscoveryPanel />}

          {activeTab === 1 && (
            <div className="space-y-3">
              <div
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
                className={`border-2 border-dashed rounded-lg p-6 text-center transition-colors ${dragOver ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30' : 'border-gray-300 dark:border-gray-700'}`}
              >
                <p className="text-sm text-gray-500 dark:text-gray-400 mb-2">{t('skill.addWizard.dragDropHint')}</p>
                <button
                  onClick={handleArchiveBrowse}
                  className="px-4 py-1.5 text-sm border dark:border-gray-700 border-gray-300 dark:border-gray-700 rounded-lg hover:bg-gray-50"
                >
                  {t('skill.addWizard.browse')}
                </button>
              </div>
              {archivePath && (
                <>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">{t('skill.addWizard.selectedFile')}</label>
                    <p className="text-xs font-mono text-gray-500 dark:text-gray-400 truncate">{archivePath}</p>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">{t('skill.addWizard.skillName')}</label>
                    <input
                      type="text"
                      value={archiveName}
                      onChange={(e) => setArchiveName(e.target.value)}
                      className="w-full px-3 py-2 border dark:border-gray-700 rounded-lg focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </>
              )}
              {archiveError && <p className="text-sm text-red-600 dark:text-red-400">{archiveError}</p>}
              {archiveSuccess && <p className="text-sm text-green-600 dark:text-green-400">{t('skill.addWizard.importSuccess')}</p>}
              <div className="flex justify-end">
                <button
                  onClick={handleArchiveImport}
                  disabled={!archivePath || !archiveName || archiveImporting}
                  className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 disabled:opacity-50"
                >
                  {archiveImporting ? t('skill.addWizard.importing') : t('common.import')}
                </button>
              </div>
            </div>
          )}

          {activeTab === 2 && (
            <div className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">{t('skill.addWizard.selectPath')}</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={localPath}
                    onChange={(e) => setLocalPath(e.target.value)}
                    className="flex-1 px-3 py-2 border dark:border-gray-700 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    onClick={handleLocalBrowse}
                    className="px-4 py-2 text-sm border dark:border-gray-700 border-gray-300 dark:border-gray-700 rounded-lg hover:bg-gray-50 shrink-0"
                  >
                    {t('skill.addWizard.browse')}
                  </button>
                </div>
              </div>
              {localPath && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">{t('skill.addWizard.skillName')}</label>
                  <input
                    type="text"
                    value={localName}
                    onChange={(e) => setLocalName(e.target.value)}
                    className="w-full px-3 py-2 border dark:border-gray-700 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              )}
              {localError && <p className="text-sm text-red-600 dark:text-red-400">{localError}</p>}
              {localSuccess && <p className="text-sm text-green-600 dark:text-green-400">{t('skill.addWizard.importSuccess')}</p>}
              <div className="flex justify-end">
                <button
                  onClick={handleLocalImport}
                  disabled={!localPath || !localName || localImporting}
                  className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 disabled:opacity-50"
                >
                  {localImporting ? t('skill.addWizard.importing') : t('common.import')}
                </button>
              </div>
            </div>
          )}
          {activeTab === 3 && (
            <div className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">
                  {t('skill.addWizard.skillName')}
                </label>
                <input
                  type="text"
                  value={manualName}
                  onChange={(e) => handleManualNameChange(e.target.value)}
                  placeholder="my-skill"
                  className="w-full px-3 py-2 border dark:border-gray-700 rounded-lg focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="h-[340px]">
                <SkillCodeEditor
                  value={manualContent}
                  onChange={(val) => {
                    setManualContent(val);
                    setManualTouched(true);
                  }}
                />
              </div>
              {manualError && (
                <p className="text-sm text-red-600 dark:text-red-400 break-all">{manualError}</p>
              )}
              {manualSuccess && (
                <p className="text-sm text-green-600 dark:text-green-400">
                  {t('skill.addWizard.createSuccess')}
                </p>
              )}
            </div>
          )}
        </div>
        <div className="flex justify-end gap-3 mt-6">
          <button onClick={onClose} className="px-4 py-2 text-gray-600 dark:text-gray-300 hover:text-gray-800">{t('common.cancel')}</button>
          {activeTab === 3 && (
            <button
              onClick={handleManualCreate}
              disabled={!manualName.trim() || manualCreating}
              className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 disabled:opacity-50"
            >
              {manualCreating ? t('skill.addWizard.creating') : t('skill.addWizard.create')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function TagManager({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { skills, fetchSkills, addTag, removeTag } = useSkillStore();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [newTag, setNewTag] = useState('');

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const handleBatchTag = async () => {
    if (!newTag) return;
    for (const id of selectedIds) {
      await addTag(id, newTag);
    }
    await fetchSkills();
    setNewTag('');
    setSelectedIds(new Set());
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-6 w-[560px] max-h-[80vh] flex flex-col">
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-lg font-semibold">{t('skill.tagManager.title')}</h3>
          <button onClick={onClose} className="text-gray-400 dark:text-gray-500 hover:text-gray-600">✕</button>
        </div>
        {selectedIds.size > 0 && (
          <div className="flex items-center gap-2 mb-4 p-3 bg-blue-50 dark:bg-blue-900/30 rounded-lg">
            <span className="text-sm">{t('skill.tagManager.selectedSkills', { count: selectedIds.size })}</span>
            <input
              type="text"
              value={newTag}
              onChange={(e) => setNewTag(e.target.value)}
              placeholder={t('skill.tagManager.addTag')}
              className="flex-1 px-2 py-1 text-sm border dark:border-gray-700 rounded"
            />
            <button
              onClick={handleBatchTag}
              disabled={!newTag}
              className="px-3 py-1 text-sm bg-blue-500 text-white rounded hover:bg-blue-600 disabled:opacity-50"
            >
              {t('skill.tagManager.batchTag')}
            </button>
          </div>
        )}
        <div className="flex-1 overflow-auto">
          <table className="w-full">
            <thead className="bg-gray-50 dark:bg-gray-800 sticky top-0">
              <tr>
                <th className="px-3 py-2 text-left w-8">
                  <input
                    type="checkbox"
                    checked={selectedIds.size === skills.length && skills.length > 0}
                    onChange={(e) => {
                      if (e.target.checked) setSelectedIds(new Set(skills.map((s) => s.id)));
                      else setSelectedIds(new Set());
                    }}
                  />
                </th>
                <th className="px-3 py-2 text-left">{t('skill.name')}</th>
                <th className="px-3 py-2 text-left">{t('skill.tags')}</th>
              </tr>
            </thead>
            <tbody>
              {skills.map((skill) => (
                <tr key={skill.id} className="border-t dark:border-gray-700">
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(skill.id)}
                      onChange={() => toggleSelect(skill.id)}
                    />
                  </td>
                  <td className="px-3 py-2 text-sm">{skill.name}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      {skill.tags.map((tag) => (
                        <span key={tag} className="inline-flex items-center gap-1 text-xs px-2 py-0.5 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded">
                          {tag}
                          <button
                            onClick={() => removeTag(skill.id, tag)}
                            className="hover:text-red-600"
                          >
                            ✕
                          </button>
                        </span>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function ReverseScanWizard({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { fetchSkills } = useSkillStore();
  const [step, setStep] = useState(1);
  const [scanning, setScanning] = useState(false);
  const [results, setResults] = useState<any[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [importing, setImporting] = useState(false);
  const [importDone, setImportDone] = useState(false);
  const [scanError, setScanError] = useState(false);
  const [importError, setImportError] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const runScan = async () => {
    setScanning(true);
    setScanError(false);
    setResults([]);
    try {
      const result = await api.scanSkills();
      const skills = result.skills ?? [];
      setResults(skills);
      if (skills.length > 0) {
        setStep(2);
      }
    } catch {
      setScanError(true);
    } finally {
      setScanning(false);
    }
  };

  const handleImport = async () => {
    setImporting(true);
    setImportError(false);
    try {
      const toImport = results.filter((_, i) => selectedIds.has(String(i)));
      await api.importScannedSkills(toImport);
      await fetchSkills();
      setImportDone(true);
    } catch {
      setImportError(true);
    } finally {
      setImporting(false);
    }
  };

  const toggleSelect = (idx: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx); else next.add(idx);
      return next;
    });
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-6 w-[640px] max-h-[80vh] flex flex-col">
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-lg font-semibold">{t('skill.reverseScan.title')}</h3>
          <button onClick={onClose} className="text-gray-400 dark:text-gray-500 hover:text-gray-600">✕</button>
        </div>

        <div className="flex gap-2 mb-6">
          {[1, 2, 3].map((s) => (
            <div key={s} className={`flex-1 h-1 rounded ${step >= s ? 'bg-blue-500' : 'bg-gray-200 dark:bg-gray-700'}`} />
          ))}
        </div>

        <div className="flex-1 overflow-auto">
          {step === 1 && (
            <div>
              <p className="text-sm text-gray-600 dark:text-gray-300 mb-4">{t(`skill.reverseScan.step${step}`)}</p>
              <p className="text-sm text-gray-600 dark:text-gray-300">Ready to scan enabled agent configurations.</p>
              <button
                onClick={runScan}
                disabled={scanning}
                className="mt-4 px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 disabled:opacity-50"
              >
                {scanning ? t('skill.reverseScan.scanning') : t('skill.reverseScan.startScan')}
              </button>
              {scanError && (
                <p className="mt-3 text-sm text-red-600 dark:text-red-400">{t('skill.reverseScan.scanError')}</p>
              )}
              {!scanning && results.length === 0 && !scanError && (
                <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">{t('skill.reverseScan.noImportable')}</p>
              )}
            </div>
          )}

          {step === 2 && (
            <div>
              <p className="text-sm text-gray-600 dark:text-gray-300 mb-4">{t(`skill.reverseScan.step${step}`)}</p>
              {results.length === 0 ? (
                <p className="text-gray-500 dark:text-gray-400">{t('skill.reverseScan.noResults')}</p>
              ) : (
                <>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('skill.reverseScan.searchPlaceholder')}
                    className="w-full px-3 py-2 mb-4 text-sm border dark:border-gray-700 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                  {(() => {
                    const q = searchQuery.trim().toLowerCase();
                    const filtered = q
                      ? results.filter(
                          (r: any) =>
                            r.name.toLowerCase().includes(q) ||
                            r.agentName.toLowerCase().includes(q) ||
                            (r.sourcePath ?? '').toLowerCase().includes(q),
                        )
                      : results;

                    if (filtered.length === 0) {
                      return (
                        <p className="text-gray-500 dark:text-gray-400">{t('skill.reverseScan.noMatch')}</p>
                      );
                    }

                    return (
                      <div className="space-y-2">
                        {filtered.map((r: any) => {
                          if (r.classification === 'synced') return null;
                          const idx = results.indexOf(r);
                          const classColor = r.classification === 'new' ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300' : 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300';
                          const classLabel = r.classification === 'new' ? t('skill.reverseScan.newFound') : t('skill.reverseScan.conflict');
                          return (
                            <div key={idx} className="flex items-center gap-3 p-3 border dark:border-gray-700 rounded-lg">
                              <input
                                type="checkbox"
                                checked={selectedIds.has(String(idx))}
                                onChange={() => toggleSelect(String(idx))}
                              />
                              <div className="flex-1">
                                <div className="font-medium text-sm">{r.name}</div>
                                <div className="text-xs text-gray-500 dark:text-gray-400">{r.agentName} - {r.sourcePath}</div>
                              </div>
                              <span className={`text-xs px-2 py-0.5 rounded ${classColor}`}>{classLabel}</span>
                            </div>
                          );
                        })}
                        {results.every((r: any) => r.classification === 'synced') && (
                          <p className="text-sm text-gray-500 dark:text-gray-400">{t('skill.reverseScan.noImportable')}</p>
                        )}
                      </div>
                    );
                  })()}
                </>
              )}
            </div>
          )}

          {step === 3 && (
            <div>
              <p className="text-sm text-gray-600 dark:text-gray-300 mb-4">{t(`skill.reverseScan.step${step}`)}</p>
              {importDone ? (
                <div className="text-center py-8">
                  <div className="text-green-600 dark:text-green-400 text-lg font-medium">{t('skill.reverseScan.importComplete')}</div>
                </div>
              ) : (
                <div>
                  <p className="text-sm mb-4">{selectedIds.size} items selected for import</p>
                  <button
                    onClick={handleImport}
                    disabled={importing || selectedIds.size === 0}
                    className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 disabled:opacity-50"
                  >
                    {importing ? t('skill.reverseScan.importing') : t('skill.reverseScan.importSelected')}
                  </button>
                  {importError && (
                    <p className="mt-3 text-sm text-red-600 dark:text-red-400">{t('skill.reverseScan.importError')}</p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-between mt-6 pt-4 border-t dark:border-gray-700">
          <button
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            disabled={step === 1}
            className="px-4 py-2 text-gray-600 dark:text-gray-300 hover:text-gray-800 disabled:opacity-50"
          >
            {t('common.previous')}
          </button>
          {step === 2 && (
            <button
              onClick={() => setStep((s) => Math.min(3, s + 1))}
              className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600"
            >
              {t('common.next')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function SkillDoctorDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { fetchSkills } = useSkillStore();
  const [checking, setChecking] = useState(true);
  const [result, setResult] = useState<any>(null);
  const [fixing, setFixing] = useState(false);
  const [fixResult, setFixResult] = useState<any>(null);

  useEffect(() => {
    api.checkSkillConsistency().then((r) => {
      setResult(r);
      setChecking(false);
    });
  }, []);

  const handleFixAll = async () => {
    setFixing(true);
    try {
      const r = await api.fixSkillConsistency();
      setFixResult(r);
      await fetchSkills();
    } finally {
      setFixing(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-6 w-[560px] max-h-[80vh] flex flex-col">
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-lg font-semibold">{t('skill.doctor.title')}</h3>
          <button onClick={onClose} className="text-gray-400 dark:text-gray-500 hover:text-gray-600">&#x2715;</button>
        </div>

        {checking ? (
          <div className="flex-1 flex items-center justify-center py-12">
            <p className="text-gray-500 dark:text-gray-400">{t('common.loading')}</p>
          </div>
        ) : fixResult ? (
          <div className="flex-1 overflow-auto space-y-4">
            <div className="text-center py-6">
              <div className="text-green-600 dark:text-green-400 text-lg font-medium">{t('skill.doctor.fixComplete')}</div>
            </div>
            {fixResult.synced.length > 0 && (
              <div className="p-3 bg-green-50 dark:bg-green-900/30 rounded-lg">
                <p className="text-sm font-medium text-green-700 dark:text-green-300">{t('skill.doctor.synced', { count: fixResult.synced.length })}</p>
                <p className="text-xs text-green-600 dark:text-green-400 mt-1">{fixResult.synced.join(', ')}</p>
              </div>
            )}
            {fixResult.deleted.length > 0 && (
              <div className="p-3 bg-red-50 dark:bg-red-900/30 rounded-lg">
                <p className="text-sm font-medium text-red-700 dark:text-red-300">{t('skill.doctor.deleted', { count: fixResult.deleted.length })}</p>
                <p className="text-xs text-red-600 dark:text-red-400 mt-1">{fixResult.deleted.join(', ')}</p>
              </div>
            )}
          </div>
        ) : (
          <div className="flex-1 overflow-auto space-y-4">
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {t('skill.doctor.summary', { dirCount: result.directoryCount, dbCount: result.databaseCount })}
            </p>

            {result.consistent ? (
              <div className="text-center py-8">
                <div className="text-green-600 dark:text-green-400 text-lg font-medium">{t('skill.doctor.consistent')}</div>
              </div>
            ) : (
              <>
                <table className="w-full">
                  <thead className="bg-gray-50 dark:bg-gray-800">
                    <tr>
                      <th className="px-3 py-2 text-left text-sm">{t('common.name')}</th>
                      <th className="px-3 py-2 text-left text-sm">{t('common.status')}</th>
                      <th className="px-3 py-2 text-left text-sm">{t('common.actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.items.map((item: any, i: number) => (
                      <tr key={i} className="border-t dark:border-gray-700">
                        <td className="px-3 py-2 text-sm font-medium">{item.name}</td>
                        <td className="px-3 py-2">
                          <span className={`text-xs px-2 py-0.5 rounded ${
                            item.location === 'directory' ? 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300' : 'bg-gray-100 dark:bg-gray-900 text-gray-600 dark:text-gray-300'
                          }`}>
                            {item.location === 'directory' ? t('skill.doctor.locationDir') : t('skill.doctor.locationDb')}
                          </span>
                        </td>
                        <td className="px-3 py-2">
                          <span className={`text-xs px-2 py-0.5 rounded ${
                            item.action === 'sync' ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300' : 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300'
                          }`}>
                            {item.action === 'sync' ? t('skill.doctor.actionSync') : t('skill.doctor.actionDelete')}
                          </span>
                          {item.outOfSync && (
                            <div className="text-xs text-amber-600 dark:text-amber-400 mt-1">
                              {t('skill.doctor.staleDetail', { field: item.reason ?? 'metadata' })}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <button
                  onClick={handleFixAll}
                  disabled={fixing}
                  className="w-full px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 disabled:opacity-50"
                >
                  {fixing ? t('skill.doctor.fixing') : t('skill.doctor.fixAll')}
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function Skills() {
  const { t } = useTranslation();
  const { skills, loading, fetchSkills, deleteSkill } = useSkillStore();
  const { agents, fetchAgents } = useAgentStore();
  const [selectedSkill, setSelectedSkill] = useState<Skill | null>(null);
  const [showAddWizard, setShowAddWizard] = useState(false);
  const [showTagManager, setShowTagManager] = useState(false);
  const [showReverseScan, setShowReverseScan] = useState(false);
  const [showDoctor, setShowDoctor] = useState(false);
  const [showApplyScan, setShowApplyScan] = useState(false);
  const [showApplyDialog, setShowApplyDialog] = useState(false);
  const [showContentEditor, setShowContentEditor] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string>('');
  const [selectedAgentId, setSelectedAgentId] = useState<string>('');
  const [bulkSelected, setBulkSelected] = useState<Set<string>>(new Set());
  const [showBulkConfirm, setShowBulkConfirm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Skill | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [bulkAction, setBulkAction] = useState<'tag' | 'apply' | 'unapply' | 'delete' | null>(null);
  const [bulkApplyResources, setBulkApplyResources] = useState<ApplyResource[] | null>(null);
  const [bulkUnapplyResources, setBulkUnapplyResources] = useState<ApplyResource[] | null>(null);
  const [appliedAgentsMap, setAppliedAgentsMap] = useState<Map<string, Array<{ agentId: string; agentName: string }>>>(new Map());

  const selectedSkillResources = useMemo<ApplyResource[]>(
    () => (selectedSkill ? [{ id: selectedSkill.id, name: selectedSkill.name }] : []),
    [selectedSkill],
  );

  const toggleBulk = (id: string) => {
    setBulkSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleBulkAll = () => {
    if (bulkSelected.size === filtered.length) {
      setBulkSelected(new Set());
    } else {
      setBulkSelected(new Set(filtered.map((s) => s.id)));
    }
  };

  const handleBulkAction = async (action: 'tag' | 'apply' | 'unapply' | 'delete') => {
    setBulkAction(action);
    const selected = skills.filter((s) => bulkSelected.has(s.id));
    const mapped = selected.map((s) => ({ id: s.id, name: s.name }));
    if (action === 'apply') {
      setBulkApplyResources(mapped);
    } else if (action === 'unapply') {
      setBulkUnapplyResources(mapped);
    } else {
      setShowBulkConfirm(true);
    }
  };

  const confirmSingleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteSkill(deleteTarget.id);
      if (selectedSkill?.id === deleteTarget.id) setSelectedSkill(null);
      setBulkSelected((prev) => {
        const next = new Set(prev);
        next.delete(deleteTarget.id);
        return next;
      });
      setDeleteTarget(null);
      await fetchSkills();
    } catch (err) {
      setDeleteError(
        t('skill.deleteFailed', { error: err instanceof Error ? err.message : String(err) }),
      );
    } finally {
      setDeleting(false);
    }
  };

  const confirmBulkAction = async () => {
    if (!bulkAction) return;
    if (bulkAction === 'delete') {
      for (const id of bulkSelected) {
        await deleteSkill(id);
      }
    } else if (bulkAction === 'tag') {
      const tag = prompt('Enter tag name:');
      if (tag) {
        for (const id of bulkSelected) {
          await api.addSkillTag(id, tag);
        }
      }
    }
    await fetchSkills();
    setBulkSelected(new Set());
    setShowBulkConfirm(false);
    setBulkAction(null);
  };

  useEffect(() => {
    fetchAgents();
  }, [fetchAgents]);

  useEffect(() => {
    fetchSkills({ agentId: selectedAgentId || undefined });
  }, [fetchSkills, selectedAgentId]);

  useEffect(() => {
    if (skills.length === 0) return;
    const loadAppliedAgents = async () => {
      const map = new Map<string, Array<{ agentId: string; agentName: string }>>();
      for (const skill of skills) {
        try {
          const agents = await api.getAppliedAgentsForSkill(skill.id);
          map.set(skill.id, agents);
        } catch {
          map.set(skill.id, []);
        }
      }
      setAppliedAgentsMap(map);
    };
    loadAppliedAgents();
  }, [skills]);

  const allTags = Array.from(new Set(skills.flatMap((s) => s.tags))).sort((a, b) => a.localeCompare(b));

  const filtered = skills
    .filter((s) => {
      if (selectedTag && !s.tags.includes(selectedTag)) return false;
      if (!searchQuery) return true;
      const q = searchQuery.toLowerCase();
      return s.name.toLowerCase().includes(q) || (s.description?.toLowerCase().includes(q) ?? false);
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  if (loading) return <div>{t('common.loading')}</div>;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-2xl font-bold">{t('skill.title')}</h2>
        <div className="flex gap-2">
          <button
            onClick={() => setShowDoctor(true)}
            className="px-4 py-2 border dark:border-gray-700 border-yellow-500 text-yellow-600 dark:text-yellow-400 rounded-lg hover:bg-yellow-50"
          >
            {t('skill.doctor.button')}
          </button>
          <button
            onClick={() => setShowReverseScan(true)}
            className="px-4 py-2 border dark:border-gray-700 border-blue-500 text-blue-600 dark:text-blue-400 rounded-lg hover:bg-blue-50"
          >
            {t('dashboard.reverseScan')}
          </button>
          <button
            onClick={() => setShowApplyScan(true)}
            className="px-4 py-2 border dark:border-gray-700 border-purple-500 text-purple-600 dark:text-purple-400 rounded-lg hover:bg-purple-50"
          >
            {t('skill.applyScan.button')}
          </button>
          <button
            onClick={() => setShowTagManager(true)}
            className="px-4 py-2 border dark:border-gray-700 border-gray-300 dark:border-gray-700 text-gray-600 dark:text-gray-300 rounded-lg hover:bg-gray-50"
          >
            {t('skill.tagManager.title')}
          </button>
          <button
            onClick={() => setShowAddWizard(true)}
            className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600"
          >
            {t('skill.addSkill')}
          </button>
        </div>
      </div>

      <div className="mb-4 flex items-center gap-2">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={t('common.search')}
          className="px-3 py-2 text-sm border dark:border-gray-700 rounded-lg w-72 focus:ring-2 focus:ring-blue-500 focus:outline-none"
        />
        <select
          value={selectedTag}
          onChange={(e) => setSelectedTag(e.target.value)}
          className="px-3 py-2 text-sm border dark:border-gray-700 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
        >
          <option value="">{t('common.allTags')}</option>
          {allTags.map((tag) => (
            <option key={tag} value={tag}>{tag}</option>
          ))}
        </select>
        <select
          value={selectedAgentId}
          onChange={(e) => setSelectedAgentId(e.target.value)}
          className="px-3 py-2 text-sm border dark:border-gray-700 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
        >
          <option value="">{t('common.allAgents')}</option>
          {agents.map((agent) => (
            <option key={agent.id} value={agent.id}>{agent.name}</option>
          ))}
        </select>
      </div>

      <div className="flex gap-6">
        <div className="flex-1 min-w-0 overflow-x-auto">
          {filtered.length === 0 ? (
            <p className="text-gray-600 dark:text-gray-300">{t('common.noData')}</p>
          ) : (
            <table className="w-full bg-white dark:bg-gray-800 rounded-lg shadow">
              <thead className="bg-gray-50 dark:bg-gray-800">
                <tr>
                  <th className="px-4 py-2 text-left w-8">
                    <input
                      type="checkbox"
                      checked={bulkSelected.size === filtered.length && filtered.length > 0}
                      onChange={toggleBulkAll}
                    />
                  </th>
                  <th className="px-4 py-2 text-left">{t('skill.name')}</th>
                  <th className="px-4 py-2 text-left">{t('skill.description')}</th>
                  <th className="px-4 py-2 text-left">{t('skill.tags')}</th>
                  <th className="px-4 py-2 text-left">{t('skill.appliedAgents')}</th>
                  <th className="px-4 py-2 text-left">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((skill) => (
                  <tr
                    key={skill.id}
                    className={`border-t dark:border-gray-700 cursor-pointer hover:bg-gray-50 ${selectedSkill?.id === skill.id ? 'bg-blue-50 dark:bg-blue-900/30' : ''}`}
                    onClick={() => setSelectedSkill(skill)}
                  >
                    <td className="px-4 py-2" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={bulkSelected.has(skill.id)}
                        onChange={() => toggleBulk(skill.id)}
                      />
                    </td>
                    <td className="px-4 py-2 font-medium">{skill.name}</td>
                    <td className="px-4 py-2 text-sm text-gray-600 dark:text-gray-300 truncate max-w-[200px]">{skill.description ?? '-'}</td>
                    <td className="px-4 py-2">
                      <div className="flex flex-wrap gap-1">
                        {skill.tags.slice(0, 3).map((tag) => (
                          <span key={tag} className="text-xs px-1.5 py-0.5 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded">{tag}</span>
                        ))}
                        {skill.tags.length > 3 && <span className="text-xs text-gray-400 dark:text-gray-500">+{skill.tags.length - 3}</span>}
                      </div>
                    </td>
                    <td className="px-4 py-2">
                      <div className="flex flex-wrap gap-1">
                        {(appliedAgentsMap.get(skill.id) ?? []).slice(0, 3).map((a) => (
                          <span key={a.agentId} className="text-xs px-1.5 py-0.5 bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300 rounded">{a.agentName}</span>
                        ))}
                        {(appliedAgentsMap.get(skill.id) ?? []).length > 3 && (
                          <span className="text-xs text-gray-400 dark:text-gray-500">+{(appliedAgentsMap.get(skill.id) ?? []).length - 3}</span>
                        )}
                        {(appliedAgentsMap.get(skill.id) ?? []).length === 0 && (
                          <span className="text-xs text-gray-400 dark:text-gray-500">-</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteError(null);
                          setDeleteTarget(skill);
                        }}
                        className="text-sm text-red-600 dark:text-red-400 hover:text-red-800"
                      >
                        {t('common.delete')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {selectedSkill && (
          <SkillDetail
            skill={selectedSkill}
            appliedAgents={appliedAgentsMap.get(selectedSkill.id) ?? []}
            onClose={() => setSelectedSkill(null)}
            onApply={() => setShowApplyDialog(true)}
            onEditContent={() => setShowContentEditor(true)}
          />
        )}
      </div>

      {showContentEditor && selectedSkill && (
        <SkillContentEditor
          skill={selectedSkill}
          onClose={() => {
            setShowContentEditor(false);
            fetchSkills();
          }}
        />
      )}

      {showAddWizard && <SkillAddWizard onClose={() => setShowAddWizard(false)} />}
      {showTagManager && <TagManager onClose={() => setShowTagManager(false)} />}
      {showReverseScan && <ReverseScanWizard onClose={() => setShowReverseScan(false)} />}
      {showApplyScan && <ApplyScanWizard onClose={() => setShowApplyScan(false)} />}
      {showDoctor && <SkillDoctorDialog onClose={() => setShowDoctor(false)} />}
      {showApplyDialog && selectedSkill && (
        <ApplyToAgentDialog
          resourceType="skill"
          resources={selectedSkillResources}
          onClose={() => {
            setShowApplyDialog(false);
            fetchSkills();
          }}
        />
      )}

      {bulkApplyResources && (
        <ApplyToAgentDialog
          resourceType="skill"
          resources={bulkApplyResources}
          onClose={() => {
            setBulkApplyResources(null);
            setBulkAction(null);
            setBulkSelected(new Set());
            fetchSkills();
          }}
        />
      )}

      {bulkUnapplyResources && (
        <UnapplyFromAgentDialog
          resourceType="skill"
          resources={bulkUnapplyResources}
          onClose={() => {
            setBulkUnapplyResources(null);
            setBulkAction(null);
            setBulkSelected(new Set());
            fetchSkills();
          }}
        />
      )}

      <BulkActionBar
        selectedCount={bulkSelected.size}
        onTag={() => handleBulkAction('tag')}
        onApply={() => handleBulkAction('apply')}
        onUnapply={() => handleBulkAction('unapply')}
        onDelete={() => handleBulkAction('delete')}
      />

      {showBulkConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-6 w-[400px]">
            <h3 className="text-lg font-semibold mb-4">{t('bulk.confirmAction')}</h3>
            <p className="text-sm text-gray-600 dark:text-gray-300 mb-6">
              {bulkAction === 'delete'
                ? t('bulk.confirmDelete', { count: bulkSelected.size })
                : `${bulkAction} ${bulkSelected.size} items?`}
            </p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setShowBulkConfirm(false)}
                className="px-4 py-2 text-gray-600 dark:text-gray-300 hover:text-gray-800"
              >
                {t('common.cancel')}
              </button>
              <button
                onClick={confirmBulkAction}
                className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600"
              >
                {t('common.confirm')}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-6 w-[420px]">
            <h3 className="text-lg font-semibold mb-4">{t('skill.deleteSkill')}</h3>
            <p className="text-sm text-gray-700 dark:text-gray-200 mb-2">
              {t('skill.deleteConfirm', { name: deleteTarget.name })}
            </p>
            <p className="text-sm text-red-600 dark:text-red-400 mb-3">
              {t('skill.deleteWarning')}
            </p>
            {deleteTarget.sourcePath && (
              <p className="text-xs font-mono text-gray-600 dark:text-gray-300 break-all bg-gray-100 dark:bg-gray-900 rounded p-2 mb-4">
                {t('skill.deletePath', { path: deleteTarget.sourcePath })}
              </p>
            )}
            {deleteError && (
              <p className="text-sm text-red-600 dark:text-red-400 mb-4 break-all">{deleteError}</p>
            )}
            <div className="flex justify-end gap-3">
              <button
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteError(null);
                }}
                disabled={deleting}
                className="px-4 py-2 text-gray-600 dark:text-gray-300 hover:text-gray-800 disabled:opacity-50"
              >
                {t('common.cancel')}
              </button>
              <button
                onClick={confirmSingleDelete}
                disabled={deleting}
                className="px-4 py-2 bg-red-500 text-white rounded-lg hover:bg-red-600 disabled:opacity-50"
              >
                {deleting ? t('common.loading') : t('common.delete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
