import { useState, useEffect } from 'react';
import AuditLog from './components/AuditLog.js';
import PolicyList from './components/PolicyList.js';
import Stats from './components/Stats.js';

type Tab = 'audit' | 'policies' | 'stats';

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>('audit');
  const [totalCount, setTotalCount] = useState<number | null>(null);

  // Poll for new entries every 5 seconds and update the count badge
  useEffect(() => {
    const refresh = () => {
      fetch('/api/stats')
        .then((r) => r.json())
        .then((data: { total?: number }) => setTotalCount(data.total ?? 0))
        .catch(() => {});
    };
    refresh();
    const interval = setInterval(refresh, 5000);
    return () => clearInterval(interval);
  }, []);

  const tabs: { id: Tab; label: string }[] = [
    { id: 'audit',    label: 'Audit Log' },
    { id: 'policies', label: 'Policies' },
    { id: 'stats',    label: 'Stats' },
  ];

  return (
    <div className="min-h-screen bg-gray-950 text-gray-100">
      {/* Header */}
      <header className="bg-gray-900 border-b border-gray-800 px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-indigo-600 rounded-lg flex items-center justify-center font-bold text-white text-sm">
              AG
            </div>
            <h1 className="text-lg font-semibold text-white">AgentGuard</h1>
            <span className="text-xs text-gray-500 mt-0.5">governance dashboard</span>
          </div>
          {totalCount !== null && (
            <span className="text-xs text-gray-400">
              {totalCount} total log entries
            </span>
          )}
        </div>
      </header>

      {/* Tab bar */}
      <nav className="bg-gray-900 border-b border-gray-800 px-6">
        <div className="max-w-6xl mx-auto flex gap-1">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
                activeTab === tab.id
                  ? 'border-indigo-500 text-indigo-400'
                  : 'border-transparent text-gray-400 hover:text-gray-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </nav>

      {/* Content */}
      <main className="max-w-6xl mx-auto px-6 py-8">
        {activeTab === 'audit'    && <AuditLog />}
        {activeTab === 'policies' && <PolicyList />}
        {activeTab === 'stats'    && <Stats />}
      </main>
    </div>
  );
}
