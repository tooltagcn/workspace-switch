import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../lib/ipc.js';
import { useProjectStore } from '../../stores/projectStore.js';

interface Props {
  open: boolean;
  onClose: () => void;
}

export default function ProjectAddDialog({ open, onClose }: Props) {
  const { t } = useTranslation();
  const { createProject, selectProject } = useProjectStore();
  const [projectPath, setProjectPath] = useState('');
  const [projectName, setProjectName] = useState('');
  const [error, setError] = useState('');

  if (!open) return null;

  const handleBrowse = async () => {
    const result = await api.openDirectoryDialog();
    if (!result.canceled && result.path) {
      setProjectPath(result.path);
      setProjectName((prev) => prev || (result.path!.split(/[\\/]/).filter(Boolean).pop() ?? ''));
      setError('');
    }
  };

  const handleSubmit = async () => {
    if (!projectPath.trim()) {
      setError(t('project.pathRequired'));
      return;
    }
    try {
      const project = await createProject({ path: projectPath.trim(), name: projectName.trim() || undefined });
      setProjectPath('');
      setProjectName('');
      setError('');
      onClose();
      await selectProject(project.id);
    } catch (err) {
      setError(String(err));
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl w-full max-w-md p-6">
        <h2 className="text-lg font-semibold mb-4">{t('project.addProject')}</h2>

        {error && (
          <div className="mb-4 p-3 bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-300 rounded text-sm">{error}</div>
        )}

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">
              {t('project.path')} <span className="text-red-500 dark:text-red-400">*</span>
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={projectPath}
                onChange={(e) => setProjectPath(e.target.value)}
                placeholder="/path/to/project"
                className="flex-1 min-w-0 px-3 py-2 border dark:border-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="button"
                onClick={handleBrowse}
                className="shrink-0 px-3 py-2 text-sm text-gray-600 dark:text-gray-300 border dark:border-gray-700 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700"
              >
                {t('project.browse')}
              </button>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">
              {t('common.name')} <span className="text-gray-400 dark:text-gray-500">({t('project.nameOptional')})</span>
            </label>
            <input
              type="text"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="My Project"
              className="w-full px-3 py-2 border dark:border-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <div className="flex justify-end gap-3 mt-6">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 rounded-lg"
          >
            {t('common.cancel')}
          </button>
          <button
            onClick={handleSubmit}
            className="px-4 py-2 text-sm bg-blue-500 text-white rounded-lg hover:bg-blue-600"
          >
            {t('project.addProject')}
          </button>
        </div>
      </div>
    </div>
  );
}
