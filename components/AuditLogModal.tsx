import React, { useMemo, useState } from 'react';
import { Download, History, Search, X } from 'lucide-react';
import { Project } from '../types';
import { sortedAuditTrail } from '../services/audit';
import { csvBlob } from '../services/csv';
import { downloadBlob } from '../services/download';
import { DialogOverlay } from './ui/DialogOverlay';

interface Props {
  project: Project;
  onClose: () => void;
}

const ACTION_LABELS: Record<string, string> = {
  'project.created': 'Computo creato',
  'project.deleted': 'Spostato nel cestino',
  'project.restored': 'Ripristinato dal cestino',
  'project.updated': 'Computo modificato',
  'project.duplicated': 'Computo duplicato',
  'team.updated': 'Permessi aggiornati',
  'template.created': 'Modello creato',
  'template.applied': 'Computo creato da modello',
  'price.review.applied': 'Revisione prezzi applicata',
  'pricebook.imported': 'Prezzario importato',
  'library.created': 'Libreria creata',
  'sal.submitted': 'SAL inviato',
  'sal.approved': 'SAL approvato',
  'sal.reopened': 'SAL riaperto',
};

function actionLabel(action: string): string {
  return ACTION_LABELS[action] || action;
}

export const AuditLogModal: React.FC<Props> = ({ project, onClose }) => {
  const [query, setQuery] = useState('');
  const events = useMemo(() => {
    const all = sortedAuditTrail(project);
    const term = query.trim().toLowerCase();
    if (!term) return all;
    return all.filter(event =>
      `${event.actorEmail} ${event.action} ${actionLabel(event.action)} ${event.details || ''}`
        .toLowerCase()
        .includes(term));
  }, [project, query]);

  const exportCsv = () => {
    const rows: unknown[][] = [
      ['Data', 'Utente', 'Azione', 'Dettagli'],
      ...events.map(event => [
        new Date(event.at).toLocaleString('it-IT'),
        event.actorEmail,
        actionLabel(event.action),
        event.details || '',
      ]),
    ];
    downloadBlob(csvBlob(rows), `registro_attivita_${project.name.replace(/[^\w.-]+/g, '_')}.csv`);
  };

  return (
    <DialogOverlay
      onClose={onClose}
      label="Registro attività"
      className="fixed inset-0 z-[170] flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-sm sm:p-6"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <History size={18} className="text-emerald-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900">Registro attività</h2>
              <p className="text-[11px] text-slate-500">Ultimi {events.length} eventi del computo</p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={exportCsv} disabled={events.length === 0} className="btn btn-neutral" title="Esporta registro in CSV">
              <Download size={15} /> <span className="hidden sm:inline">CSV</span>
            </button>
            <button onClick={onClose} className="btn btn-ghost btn-icon" aria-label="Chiudi" title="Chiudi"><X size={18} /></button>
          </div>
        </div>

        <div className="border-b border-slate-200 p-3">
          <div className="relative">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={event => setQuery(event.target.value)}
              className="field pl-9"
              placeholder="Filtra per utente, azione o dettaglio…"
              aria-label="Filtra registro attività"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3">
          {events.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-10 text-center text-sm text-slate-500">
              <History size={32} className="text-slate-300" />
              Nessun evento registrato.
            </div>
          ) : (
            <ol className="relative space-y-3 border-l border-slate-200 pl-4">
              {events.map(event => (
                <li key={event.id} className="relative">
                  <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-500" />
                  <div className="text-xs font-semibold text-slate-800">{actionLabel(event.action)}</div>
                  <div className="text-[11px] text-slate-500">
                    {new Date(event.at).toLocaleString('it-IT')} · {event.actorEmail}
                  </div>
                  {event.details && <div className="mt-0.5 text-[11px] text-slate-600">{event.details}</div>}
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </DialogOverlay>
  );
};
