import { ContractorOffer, Project, RfqOffer, RfqInvitePayload } from '../types';
import { supabase } from './supabase';
import { newId } from './ids';

function requireClient() {
  if (!supabase) throw new Error('Supabase non configurato.');
  return supabase;
}

export function buildOfferUrl(token: string): string {
  if (typeof window === 'undefined') return `?offerta=${encodeURIComponent(token)}`;
  const base = import.meta.env.BASE_URL || '/';
  return `${window.location.origin}${base}?offerta=${encodeURIComponent(token)}`;
}

/** Crea un invito tokenizzato per l'inserimento offerta da parte della ditta. */
export async function createRfqInvite(
  projectId: string,
  rfqId: string,
  companyName: string,
  email?: string,
  validDays = 30,
): Promise<{ token: string; url: string }> {
  const client = requireClient();
  const { data, error } = await client.rpc('stimia_create_rfq_invite', {
    p_project_id: projectId,
    p_rfq_id: rfqId,
    p_company_name: companyName,
    p_email: email || null,
    p_valid_days: validDays,
  });
  if (error) throw new Error(error.message);
  const token = typeof data === 'string' ? data : String(data || '');
  if (!token) throw new Error('Invito non creato.');
  return { token, url: buildOfferUrl(token) };
}

/** Legge i dati pubblici dell'invito (senza autenticazione). */
export async function getRfqInvite(token: string): Promise<RfqInvitePayload> {
  const client = requireClient();
  const { data, error } = await client.rpc('stimia_get_rfq_invite', { p_token: token });
  if (error) throw new Error(error.message);
  if (!data) throw new Error('Invito non trovato o scaduto.');
  return data as RfqInvitePayload;
}

/** Invia l'offerta compilata dal fornitore. */
export async function submitRfqOffer(
  token: string,
  prices: Record<string, number>,
  notes?: string,
): Promise<void> {
  const client = requireClient();
  const { error } = await client.rpc('stimia_submit_rfq_offer', {
    p_token: token,
    p_prices: prices,
    p_notes: notes || null,
  });
  if (error) throw new Error(error.message);
}

/** Offerte ricevute per un progetto (visibile solo ai membri). */
export async function listRfqOffers(projectId: string): Promise<RfqOffer[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('rfq_offers')
    .select('id, invite_id, rfq_id, company_name, notes, total, prices, submitted_at')
    .eq('project_id', projectId)
    .order('submitted_at', { ascending: false });
  if (error) return [];

  return (data || []).map((row: any) => ({
    id: String(row.id),
    inviteId: String(row.invite_id),
    rfqId: String(row.rfq_id || ''),
    companyName: String(row.company_name || ''),
    notes: row.notes || undefined,
    total: Number(row.total) || 0,
    prices: (row.prices || {}) as Record<string, number>,
    submittedAt: new Date(row.submitted_at).getTime(),
  }));
}

/** Converte un'offerta del portale in un'offerta confrontabile nel progetto. */
export function offerToContractorOffer(offer: RfqOffer, validityDays = 30): ContractorOffer {
  const items: ContractorOffer['items'] = {};
  Object.entries(offer.prices || {}).forEach(([itemId, price]) => {
    items[itemId] = { price: Number(price) || 0 };
  });

  return {
    id: newId('offer'),
    companyName: offer.companyName,
    email: undefined,
    date: offer.submittedAt,
    validityDays,
    notes: offer.notes,
    source: 'manuale',
    items,
  };
}

/** Aggiunge l'offerta alla comparazione, evitando duplicati per azienda e data. */
export function addOfferToProject(project: Project, offer: ContractorOffer): Project {
  const existing = project.offers || [];
  const duplicate = existing.some(item =>
    item.companyName.trim().toLowerCase() === offer.companyName.trim().toLowerCase()
    && Math.abs(item.date - offer.date) < 1000 * 60);
  if (duplicate) return project;
  return { ...project, offers: [...existing, offer] };
}
