import React, { useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Check, RefreshCw, X } from 'lucide-react';
import { Project } from '../types';
import { DialogOverlay } from './ui/DialogOverlay';
import { applyPriceReview, buildPriceReview } from '../services/priceReview';
import { appendAuditEvent } from '../services/audit';
import { currency } from '../services/format';

interface Props {
  project: Project;
  currentUser: string;
  onApply: (project: Project) => void;
  onClose: () => void;
}

function money(value: number): string {
  return currency(value);
}

export const PriceReviewModal: React.FC<Props> = ({ project, currentUser, onApply, onClose }) => {
  const rows = useMemo(() => buildPriceReview(project), [project]);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(rows.map(row => row.itemId)));

  const toggle = (itemId: string) => {
    setSelected(previous => {
      const next = new Set(previous);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  };

  const allSelected = rows.length > 0 && rows.every(row => selected.has(row.itemId));
  const toggleAll = () => {
    setSelected(allSelected ? new Set() : new Set(rows.map(row => row.itemId)));
  };

  const apply = () => {
    if (selected.size === 0) return;
    const updated = appendAuditEvent(
      applyPriceReview(project, rows, selected, currentUser),
      currentUser,
      'price.review.applied',
      `${selected.size} prezzi aggiornati dal prezzario`,
    );
    onApply(updated);
    onClose();
  };

  return (
    <DialogOverlay
      onClose={onClose}
      label="Revisione prezzi"
      className="fixed inset-0 z-[160] flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-sm sm:p-6"
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <RefreshCw size={18} className="text-emerald-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900">Revisione prezzi</h2>
              <p className="text-[11px] text-slate-500">Confronta le voci con i prezzi attuali dei prezzari collegati</p>
            </div>
          </div>
          <button onClick={onClose} className="btn btn-ghost btn-icon" aria-label="Chiudi" title="Chiudi"><X size={18} /></button>
        </div>

        <div className="flex-1 overflow-auto p-3 sm:p-4">
          {rows.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-center text-sm text-slate-500">
              <RefreshCw size={32} className="text-slate-300" />
              Nessuna differenza tra le voci del computo e i prezzari collegati.
            </div>
          ) : (
            <>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <button type="button" onClick={toggleAll} className="btn btn-neutral">
                  <span className={`flex h-4 w-4 items-center justify-center rounded border ${allSelected ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 bg-white'}`}>
                    {allSelected && <Check size={12} />}
                  </span>
                  {allSelected ? 'Deseleziona tutte' : 'Seleziona tutte'}
                </button>
                <span className="text-xs text-slate-500">{selected.size} di {rows.length} selezionate</span>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="min-w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="w-10 px-2 py-2"></th>
                      <th className="px-2 py-2">Codice</th>
                      <th className="min-w-[220px] px-2 py-2">Descrizione</th>
                      <th className="px-2 py-2 text-right">Prezzo attuale</th>
                      <th className="px-2 py-2 text-right">Nuovo prezzo</th>
                      <th className="px-2 py-2 text-right">Variazione</th>
                      <th className="px-2 py-2">Prezzario</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map(row => {
                      const isSelected = selected.has(row.itemId);
                      const positive = row.delta > 0;
                      return (
                        <tr key={row.itemId} className={isSelected ? 'bg-emerald-50/40' : 'bg-white'}>
                          <td className="px-2 py-2 align-top">
                            <button
                              type="button"
                              onClick={() => toggle(row.itemId)}
                              aria-label={`Seleziona ${row.code}`}
                              aria-pressed={isSelected}
                              className={`flex h-5 w-5 items-center justify-center rounded border ${isSelected ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 bg-white'}`}
                            >
                              {isSelected && <Check size={12} />}
                            </button>
                          </td>
                          <td className="px-2 py-2 font-mono font-semibold text-slate-700">{row.code}</td>
                          <td className="px-2 py-2">
                            <div className="line-clamp-2 text-slate-800">{row.description}</div>
                            <div className="text-[10px] text-slate-400">{row.uom} · q.tà {row.qty.toLocaleString('it-IT')}</div>
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums text-slate-600">{money(row.oldPrice)}</td>
                          <td className="px-2 py-2 text-right font-semibold tabular-nums text-slate-900">{money(row.newPrice)}</td>
                          <td className={`px-2 py-2 text-right font-semibold tabular-nums ${positive ? 'text-red-600' : 'text-emerald-700'}`}>
                            <span className="inline-flex items-center gap-0.5">
                              {positive ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
                              {money(row.delta)}
                              <span className="ml-1 text-[10px] opacity-70">({row.deltaPercent.toFixed(1)}%)</span>
                            </span>
                          </td>
                          <td className="px-2 py-2 text-[10px] text-slate-500">{row.bookName}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-slate-200 px-4 py-3">
          <p className="text-[10px] text-slate-500">L’operazione registra lo storico prezzi nella singola voce.</p>
          <div className="flex gap-2">
            <button onClick={onClose} className="btn btn-neutral">Annulla</button>
            <button onClick={apply} disabled={selected.size === 0} className="btn btn-primary">
              <Check size={15} /> Applica {selected.size > 0 ? `(${selected.size})` : ''}
            </button>
          </div>
        </div>
      </div>
    </DialogOverlay>
  );
};
