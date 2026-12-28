import { useMemo, useState } from 'react';
import { Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import {
  CATEGORIES,
  CATEGORY_THEMES,
  Category,
  MasterlistMember,
  normalizeName,
} from '../types/attendance';

interface MasterlistViewProps {
  masterlist: MasterlistMember[];
  onSaveMember: (
    data: Omit<MasterlistMember, 'id'>,
    editingId: string | null
  ) => void;
  onSaveBulkMembers: (entries: Array<Omit<MasterlistMember, 'id'>>) => void;
  onRequestDeleteMember: (member: MasterlistMember) => void;
}

interface ParsedMemberLine {
  fullName: string;
  age: string;
  alreadyExists: boolean;
}

function parseMasterlistBulkText(
  rawText: string,
  existingSet: Set<string>
): ParsedMemberLine[] {
  const results: ParsedMemberLine[] = [];
  rawText.split(/\r?\n/).forEach((rawLine) => {
    const line = rawLine.trim();
    if (!line) return;
    const isSingleNameAge = /^(.+?)(?:\s*[,|\t]\s*|\s+-\s+)(\d{1,2})\s*$/.test(line);
    const chunks = isSingleNameAge
      ? [line]
      : line.includes(';')
      ? line.split(';')
      : line.split(',');

    chunks.forEach((rawChunk) => {
      const cleaned = rawChunk.trim().replace(/^(\d+[.)]\s+|[-*•]\s+)/, '').trim();
      if (!cleaned) return;
      let namePart = cleaned;
      let agePart = '';
      const delimMatch = cleaned.match(/^(.+?)(?:\s*[,|\t]\s*|\s+-\s+)(\d{1,2})\s*$/);
      if (delimMatch) {
        namePart = delimMatch[1].trim();
        agePart = delimMatch[2].trim();
      } else {
        namePart = cleaned.replace(/[,|;]\s*$/, '').trim();
      }
      const norm = normalizeName(namePart);
      if (!norm) return;
      results.push({
        fullName: norm,
        age: agePart,
        alreadyExists: existingSet.has(norm),
      });
    });
  });
  return results;
}

