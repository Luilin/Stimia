import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Download, Loader2, Plus, Share2, X } from 'lucide-react';
import { Project, PriceBook } from '../types';
import { DialogOverlay } from './ui/DialogOverlay';
import { PriceBookPanel } from './PriceBookPanel';
import { externalizePriceBooks, hydratePriceBooks } from '../services/priceBooksStorage';
import { createPriceBookLibraryProject, clonePriceBook, isDeleted, isPriceBookLibrary, isRegularProject } from '../services/projectKinds';
import { appendAuditEvent } from '../services/audit';
import { downloadBlob } from '../services/download';
import { newId } from '../services/ids';

interface Props {
  projects: Project[];
  currentUser: { uid: string; email: string };
  onClose: () => void;
  onSaveProject: (project: Project) => Promise<void>;
  onShareProject: (project: Project) => void;
}

function canEditLibrary(project: Project, user: { uid: string; email: string }): boolean {
  if (project.userId === user.uid || (project.createdBy || '').toLowerCase() === user.email.toLowerCase()) return true;
  const email = user.email.toLowerCase();
  const member = Object.entries(project.memberPermissions || {}).find(([key]) => key.toLowerCase() === email)?.[1];
  if (member) return member.canWrite || member.canEditPriceBooks;
  const collab = Object.entries(project.collaborators || {}).find(([key]) => key.toLowerCase() === email)?.[1];
  return collab === 'editor';
}

