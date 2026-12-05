import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Send } from 'lucide-react';
import { RfqInvitePayload } from '../types';
import { getRfqInvite, submitRfqOffer } from '../services/supplierPortal';
import { currency } from '../services/format';

interface Props {
  token: string;
}

export const SupplierOfferPage: React.FC<Props> = ({ token }) => {
  const [invite, setInvite] = useState<RfqInvitePayload | null>(null);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getRfqInvite(token)
      .then(payload => {
        if (cancelled) return;
        setInvite(payload);
        const initial: Record<string, string> = {};
        payload.items.forEach(item => {
          const existing = payload.existingOffer?.prices?.[item.id];
          initial[item.id] = existing != null ? String(existing) : '';
        });
        setPrices(initial);
        setNotes(payload.existingOffer?.notes || '');
        setDone(Boolean(payload.existingOffer));
      })
      .catch(err => { if (!cancelled) setError(err instanceof Error ? err.message : 'Invito non valido.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [token]);

  const total = useMemo(
    () => Object.values(prices).reduce((sum, value) => sum + (parseFloat(value.replace(',', '.')) || 0), 0),
    [prices],
  );

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSending(true);
    try {
      const numeric: Record<string, number> = {};
      Object.entries(prices).forEach(([itemId, value]) => {
        const parsed = parseFloat(value.replace(',', '.'));
        if (Number.isFinite(parsed) && parsed > 0) numeric[itemId] = parsed;
      });
      if (Object.keys(numeric).length === 0) {
        throw new Error('Inserisci almeno un prezzo.');
      }
      await submitRfqOffer(token, numeric, notes);
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invio non riuscito.');
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100">
        <Loader2 className="animate-spin text-emerald-600" size={36} />
      </main>
    );
  }

  if (error && !invite) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
        <div className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 text-center shadow-xl">
          <AlertCircle className="mx-auto mb-3 text-red-500" size={36} />
          <h1 className="text-lg font-bold text-slate-900">Link non valido</h1>
          <p className="mt-2 text-sm text-slate-600">{error}</p>
          <p className="mt-4 text-xs text-slate-400">Chiedi al tecnico un nuovo link per inserire l’offerta.</p>
        </div>
      </main>
    );
  }

  if (!invite) return null;

  return (
    <main className="min-h-screen bg-slate-100 px-3 py-6 sm:px-6">
      <div className="mx-auto max-w-4xl">
        <header className="mb-4 flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <img src={`${import.meta.env.BASE_URL}brand/stimia-badge.png`} alt="Stimia" className="h-10 w-10 rounded-xl" />
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold text-slate-900">Offerta per {invite.projectName}</h1>
            <p className="text-xs text-slate-500">{invite.companyName} · richiesta {invite.rfqId}</p>
          </div>
        </header>

        {done && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
            <div>
              <b>Offerta registrata.</b> Puoi modificare i prezzi e inviarla di nuovo: verrà aggiornata l’ultima versione.
            </div>
          </div>
        )}

        {error && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            <AlertCircle size={18} className="shrink-0" /> {error}
          </div>
        )}

        <form onSubmit={submit} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-4 py-3">
            <h2 className="text-sm font-bold text-slate-900">Voci da preventivare</h2>
            <p className="text-[11px] text-slate-500">
              Inserisci il prezzo unitario in euro per le lavorazioni. Le quantità sono indicative e non modificabili.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2">Codice</th>
                  <th className="min-w-[220px] px-3 py-2">Descrizione</th>
                  <th className="px-3 py-2">U.M.</th>
                  <th className="px-3 py-2 text-right">Q.tà</th>
                  <th className="w-32 px-3 py-2 text-right">Prezzo unitario €</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invite.items.map(item => (
                  <tr key={item.id}>
                    <td className="px-3 py-2 font-mono font-semibold text-slate-700">{item.code}</td>
                    <td className="px-3 py-2 text-slate-800">{item.description}</td>
                    <td className="px-3 py-2 text-slate-500">{item.uom}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-600">{item.qty.toLocaleString('it-IT')}</td>
                    <td className="px-3 py-2">
                      <input
                        value={prices[item.id] || ''}
                        onChange={event => setPrices(previous => ({ ...previous, [item.id]: event.target.value.replace(/[^\d.,]/g, '') }))}
                        className="field h-9 text-right tabular-nums"
                        placeholder="0,00"
                        inputMode="decimal"
                        aria-label={`Prezzo per ${item.code}`}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-3 border-t border-slate-200 p-4">
            <label className="block text-xs font-semibold text-slate-700">
              Note, marche o specifiche tecniche
              <textarea value={notes} onChange={event => setNotes(event.target.value)} className="field mt-1 h-24 resize-none" />
            </label>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm text-slate-600">
                Totale offerta: <b className="text-lg text-emerald-700">{currency(total)}</b>
              </div>
              <button type="submit" disabled={sending} className="btn btn-primary h-11 px-5 text-sm">
                {sending ? <Loader2 size={17} className="animate-spin" /> : <Send size={17} />}
                {done ? 'Aggiorna offerta' : 'Invia offerta'}
              </button>
            </div>
          </div>
        </form>

        <p className="mt-3 text-center text-[10px] text-slate-400">
          Link valido fino al {invite.expiresAt ? new Date(invite.expiresAt).toLocaleDateString('it-IT') : '—'}.
          Non condividere questo indirizzo con persone non autorizzate.
        </p>
      </div>
    </main>
  );
};
