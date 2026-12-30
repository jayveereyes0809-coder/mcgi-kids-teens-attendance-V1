import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ClipboardList, Plus, Search, X } from 'lucide-react';
import {
  CATEGORIES,
  CATEGORY_THEMES,
  Category,
  MasterlistMember,
  normalizeName,
} from '../types/attendance';

interface MasterlistPickerModalProps {
  open: boolean;
  mode: 'single' | 'bulk';
  masterlist: MasterlistMember[];
  /** Normalized names already encoded on the active date (shown as subtle status). */
  encodedNames: Set<string>;
  /** Normalized names already present inside the current Bulk Add text box. */
  alreadyQueuedNames?: Set<string>;
  onClose: () => void;
  onSelectSingle: (member: MasterlistMember) => void;
  onConfirmBulk: (members: MasterlistMember[]) => void;
}

export function MasterlistPickerModal({
  open,
  mode,
  masterlist,
  encodedNames,
  alreadyQueuedNames,
  onClose,
  onSelectSingle,
  onConfirmBulk,
}: MasterlistPickerModalProps) {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'ALL' | Category>('ALL');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const searchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setSearch('');
    setCatFilter('ALL');
    setSelectedIds(new Set());
    const timer = window.setTimeout(() => {
      searchRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [open, mode]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const sortedMasterlist = useMemo(() => {
    return masterlist
      .slice()
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [masterlist]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortedMasterlist.filter((m) => {
      if (catFilter !== 'ALL' && m.category !== catFilter) return false;
      if (!q) return true;
      return (
        m.fullName.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        (m.age && m.age.toLowerCase().includes(q))
      );
    });
  }, [sortedMasterlist, search, catFilter]);

  const categoryCounts = useMemo(() => {
    return {
      ALL: masterlist.length,
      TEENS: masterlist.filter((m) => m.category === 'TEENS').length,
      SENIOR: masterlist.filter((m) => m.category === 'SENIOR').length,
      JUNIOR: masterlist.filter((m) => m.category === 'JUNIOR').length,
    };
  }, [masterlist]);

  if (!open) return null;

  const toggleBulkMember = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleConfirm = () => {
    const chosen = sortedMasterlist.filter((m) => selectedIds.has(m.id));
    if (chosen.length > 0) {
      onConfirmBulk(chosen);
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/65 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="masterlist-picker-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b-2 border-[#E5A91C] bg-[#122F5C] px-4 py-3.5 text-white sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <ClipboardList className="h-5 w-5 shrink-0 text-[#F5B82E]" />
            <h2
              id="masterlist-picker-title"
              className="truncate font-display text-base font-bold tracking-tight tabular-nums"
            >
              Masterlist ({masterlist.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Masterlist picker"
            className="rounded-lg p-1.5 text-white/80 transition-colors hover:bg-white/15 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Search + Category Filter */}
        <div className="space-y-3 border-b border-[#E4E7EC] bg-[#F8FAFC] px-4 py-3 sm:px-5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
            <input
              ref={searchRef}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or category..."
              className="h-11 w-full rounded-xl border border-[#CBD5E1] bg-white pl-10 pr-9 text-sm text-[#0F172A] placeholder:text-[#94A3B8] outline-none transition-colors focus:border-[#122F5C] focus:ring-2 focus:ring-[#122F5C]/15"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#94A3B8] hover:text-[#334155]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-0.5 sm:grid sm:grid-cols-4 sm:overflow-visible">
            {(['ALL', ...CATEGORIES] as const).map((cat) => {
              const active = catFilter === cat;
              const label = cat === 'ALL' ? 'All' : cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCatFilter(cat)}
                  className={`shrink-0 rounded-lg px-2.5 py-1.5 text-center text-[11px] font-semibold transition-colors tabular-nums whitespace-nowrap ${
                    active
                      ? 'bg-[#122F5C] text-white'
                      : 'border border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#EDF4FF]'
                  }`}
                >
                  {label} ({categoryCounts[cat]})
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Member List */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-white">
          {masterlist.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <p className="text-sm font-semibold text-[#334155]">
                No members in Masterlist yet
              </p>
              <p className="mt-1 text-xs text-[#64748B]">
                Add names in the Masterlist tab or encode with &ldquo;Also save new names to Masterlist&rdquo;.
              </p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium text-[#334155]">
                No matching names found
              </p>
              <p className="mt-1 text-xs text-[#64748B]">
                Try a different spelling or switch category filter to All.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#F1F5F9]">
              {filtered.map((m) => {
                const norm = normalizeName(m.fullName);
                const isEncodedToday = encodedNames.has(norm);
                const isQueued = Boolean(alreadyQueuedNames?.has(norm));
                const isSelected = selectedIds.has(m.id);
                const theme = CATEGORY_THEMES[m.category];

                return (
                  <li
                    key={m.id}
                    className={`flex items-center justify-between gap-3 px-4 py-3 transition-colors sm:px-5 ${
                      isSelected ? 'bg-[#F0FDF4]' : 'hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-[14px] font-semibold leading-snug text-[#0F172A] sm:text-[15px]">
                        {m.fullName}
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-[#64748B] tabular-nums">
                        <span className={`font-medium ${theme.headerText}`}>
                          {m.category}
                        </span>
                        {m.age && <span>· Age {m.age}</span>}
                        {isEncodedToday && (
                          <span className="font-medium text-[#047857]">
                            · Encoded
                          </span>
                        )}
                        {!isEncodedToday && isQueued && (
                          <span className="font-medium text-[#1D4ED8]">
                            · In list
                          </span>
                        )}
                      </p>
                    </div>

                    {mode === 'bulk' ? (
                      <button
                        type="button"
                        onClick={() => toggleBulkMember(m.id)}
                        className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                          isSelected
                            ? 'bg-[#047857] text-white hover:bg-[#065F46]'
                            : 'bg-[#122F5C] text-white hover:bg-[#1B437A]'
                        }`}
                      >
                        {isSelected ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            Selected
                          </>
                        ) : (
                          <>
                            <Plus className="h-3.5 w-3.5" />
                            Select
                          </>
                        )}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectSingle(m);
                          onClose();
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#122F5C] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1B437A] whitespace-nowrap"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Select
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Sticky Footer for Bulk Multi-Select */}
        {mode === 'bulk' && (
          <div className="flex items-center justify-between gap-3 border-t border-[#E4E7EC] bg-[#F8FAFC] px-4 py-3 sm:px-5">
            <div className="flex min-w-0 items-center gap-3 text-xs">
              <span className="font-semibold text-[#0F172A] tabular-nums">
                {selectedIds.size} selected
              </span>
              {selectedIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="font-medium text-[#64748B] hover:text-[#B91C1C]"
                >
                  Clear
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={selectedIds.size === 0}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#122F5C] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1B437A] disabled:opacity-45 whitespace-nowrap"
            >
              <Check className="h-4 w-4" />
              {selectedIds.size > 0
                ? `Add Selected (${selectedIds.size})`
                : 'Done'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