export const PriceBookLibraryModal: React.FC<Props> = ({
  projects,
  currentUser,
  onClose,
  onSaveProject,
  onShareProject,
}) => {
  const libraries = useMemo(
    () => projects.filter(project => isPriceBookLibrary(project) && !isDeleted(project)),
    [projects],
  );
  const regularProjects = useMemo(
    () => projects.filter(project => isRegularProject(project) && !isDeleted(project)),
    [projects],
  );

  const [activeId, setActiveId] = useState<string>(libraries[0]?.id || '');
  const [books, setBooks] = useState<PriceBook[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [importBookId, setImportBookId] = useState('');
  const [importTargetId, setImportTargetId] = useState(regularProjects[0]?.id || '');

  const activeLibrary = libraries.find(library => library.id === activeId) || null;
  const editable = activeLibrary ? canEditLibrary(activeLibrary, currentUser) : false;

  useEffect(() => {
    if (!activeLibrary) {
      setBooks([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    hydratePriceBooks(activeLibrary.id, activeLibrary.priceBooks || [])
      .then(hydrated => { if (!cancelled) setBooks(hydrated); })
      .catch(() => { if (!cancelled) setBooks(activeLibrary.priceBooks || []); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [activeLibrary]);

  const createLibrary = async () => {
    setSaving(true);
    try {
      const library = appendAuditEvent(
        createPriceBookLibraryProject(currentUser),
        currentUser.email,
        'library.created',
        'Libreria prezzari creata',
      );
      await onSaveProject(library);
      setActiveId(library.id);
      setMessage('Libreria creata. Ora puoi importare o creare prezzari.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Creazione libreria non riuscita.');
    } finally {
      setSaving(false);
    }
  };

  const updateBooks = async (nextBooks: PriceBook[]) => {
    if (!activeLibrary || !editable) return;
    setBooks(nextBooks);
    setSaving(true);
    try {
      const metadata = await externalizePriceBooks(activeLibrary.id, nextBooks);
      await onSaveProject({
        ...activeLibrary,
        priceBooks: metadata,
        lastModified: Date.now(),
      });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Salvataggio libreria non riuscito.');
    } finally {
      setSaving(false);
    }
  };

  const addEmptyBook = async () => {
    if (!editable) return;
    const book: PriceBook = {
      id: newId('book'),
      name: 'Nuovo prezzario',
      description: '',
      updatedAt: Date.now(),
      rootCategory: {
        id: newId('cat'),
        code: '',
        name: 'Root',
        children: [],
        items: [],
      },
    };
    await updateBooks([...books, book]);
  };

  const importBook = async () => {
    const book = books.find(item => item.id === importBookId);
    const target = regularProjects.find(item => item.id === importTargetId);
    if (!book || !target) {
      setMessage('Scegli un prezzario e un computo di destinazione.');
      return;
    }

    setSaving(true);
    try {
      const clone = clonePriceBook(book);
      const metadata = await externalizePriceBooks(target.id, [...(target.priceBooks || []), clone]);
      await onSaveProject(appendAuditEvent(
        { ...target, priceBooks: metadata, lastModified: Date.now() },
        currentUser.email,
        'pricebook.imported',
        `Importato "${book.name}" dalla libreria`,
      ));
      setMessage(`"${book.name}" importato in "${target.name}".`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Importazione non riuscita.');
    } finally {
      setSaving(false);
    }
  };

  const exportBook = () => {
    const book = books.find(item => item.id === importBookId);
    if (!book) return;
    downloadBlob(
      new Blob([JSON.stringify(book, null, 2)], { type: 'application/json' }),
      `${book.name.replace(/[^\w.-]+/g, '_')}.json`,
    );
  };

  return (
    <DialogOverlay
      onClose={onClose}
      label="Libreria prezzari"
      className="fixed inset-0 z-[160] flex items-center justify-center bg-slate-900/60 p-2 backdrop-blur-sm sm:p-5"
    >
      <div className="flex h-[94vh] w-full max-w-7xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <BookOpen size={18} className="text-emerald-600" />
            <div className="min-w-0">
              <h2 className="truncate text-base font-bold text-slate-900">Libreria prezzari</h2>
              <p className="truncate text-[11px] text-slate-500">Prezzari condivisi tra progetti e collaboratori</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {activeLibrary && (
              <button onClick={() => onShareProject(activeLibrary)} className="btn btn-neutral">
                <Share2 size={15} /> <span className="hidden sm:inline">Condividi</span>
              </button>
            )}
            <button onClick={onClose} className="btn btn-ghost btn-icon" aria-label="Chiudi" title="Chiudi">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex min-h-0 flex-1">
          <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200 bg-slate-50 p-3 sm:flex">
            <div className="mb-2 text-[10px] font-bold uppercase tracking-wide text-slate-500">Librerie disponibili</div>
            <div className="flex-1 space-y-1 overflow-y-auto">
              {libraries.map(library => (
                <button
                  key={library.id}
                  type="button"
                  onClick={() => setActiveId(library.id)}
                  className={`w-full rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${library.id === activeId ? 'bg-emerald-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-100'}`}
                >
                  <div className="truncate font-semibold">{library.name}</div>
                  <div className={`truncate text-[10px] ${library.id === activeId ? 'text-emerald-100' : 'text-slate-400'}`}>
                    {(library.priceBooks || []).length} prezzari
                  </div>
                </button>
              ))}
            </div>
            <button onClick={createLibrary} disabled={saving} className="btn btn-neutral mt-2 w-full">
              {saving ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />} Nuova libreria
            </button>
          </aside>

          <main className="flex min-w-0 flex-1 flex-col">
            {message && (
              <div className="mx-3 mt-3 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                <span>{message}</span>
                <button onClick={() => setMessage(null)} className="text-emerald-700" aria-label="Chiudi messaggio"><X size={13} /></button>
              </div>
            )}

            {!activeLibrary ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-sm text-slate-500">
                <BookOpen size={40} className="text-slate-300" />
                <p>Nessuna libreria. Creane una per riutilizzare i prezzari tra progetti e condividerli con il team.</p>
                <button onClick={createLibrary} disabled={saving} className="btn btn-primary">
                  <Plus size={16} /> Crea libreria prezzari
                </button>
              </div>
            ) : loading ? (
              <div className="flex flex-1 items-center justify-center"><Loader2 className="animate-spin text-emerald-600" size={32} /></div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
                  <select
                    value={importBookId}
                    onChange={event => setImportBookId(event.target.value)}
                    className="field h-9 flex-1 text-xs sm:max-w-xs"
                    aria-label="Prezzario da importare"
                  >
                    <option value="">Prezzario da importare…</option>
                    {books.map(book => (
                      <option key={book.id} value={book.id}>{book.name}</option>
                    ))}
                  </select>
                  <select
                    value={importTargetId}
                    onChange={event => setImportTargetId(event.target.value)}
                    className="field h-9 flex-1 text-xs sm:max-w-xs"
                    aria-label="Computo di destinazione"
                  >
                    {regularProjects.map(project => (
                      <option key={project.id} value={project.id}>{project.name}</option>
                    ))}
                  </select>
                  <button onClick={importBook} disabled={saving || !importBookId} className="btn btn-primary">
                    {saving ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />} Importa
                  </button>
                  <button onClick={exportBook} disabled={!importBookId} className="btn btn-neutral" title="Scarica il prezzario selezionato in JSON">
                    JSON
                  </button>
                  {!editable && <span className="text-[11px] font-semibold text-amber-700">Solo lettura</span>}
                </div>

                <div className="min-h-0 flex-1">
                  {books.length === 0 ? (
                    <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-slate-500">
                      <BookOpen size={38} className="text-slate-300" />
                      <p>La libreria è vuota. Crea un prezzario e poi aggiungi categorie e voci.</p>
                      <button onClick={addEmptyBook} disabled={!editable || saving} className="btn btn-primary">
                        {saving ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
                        Aggiungi prezzario vuoto
                      </button>
                    </div>
                  ) : (
                    <PriceBookPanel
                      books={books}
                      onUpdateBooks={editable ? updateBooks : () => undefined}
                    />
                  )}
                </div>
              </>
            )}
          </main>
        </div>
      </div>
    </DialogOverlay>
  );
};
