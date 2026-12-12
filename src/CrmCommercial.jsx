import { useState } from 'react';
import { auth } from './data.js';

const labels = {
  confirmed_exhibitors: 'Confirmed exhibitors',
  confirmed_sqm: 'Confirmed m²',
  open_leads: 'Open leads',
  proposal_count: 'Open proposals',
  confirmed_missing_stand: 'Confirmed without stand',
  confirmed_missing_hall: 'Confirmed without hall',
  confirmed_missing_area: 'Confirmed without area',
};

export function useCrmFigures(editionId) {
  const [results, setResults] = useState({});
  const current = results[editionId] ?? {};
  async function refresh() {
    if (!editionId || current.busy) return;
    const update = (patch) => setResults((previous) => ({
      ...previous, [editionId]: { ...previous[editionId], ...patch },
    }));
    update({ busy: true, error: '' });
    try {
      const { data, error } = await auth.functions.invoke('crm-figures', { body: { editionId } });
      if (error) {
        const payload = error.context?.json ? await error.context.json().catch(() => null) : null;
        throw new Error(payload?.error || 'CRM refresh failed. Try again.');
      }
      if (data?.editionId !== editionId || !data?.figures ||
          !Number.isFinite(Date.parse(data.refreshedAt))) throw new Error('Invalid CRM response.');
      const figures = Object.fromEntries(Object.keys(labels).map((field) => [field, Number(data.figures[field])]));
      if (Object.values(figures).some((value) => !Number.isFinite(value) || value < 0)) {
        throw new Error('The CRM returned an invalid figure.');
      }
      update({ result: { figures, refreshedAt: data.refreshedAt } });
    } catch (problem) {
      update({ error: problem.message || 'CRM refresh failed.' });
    } finally {
      update({ busy: false });
    }
  }
  return { ...current, refresh };
}

const format = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });

export function CrmCommercial({ result, busy, error, refresh }) {
  return <section className="surface crm-commercial">
    <div className="surface-heading">
      <h2>FGEnergy CRM figures</h2>
      <button onClick={refresh} disabled={busy}>{busy ? 'Refreshing…' : 'Refresh from CRM'}</button>
    </div>
    {error && <p className="notice" role="alert">{error}</p>}
    {result && <>
      <p className="record-meta">Last successful refresh <time dateTime={result.refreshedAt}>
        {new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(result.refreshedAt))}
      </time></p>
      <dl className="portfolio-stats">{Object.entries(labels).map(([field, label]) => <div key={field}>
        <dt>{label}</dt><dd>{format.format(result.figures[field])}</dd>
      </div>)}</dl>
    </>}
  </section>;
}
