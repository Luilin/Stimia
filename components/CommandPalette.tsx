import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Boxes, FileText, FolderOpen, LayoutTemplate, Search, Truck, X } from 'lucide-react';
import { GlobalSearchResult, Project } from '../types';
import { searchEverything } from '../services/search';
import { DialogOverlay } from './ui/DialogOverlay';

interface Props {
  projects: Project[];
  onClose: () => void;
  onOpenProject: (projectId: string, nodeId?: string, itemId?: string) => void;
}

const TYPE_LABEL: Record<GlobalSearchResult['type'], string> = {
  project: 'Computo',
  item: 'Voce',
  template: 'Modello',
  supplier: 'Fornitore',
  price: 'Prezzario',
};

function ResultIcon({ type }: { type: GlobalSearchResult['type'] }) {
  if (type === 'item') return <Boxes size={16} />;
  if (type === 'template') return <LayoutTemplate size={16} />;
  if (type === 'supplier') return <Truck size={16} />;
  if (type === 'price') return <BookOpen size={16} />;
  if (type === 'project') return <FolderOpen size={16} />;
  return <FileText size={16} />;
}

export const CommandPalette: React.FC<Props> = ({ projects, onClose, onOpenProject }) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const results = useMemo(() => searchEverything(projects, query, 10), [projects, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const run = (result: GlobalSearchResult) => {
    onOpenProject(result.projectId, result.nodeId, result.itemId);
    onClose();
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex(index => Math.min(index + 1, Math.max(results.length - 1, 0)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex(index => Math.max(index - 1, 0));
    } else if (event.key === 'Enter' && results[activeIndex]) {
      event.preventDefault();
      run(results[activeIndex]);
    }
  };

  return (
    <DialogOverlay
      onClose={onClose}
      label="Ricerca globale"
      className="fixed inset-0 z-[190] flex items-start justify-center bg-slate-900/60 p-4 pt-[10vh] backdrop-blur-sm"
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3">
          <Search size={18} className="shrink-0 text-slate-400" />
          <input
            ref={inputRef}
            value={query}
            onChange={event => setQuery(event.target.value)}
            onKeyDown={handleKeyDown}
            className="min-w-0 flex-1 border-0 bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400"
            placeholder="Cerca computi, voci, prezzari, fornitori…"
            aria-label="Cerca in tutta l'app"
            autoComplete="off"
          />
          <kbd className="hidden rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-500 sm:inline">ESC</kbd>
          <button onClick={onClose} className="btn btn-ghost btn-icon" aria-label="Chiudi ricerca"><X size={16} /></button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2">
          {query.trim() === '' ? (
            <div className="px-3 py-8 text-center text-xs text-slate-500">
              Digita almeno una parola. La ricerca è locale e funziona anche offline.
            </div>
          ) : results.length === 0 ? (
            <div className="px-3 py-8 text-center text-xs text-slate-500">Nessun risultato per “{query}”.</div>
          ) : (
            results.map((result, index) => (
              <button
                key={result.id}
                type="button"
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => run(result)}
                className={`flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${index === activeIndex ? 'bg-emerald-50 text-emerald-900' : 'text-slate-700 hover:bg-slate-50'}`}
              >
                <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${index === activeIndex ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-500'}`}>
                  <ResultIcon type={result.type} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold">{result.title}</span>
                    {result.code && <span className="shrink-0 rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-500 ring-1 ring-slate-200">{result.code}</span>}
                  </span>
                  <span className="mt-0.5 block truncate text-[11px] text-slate-500">
                    {TYPE_LABEL[result.type]} · {result.projectName} · {result.subtitle}
                  </span>
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </DialogOverlay>
  );
};
