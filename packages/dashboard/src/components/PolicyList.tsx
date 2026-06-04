import { useState, useEffect } from 'react';

interface PolicyRule {
  name:       string;
  action:     'allow' | 'block' | 'require_approval';
  tool:       string;
  condition?: string;
  reason?:    string;
}

const ACTION_STYLES: Record<string, string> = {
  allow:            'bg-green-900 text-green-300',
  block:            'bg-red-900 text-red-300',
  require_approval: 'bg-yellow-900 text-yellow-300',
};

export default function PolicyList() {
  const [rules, setRules] = useState<PolicyRule[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/policies')
      .then((r) => r.json())
      .then((data: { rules?: PolicyRule[] }) => setRules(data.rules ?? []))
      .catch(() => setError('Could not load policies — is the API server running?'));
  }, []);

  if (error) return <p className="text-red-400">{error}</p>;

  return (
    <div>
      <h2 className="text-xl font-semibold mb-6">
        Active Policies
        <span className="ml-2 text-sm font-normal text-gray-500">
          ({rules.length} rules, evaluated top-to-bottom)
        </span>
      </h2>

      {rules.length === 0 ? (
        <p className="text-gray-400 text-sm">Loading...</p>
      ) : (
        <div className="space-y-3">
          {rules.map((rule, i) => (
            <div
              key={rule.name}
              className="bg-gray-900 border border-gray-800 rounded-xl p-4 flex items-start gap-4"
            >
              <span className="text-gray-600 text-sm w-6 text-right shrink-0 mt-0.5">
                {i + 1}
              </span>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="font-mono text-sm text-white">{rule.name}</span>
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                    ACTION_STYLES[rule.action] ?? 'bg-gray-700 text-gray-300'
                  }`}>
                    {rule.action}
                  </span>
                  <span className="font-mono text-xs text-indigo-300 bg-indigo-950 px-2 py-0.5 rounded">
                    {rule.tool}
                  </span>
                </div>
                {rule.condition && (
                  <p className="mt-1 text-xs text-gray-400">
                    <span className="text-gray-500">condition:</span>{' '}
                    <code className="text-amber-300">{rule.condition}</code>
                  </p>
                )}
                {rule.reason && (
                  <p className="mt-1 text-xs text-gray-500">{rule.reason}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