export function MasterlistView({
  masterlist,
  onSaveMember,
  onSaveBulkMembers,
  onRequestDeleteMember,
}: MasterlistViewProps) {
  const [mode, setMode] = useState<'single' | 'bulk'>('single');
  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [category, setCategory] = useState<Category>('TEENS');
  const [bulkText, setBulkText] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  const existingSet = useMemo(() => {
    return new Set(masterlist.map((m) => normalizeName(m.fullName)));
  }, [masterlist]);

  const parsedBulk = useMemo(() => {
    if (!bulkText.trim()) return [];
    return parseMasterlistBulkText(bulkText, existingSet);
  }, [bulkText, existingSet]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeName(name);
    if (!normalized) {
      setError('Please enter a full name.');
      return;
    }
    const duplicate = masterlist.find(
      (m) => normalizeName(m.fullName) === normalized && m.id !== editingId
    );
    if (duplicate) {
      setError(`${normalized} is already in the Masterlist (${duplicate.category}).`);
      return;
    }
    onSaveMember({ fullName: normalized, age: age.trim(), category }, editingId);
    setName('');
    setAge('');
    setEditingId(null);
    setError(null);
  };

  const handleBulkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedBulk.length === 0) {
      setError('Please enter at least one name.');
      return;
    }
    onSaveBulkMembers(
      parsedBulk.map((p) => ({
        fullName: p.fullName,
        age: p.age,
        category,
      }))
    );
    setBulkText('');
    setError(null);
  };

  const startEdit = (member: MasterlistMember) => {
    setMode('single');
    setEditingId(member.id);
    setName(member.fullName);
    setAge(member.age);
    setCategory(member.category);
    setError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return masterlist
      .filter((m) => !q || m.fullName.toLowerCase().includes(q))
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [masterlist, search]);

  return (
    <div className="space-y-5 sm:space-y-8">
      {/* Add/Edit Member Form */}
      <section className="rounded-lg border border-[#E4E7EC] bg-white p-4 sm:p-6">
        <div className="flex flex-col gap-3 border-b border-[#E4E7EC] pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-[#0F172A]">
              {editingId ? 'Edit Masterlist Member' : 'Add to Masterlist'}
            </h2>
            <p className="mt-1 text-xs text-[#64748B]">
              {mode === 'single'
                ? 'Saved members auto-complete name, age, and category while encoding attendance.'
                : 'Paste multiple names (NAME, AGE per line or comma-separated: PRINCESS, MARK, JOSHUA).'}
            </p>
          </div>
          {editingId ? (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setName('');
                setAge('');
                setError(null);
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#64748B] hover:text-[#0F172A]"
            >
              <X className="h-3.5 w-3.5" />
              Cancel
            </button>
          ) : (
            <div className="grid grid-cols-2 gap-1 rounded-md bg-[#F1F5F9] p-1 sm:flex sm:shrink-0">
              <button
                type="button"
                onClick={() => {
                  setMode('single');
                  setError(null);
                }}
                className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  mode === 'single'
                    ? 'bg-white text-[#122F5C] shadow-sm'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                Single Add
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('bulk');
                  setError(null);
                }}
                className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  mode === 'bulk'
                    ? 'bg-white text-[#122F5C] shadow-sm'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                Bulk Add
              </button>
            </div>
          )}
        </div>

        {mode === 'bulk' && !editingId ? (
          <form onSubmit={handleBulkSubmit} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
              <div className="sm:col-span-4">
                <label
                  htmlFor="ml-bulk-cat"
                  className="mb-1.5 block text-xs font-medium text-[#334155]"
                >
                  Category for this batch
                </label>
                <select
                  id="ml-bulk-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as Category)}
                  className="h-10 w-full rounded-md border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] outline-none focus:border-[#1B437A] focus:ring-2 focus:ring-[#1B437A]/15"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-end sm:col-span-8">
                <p className="text-xs text-[#64748B]">
                  {parsedBulk.length > 0
                    ? `${parsedBulk.length} parsed · ${
                        parsedBulk.filter((p) => !p.alreadyExists).length
                      } new · ${
                        parsedBulk.filter((p) => p.alreadyExists).length
                      } already saved`
                    : 'Pwede per line (NAME, AGE) o naka-comma (PRINCESS, MARK, JOSHUA).'}
                </p>
              </div>
            </div>

            <textarea
              id="ml-bulk-names"
              rows={5}
              value={bulkText}
              onChange={(e) => {
                setBulkText(e.target.value);
                setError(null);
              }}
              placeholder={`PRINCESS, 14\nMARK, 12\nJOSHUA, ANNA, DAVID`}
              className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2.5 font-mono text-sm leading-relaxed text-[#0F172A] uppercase placeholder:normal-case placeholder:text-[#94A3B8] outline-none focus:border-[#1B437A] focus:ring-2 focus:ring-[#1B437A]/15"
            />

            {parsedBulk.length > 0 && (
              <div className="overflow-hidden rounded-md border border-[#E4E7EC]">
                <ul className="max-h-40 divide-y divide-[#F1F5F9] overflow-y-auto bg-white text-xs">
                  {parsedBulk.map((p, idx) => (
                    <li
                      key={`${p.fullName}_${idx}`}
                      className="flex items-center justify-between gap-2 px-3 py-2"
                    >
                      <span className="truncate font-semibold text-[#0F172A]">
                        {idx + 1}. {p.fullName}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-[#64748B] tabular-nums">
                        {p.age ? `Age ${p.age}` : 'No age'} ·{' '}
                        {p.alreadyExists ? 'Duplicate' : 'New'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-md bg-[#1B437A] px-5 text-sm font-medium text-white transition-colors hover:bg-[#153561] sm:h-10 sm:w-auto whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                {parsedBulk.length > 0
                  ? `Add ${parsedBulk.length} to ${category}`
                  : 'Add Members'}
              </button>
            </div>
          </form>
        ) : (
        <form onSubmit={handleSubmit} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-12">
          <div className="sm:col-span-5">
            <label
              htmlFor="ml-name"
              className="mb-1.5 block text-xs font-medium text-[#334155]"
            >
              Name
            </label>
            <input
              id="ml-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              placeholder="e.g. Princess Dela Cruz"
              className="h-10 w-full rounded-md border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] uppercase placeholder:normal-case placeholder:text-[#94A3B8] outline-none focus:border-[#1B437A] focus:ring-2 focus:ring-[#1B437A]/15"
            />
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="ml-age"
              className="mb-1.5 block text-xs font-medium text-[#334155]"
            >
              Age
            </label>
            <input
              id="ml-age"
              type="number"
              min={0}
              max={99}
              value={age}
              onChange={(e) => setAge(e.target.value)}
              placeholder="Age"
              className="h-10 w-full rounded-md border border-[#CBD5E1] bg-white px-3 font-mono text-sm text-[#0F172A] tabular-nums placeholder:font-sans placeholder:text-[#94A3B8] outline-none focus:border-[#1B437A] focus:ring-2 focus:ring-[#1B437A]/15"
            />
          </div>

          <div className="sm:col-span-3">
            <label
              htmlFor="ml-cat"
              className="mb-1.5 block text-xs font-medium text-[#334155]"
            >
              Category
            </label>
            <select
              id="ml-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value as Category)}
              className="h-10 w-full rounded-md border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] outline-none focus:border-[#1B437A] focus:ring-2 focus:ring-[#1B437A]/15"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end sm:col-span-2">
            <button
              type="submit"
              className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-md bg-[#1B437A] px-4 text-sm font-medium text-white transition-colors hover:bg-[#153561] sm:h-10 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              {editingId ? 'Save' : 'Add'}
            </button>
          </div>
        </form>
        )}

        {error && (
          <p className="mt-3 text-sm text-[#B91C1C]" role="alert">
            {error}
          </p>
        )}
      </section>

      {/* Directory Grouped by Category */}
      <section className="overflow-hidden rounded-lg border border-[#E4E7EC] bg-white">
        <div className="flex flex-col gap-3 border-b border-[#E4E7EC] px-4 py-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4 sm:px-6 sm:py-4">
          <div>
            <h3 className="text-sm font-semibold text-[#0F172A] sm:text-base">
              Masterlist Directory ({masterlist.length})
            </h3>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Saved members stay protected in your Google Sheet MASTERLIST until you delete them.
            </p>
          </div>

          <div className="relative w-full sm:w-auto">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3B8]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search masterlist..."
              className="h-10 w-full rounded-md border border-[#CBD5E1] bg-white pl-8 pr-3 text-xs text-[#0F172A] placeholder:text-[#94A3B8] outline-none focus:border-[#1B437A] sm:h-9 sm:w-52"
            />
          </div>
        </div>

        {masterlist.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-[#334155]">
              Your Masterlist is empty
            </p>
            <p className="mt-1 text-xs text-[#64748B]">
              Add members above or enable “Also save new name to Masterlist” when encoding attendance.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E4E7EC]">
            {CATEGORIES.map((cat) => {
              const members = filtered.filter((m) => m.category === cat);
              const theme = CATEGORY_THEMES[cat];
              return (
                <div key={cat}>
                  <div className={`flex items-center justify-between px-4 py-2 sm:px-6 sm:py-2.5 ${theme.headerBg}`}>
                    <span className={`text-xs font-bold tracking-wide ${theme.headerText}`}>
                      {cat}
                    </span>
                    <span className={`font-mono text-xs font-medium tabular-nums ${theme.headerText}`}>
                      {members.length}
                    </span>
                  </div>
                  {members.length === 0 ? (
                    <p className="px-4 py-4 text-xs text-[#94A3B8] sm:px-6">
                      No members in {cat}.
                    </p>
                  ) : (
                    <table className="w-full table-fixed border-collapse text-left text-sm">
                      <thead>
                        <tr className={`border-b border-[#E4E7EC] text-[11px] font-semibold text-[#334155] ${theme.subHeaderBg}`}>
                          <th className="px-4 py-2 sm:px-6">Name</th>
                          <th className="w-16 px-2 py-2 text-right sm:w-24 sm:px-4">Age</th>
                          <th className="w-24 px-3 py-2 text-right sm:w-28 sm:px-6">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F5F9]">
                        {members.map((m) => (
                          <tr
                            key={m.id}
                            className="transition-colors hover:bg-[#F8FAFC]"
                          >
                            <td className="break-words px-4 py-2.5 text-xs font-medium text-[#0F172A] sm:px-6 sm:text-sm">
                              {m.fullName}
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono text-xs text-[#475569] tabular-nums sm:px-4">
                              {m.age || '—'}
                            </td>
                            <td className="px-3 py-2.5 text-right sm:px-6">
                              <div className="inline-flex items-center gap-0.5 sm:gap-1">
                                <button
                                  type="button"
                                  onClick={() => startEdit(m)}
                                  className="rounded p-2 text-[#64748B] transition-colors hover:bg-[#E2E8F0] hover:text-[#0F172A] sm:p-1.5"
                                  aria-label={`Edit ${m.fullName}`}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onRequestDeleteMember(m)}
                                  className="rounded p-2 text-[#64748B] transition-colors hover:bg-[#FEE2E2] hover:text-[#B91C1C] sm:p-1.5"
                                  aria-label={`Delete ${m.fullName}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
