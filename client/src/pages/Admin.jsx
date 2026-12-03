import { useSearchParams } from 'react-router';
import ActivityPanel from '../components/admin/ActivityPanel.jsx';
import FoldersPanel from '../components/admin/FoldersPanel.jsx';
import UsersPanel from '../components/admin/UsersPanel.jsx';
import { useToast } from '../components/Toast.jsx';

const TABS = [
  { id: 'users', label: 'Users', panel: UsersPanel },
  { id: 'folders', label: 'Folders', panel: FoldersPanel },
  { id: 'activity', label: 'Activity', panel: ActivityPanel },
];

export default function Admin() {
  const [params, setParams] = useSearchParams();
  const [toast, flash] = useToast();
  const active = TABS.find((t) => t.id === params.get('tab')) ?? TABS[0];
  const Panel = active.panel;

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight">Admin</h1>
      <p className="mt-1 text-sm text-slate-500">Manage who can use DocFlow, what they can do, and where documents are filed.</p>

      <div className="mt-6 flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={t.id === active.id}
            onClick={() => setParams(t.id === 'users' ? {} : { tab: t.id })}
            className={`-mb-px whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium ${
              t.id === active.id
                ? 'border-indigo-600 text-indigo-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mt-6">
        <Panel flash={flash} />
      </div>
      {toast}
    </div>
  );
}
