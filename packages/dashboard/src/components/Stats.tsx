import { useState, useEffect } from 'react';

interface StatsData {
  total:    number;
  allowed:  number;
  blocked:  number;
  pending:  number;
  approved: number;
  denied:   number;
}

interface Card {
  label:  string;
  key:    keyof StatsData;
  color:  string;
  bg:     string;
}

const CARDS: Card[] = [
  { label: 'Total',    key: 'total',    color: 'text-white',       bg: 'bg-gray-800' },
  { label: 'Allowed',  key: 'allowed',  color: 'text-green-400',   bg: 'bg-green-950' },
  { label: 'Blocked',  key: 'blocked',  color: 'text-red-400',     bg: 'bg-red-950' },
  { label: 'Pending',  key: 'pending',  color: 'text-yellow-400',  bg: 'bg-yellow-950' },
  { label: 'Approved', key: 'approved', color: 'text-teal-400',    bg: 'bg-teal-950' },
  { label: 'Denied',   key: 'denied',   color: 'text-orange-400',  bg: 'bg-orange-950' },
];

export default function Stats() {
  const [stats, setStats] = useState<StatsData | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = () => {
      fetch('/api/stats')
        .then((r) => r.json())
        .then(setStats)
        .catch(() => setError('Could not load stats — is the API server running?'));
    };
    load();
    const interval = setInterval(load, 5000);
    return () => clearInterval(interval);
  }, []);

  if (error) return <p className="text-red-400">{error}</p>;
  if (!stats) return <p className="text-gray-400">Loading...</p>;

  return (
    <div>
      <h2 className="text-xl font-semibold mb-6">Statistics</h2>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        {CARDS.map(({ label, key, color, bg }) => (
          <div key={key} className={`${bg} rounded-xl p-6 border border-gray-800`}>
            <p className="text-sm text-gray-400 mb-1">{label}</p>
            <p className={`text-4xl font-bold ${color}`}>{stats[key]}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
