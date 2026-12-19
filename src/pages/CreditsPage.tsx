import React, { useState } from 'react';
import { SegmentedFilter } from '../components/SegmentedFilter';
import { StatCard } from '../components/StatCard';
import { useSkillSwap } from '../context/SkillSwapContext';
import { useDocumentTitle } from '../hooks/useSkillSwapHooks';

type CreditFilter = 'all' | 'earned' | 'spent';

export const CreditsPage: React.FC = () => {
  const { currentUser, transactions } = useSkillSwap();
  useDocumentTitle('Credit Transaction History');

  const [filter, setFilter] = useState<CreditFilter>('all');

  if (!currentUser) return null;

  const earned = transactions.filter((t) => t.amount > 0).reduce((a, b) => a + b.amount, 0);
  const spent = transactions.filter((t) => t.amount < 0).reduce((a, b) => a + Math.abs(b.amount), 0);
  const list = transactions.filter((t) =>
    filter === 'all' ? true : filter === 'earned' ? t.amount > 0 : t.amount < 0
  );

  return (
    <div className="py-2">
      <h1 className="h2 fw-bold mb-1">Credit Transaction History</h1>
      <p className="text-muted mb-4">
        Virtual credits have no monetary value and track teaching &amp; learning exchanges.
      </p>

      <div className="ss-grid-3 mb-4">
        <StatCard label="Current Balance" value={currentUser.credits} tone="brand" />
        <StatCard label="Credits Earned" value={`+${earned}`} tone="success" />
        <StatCard label="Credits Spent" value={`-${spent}`} tone="danger" />
      </div>

      <section className="ss-card" aria-labelledby="ledger-heading">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <h2 id="ledger-heading" className="h5 fw-bold mb-0">
            Ledger
          </h2>
          <SegmentedFilter<CreditFilter>
            ariaLabel="Filter credit transactions"
            value={filter}
            onChange={setFilter}
            options={[
              { key: 'all', label: 'All' },
              { key: 'earned', label: 'Earned' },
              { key: 'spent', label: 'Spent' },
            ]}
          />
        </div>

        <div className="table-responsive">
          <table className="table align-middle mb-0">
            <thead>
              <tr className="small text-muted">
                <th>Date</th>
                <th>Type</th>
                <th>Skill</th>
                <th>Partner</th>
                <th>Details</th>
                <th className="text-end">Amount</th>
                <th className="text-end">Balance</th>
              </tr>
            </thead>
            <tbody>
              {list.map((t) => (
                <tr key={t.id}>
                  <td className="ss-mono small">{t.createdAt}</td>
                  <td className="small text-capitalize">{t.type.replace('_', ' ')}</td>
                  <td className="small fw-semibold">{t.skill}</td>
                  <td className="small">{t.partnerName}</td>
                  <td className="small text-muted">{t.description}</td>
                  <td
                    className={`text-end ss-mono fw-bold ${
                      t.amount >= 0 ? 'text-success' : 'text-danger'
                    }`}
                  >
                    {t.amount >= 0 ? `+${t.amount}` : t.amount}
                  </td>
                  <td className="text-end ss-mono">{t.balanceAfter}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
