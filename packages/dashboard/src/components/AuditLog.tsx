import { useState, useEffect, useCallback } from 'react';

interface AuditEntry {
  id:          number;
  timestamp:   string;
  toolName:    string;
  params:      Record<string, unknown>;
  decision:    string;
  reason:      string;
  ruleMatched: string | null;
  durationMs:  number | null;
}

const DECISION_STYLES: Record<string, string> = {
  allowed:  'bg-green-900 text-green-300',
  blocked:  'bg-red-900 text-red-300',
  pending:  'bg-yellow-900 text-yellow-300',
  approved: 'bg-teal-900 text-teal-300',
  denied:   'bg-orange-900 text-orange-300',
};

const PAGE_SIZE = 20;

export default function AuditLog() {
  const [entries, setEntries]   = useState<AuditEntry[]>([]);
  const [offset, setOffset]     = useState(0);
  const [filter, setFilter]     = useState('');
  const [hasMore, setHasMore]   = useState(false);
  const [error, setError]       = useState('');

  const load = useCallback(() => {
    const params = new URLSearchParams({
      limit:  String(PAGE_SIZE),
      offset: String(offset),
      ...(filter ? { decision: filter } : {}),
    });

    fetch(`/api/audit?${params}`)
      .then((r) => r.json())
      .then((data: AuditEntry[]) => {
        setEntries(data);
        setHasMore(data.length === PAGE_SIZE);
        setError('');
      })
      .catch(() => setError('Could not load audit log — is the API server running?'));
  }, [offset, filter]);

  useEffect(() => { load(); }, [load]);

  const handleFilterChange = (val: string) => {
    setFilter(val);
    setOffset(0);
  };

  if (error) return <p className="text-red-400">{error}</p>;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-semibold">Audit Log</h2>
        <select
          value={filter}
          onChange={(e) => handleFilterChange(e.target.value)}
          className="bg-gray-800 border border-gray-700 text-gray-200 text-sm rounded-lg px-3 py-2"
        >
          <option value="">All decisions</option>
          <option value="allowed">Allowed</option>
          <option value="blocked">Blocked</option>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="denied">Denied</option>
        </select>
      </div>

      {entries.length === 0 ? (
        <p className="text-gray-400 text-sm">
          No entries yet. Run the example agent to see data here.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-800">
          <table className="w-full text-sm">
            <thead className="bg-gray-900 text-gray-400">
              <tr>
                <th className="text-left px-4 py-3">Time</th>
                <th className="text-left px-4 py-3">Tool</th>
                <th className="text-left px-4 py-3">Decision</th>
                <th className="text-left px-4 py-3">Reason</th>
                <th className="text-right px-4 py-3">Duration</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800">
              {entries.map((entry) => (
                <tr key={entry.id} className="hover:bg-gray-900 transition-colors">
                  <td className="px-4 py-3 text-gray-400 whitespace-nowrap text-xs">
                    {new Date(entry.timestamp).toLocaleTimeString()}
                  </td>
                  <td className="px-4 py-3 font-mono text-indigo-300">
                    {entry.toolName}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`text-xs px-2 py-1 rounded-full font-medium ${
                      DECISION_STYLES[entry.decision] ?? 'bg-gray-700 text-gray-300'
                    }`}>
                      {entry.decision}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-gray-400 text-xs max-w-xs truncate">
                    {entry.reason}
                  </td>
                  <td className="px-4 py-3 text-right text-gray-500 text-xs">
                    {entry.durationMs != null ? `${entry.durationMs}ms` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      <div className="flex justify-between mt-4">
        <button
          onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
          disabled={offset === 0}
          className="px-4 py-2 text-sm bg-gray-800 rounded-lg disabled:opacity-40 hover:bg-gray-700"
        >
          ← Previous
        </button>
        <span className="text-sm text-gray-500 py-2">
          Showing {offset + 1}–{offset + entries.length}
        </span>
        <button
          onClick={() => setOffset(offset + PAGE_SIZE)}
          disabled={!hasMore}
          className="px-4 py-2 text-sm bg-gray-800 rounded-lg disabled:opacity-40 hover:bg-gray-700"
        >
          Next →
        </button>
      </div>
    </div>
  );
}
