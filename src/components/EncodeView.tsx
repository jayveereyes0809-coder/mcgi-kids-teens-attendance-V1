import { useMemo, useRef, useState } from 'react';
import { ClipboardList, Pencil, Plus, Trash2, UserPlus, X } from 'lucide-react';
import { MasterlistPickerModal } from './MasterlistPickerModal';
import {
  AttendanceRecord,
  CATEGORIES,
  CATEGORY_THEMES,
  Category,
  GATHERINGS,
  Gathering,
  MasterlistMember,
  VIAS,
  Via,
  buildFormattedGatheringVia,
  formatDisplayDate,
  normalizeName,
} from '../types/attendance';

interface EncodeViewProps {
  activeDate: string;
  onChangeDate: (date: string) => void;
  records: AttendanceRecord[];
  masterlist: MasterlistMember[];
  onSaveRecord: (
    data: Omit<AttendanceRecord, 'id'>,
    editingId: string | null,
    alsoSaveToMasterlist: boolean
  ) => void;
  onSaveBulkRecords: (
    entries: Array<Omit<AttendanceRecord, 'id'>>,
    alsoSaveToMasterlist: boolean
  ) => void;
  onRequestDeleteRecord: (record: AttendanceRecord) => void;
}

interface ParsedBulkLine {
  fullName: string;
  age: string;
  category: Category;
  matchedMasterlist: boolean;
  ageFromMasterlist: boolean;
}

function parseSingleChunk(
  rawChunk: string,
  fallbackCategory: Category,
  useMasterlistCategory: boolean,
  masterlistMap: Map<string, MasterlistMember>
): ParsedBulkLine | null {
  const cleaned = rawChunk.trim().replace(/^(\d+[.)]\s+|[-*•]\s+)/, '').trim();
  if (!cleaned) return null;

  let namePart = cleaned;
  let agePart = '';

  // Support "NAME, 14" | "NAME | 14" | "NAME\t14" | "NAME - 14"
  const delimMatch = cleaned.match(/^(.+?)(?:\s*[,|\t]\s*|\s+-\s+)(\d{1,2})\s*$/);
  if (delimMatch) {
    namePart = delimMatch[1].trim();
    agePart = delimMatch[2].trim();
  } else {
    namePart = cleaned.replace(/[,|;]\s*$/, '').trim();
  }

  const normalized = normalizeName(namePart);
  if (!normalized) return null;

  const matched = masterlistMap.get(normalized);
  const resolvedAge = agePart || matched?.age || '';
  const ageFromMasterlist = !agePart && Boolean(matched?.age);
  const resolvedCategory =
    matched && useMasterlistCategory ? matched.category : fallbackCategory;

  return {
    fullName: normalized,
    age: resolvedAge,
    category: resolvedCategory,
    matchedMasterlist: Boolean(matched),
    ageFromMasterlist,
  };
}

function parseBulkText(
  rawText: string,
  fallbackCategory: Category,
  useMasterlistCategory: boolean,
  masterlistMap: Map<string, MasterlistMember>
): ParsedBulkLine[] {
  const results: ParsedBulkLine[] = [];
  rawText.split(/\r?\n/).forEach((rawLine) => {
    const line = rawLine.trim();
    if (!line) return;

    // Keep single "NAME, 14" intact; split semicolon lists or comma lists of multiple names.
    const isSingleNameAge = /^(.+?)(?:\s*[,|\t]\s*|\s+-\s+)(\d{1,2})\s*$/.test(line);
    const chunks = isSingleNameAge
      ? [line]
      : line.includes(';')
      ? line.split(';')
      : line.split(',');

    chunks.forEach((chunk) => {
      const parsed = parseSingleChunk(
        chunk,
        fallbackCategory,
        useMasterlistCategory,
        masterlistMap
      );
      if (parsed) results.push(parsed);
    });
  });
  return results;
}

export function EncodeView({
  activeDate,
  onChangeDate,
  records,
  masterlist,
  onSaveRecord,
  onSaveBulkRecords,
  onRequestDeleteRecord,
}: EncodeViewProps) {
  const [encodeMode, setEncodeMode] = useState<'single' | 'bulk'>('single');
  const [nameInput, setNameInput] = useState('');
  const [ageInput, setAgeInput] = useState('');
  const [category, setCategory] = useState<Category>('TEENS');
  const [gathering, setGathering] = useState<Gathering>('PM');
  const [via, setVia] = useState<Via>('LOKAL');
  const [alsoSaveMasterlist, setAlsoSaveMasterlist] = useState(true);
  const [useMasterlistCategory, setUseMasterlistCategory] = useState(true);
  const [bulkText, setBulkText] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showDropdown, setShowDropdown] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement | null>(null);

  const masterlistMap = useMemo(() => {
    const map = new Map<string, MasterlistMember>();
    masterlist.forEach((m) => {
      map.set(normalizeName(m.fullName), m);
    });
    return map;
  }, [masterlist]);

  const parsedBulkLines = useMemo(() => {
    if (!bulkText.trim()) return [];
    return parseBulkText(bulkText, category, useMasterlistCategory, masterlistMap);
  }, [bulkText, category, useMasterlistCategory, masterlistMap]);

  const bulkStats = useMemo(() => {
    const matched = parsedBulkLines.filter((p) => p.matchedMasterlist).length;
    const newOnes = parsedBulkLines.length - matched;
    return { matched, newOnes };
  }, [parsedBulkLines]);

  const dateRecords = useMemo(
    () => records.filter((r) => r.date === activeDate),
    [records, activeDate]
  );

  const encodedNamesToday = useMemo(
    () => new Set(dateRecords.map((r) => normalizeName(r.fullName))),
    [dateRecords]
  );

  const queuedBulkNames = useMemo(
    () => new Set(parsedBulkLines.map((p) => normalizeName(p.fullName))),
    [parsedBulkLines]
  );

  const matchingMasterlist = useMemo(() => {
    const q = nameInput.trim().toLowerCase();
    const sorted = masterlist
      .slice()
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
    if (!q) return sorted.slice(0, 12);
    return sorted
      .filter(
        (m) =>
          m.fullName.toLowerCase().includes(q) ||
          m.category.toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [masterlist, nameInput]);

  const existsInMasterlist = useMemo(() => {
    const normalized = normalizeName(nameInput);
    if (!normalized) return false;
    return masterlist.some((m) => normalizeName(m.fullName) === normalized);
  }, [masterlist, nameInput]);

  const handleSelectMember = (member: MasterlistMember) => {
    setNameInput(member.fullName);
    setAgeInput(member.age);
    setCategory(member.category);
    setShowDropdown(false);
    setFormError(null);
  };

  const resetForm = (preserveGathering = true) => {
    setNameInput('');
    setAgeInput('');
    setEditingId(null);
    setFormError(null);
    if (!preserveGathering) {
      setCategory('TEENS');
      setGathering('PM');
      setVia('LOKAL');
    }
    nameRef.current?.focus();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeName(nameInput);
    if (!normalized) {
      setFormError('Please enter a full name or select one from the Masterlist.');
      nameRef.current?.focus();
      return;
    }
    if (!activeDate) {
      setFormError('Please choose an attendance date.');
      return;
    }

    onSaveRecord(
      {
        date: activeDate,
        fullName: normalized,
        age: ageInput.trim(),
        category,
        gathering,
        via,
      },
      editingId,
      alsoSaveMasterlist && !existsInMasterlist
    );
    resetForm(true);
  };

  const startEdit = (record: AttendanceRecord) => {
    setEncodeMode('single');
    setEditingId(record.id);
    onChangeDate(record.date);
    setNameInput(record.fullName);
    setAgeInput(record.age);
    setCategory(record.category);
    setGathering(record.gathering);
    setVia(record.via);
    setFormError(null);
    nameRef.current?.focus();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBulkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDate) {
      setFormError('Please choose an attendance date.');
      return;
    }
    if (parsedBulkLines.length === 0) {
      setFormError('Please enter at least one name (one per line).');
      return;
    }

    onSaveBulkRecords(
      parsedBulkLines.map((p) => ({
        date: activeDate,
        fullName: p.fullName,
        age: p.age,
        category: p.category,
        gathering,
        via,
      })),
      alsoSaveMasterlist
    );
    setBulkText('');
    setFormError(null);
  };

  const handleConfirmBulkMembers = (members: MasterlistMember[]) => {
    const newLines: string[] = [];
    const seen = new Set(queuedBulkNames);
    for (const member of members) {
      const norm = normalizeName(member.fullName);
      if (!norm || seen.has(norm)) continue;
      seen.add(norm);
      newLines.push(member.age ? `${norm}, ${member.age}` : norm);
    }
    if (newLines.length > 0) {
      setBulkText((prev) =>
        prev.trim()
          ? `${prev.trimEnd()}\n${newLines.join('\n')}`
          : newLines.join('\n')
      );
      setFormError(null);
    }
  };

  const countsByCategory = useMemo(() => {
    return {
      TEENS: dateRecords.filter((r) => r.category === 'TEENS').length,
      SENIOR: dateRecords.filter((r) => r.category === 'SENIOR').length,
      JUNIOR: dateRecords.filter((r) => r.category === 'JUNIOR').length,
    };
  }, [dateRecords]);

  return (
    <div className="space-y-5 sm:space-y-8">
      {/* Encoding Form */}
      <section className="rounded-lg border border-[#E4E7EC] bg-white p-4 sm:p-6">
        <div className="flex flex-col gap-3 border-b border-[#E4E7EC] pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-[#0F172A]">
              {editingId ? 'Edit Attendance Entry' : 'Encode Attendance'}
            </h2>
            <p className="mt-1 text-xs text-[#64748B]">
              {encodeMode === 'single'
                ? 'Type a full name or pick from your Masterlist to auto-fill age and category.'
                : 'Paste multiple names (one per line). Format: NAME, AGE or just NAME.'}
            </p>
          </div>

          {editingId ? (
            <button
              type="button"
              onClick={() => resetForm(true)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#0F172A] whitespace-nowrap shrink-0"
            >
              <X className="h-3.5 w-3.5" />
              Cancel edit
            </button>
          ) : (
            <div className="grid grid-cols-2 gap-1 rounded-md bg-[#F1F5F9] p-1 sm:flex sm:shrink-0">
              <button
                type="button"
                onClick={() => {
                  setEncodeMode('single');
                  setFormError(null);
                }}
                className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  encodeMode === 'single'
                    ? 'bg-white text-[#122F5C] shadow-sm'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                Single Add
              </button>
              <button
                type="button"
                onClick={() => {
                  setEncodeMode('bulk');
                  setFormError(null);
                }}
                className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  encodeMode === 'bulk'
                    ? 'bg-white text-[#122F5C] shadow-sm'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                Bulk Add
              </button>
            </div>
          )}
        </div>

        {encodeMode === 'bulk' && !editingId ? (
          <form onSubmit={handleBulkSubmit} className="mt-5 space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
              <div className="sm:col-span-3">
                <label
                  htmlFor="bulk-date"
                  className="mb-1.5 block text-xs font-medium text-[#334155]"
                >
                  Date
                </label>
                <input
                  id="bulk-date"
                  type="date"
                  value={activeDate}
                  onChange={(e) => onChangeDate(e.target.value)}
                  required
                  className="h-10 w-full rounded-md border border-[#CBD5E1] bg-white px-3 font-mono text-sm text-[#0F172A] outline-none transition-colors focus:border-[#1B437A] focus:ring-2 focus:ring-[#1B437A]/15"
                />
              </div>

              <div className="sm:col-span-3">
                <label
                  htmlFor="bulk-category"
                  className="mb-1.5 block text-xs font-medium text-[#334155]"
                >
                  Default Category
                </label>
                <select
                  id="bulk-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as Category)}
                  className="h-10 w-full rounded-md border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] outline-none transition-colors focus:border-[#1B437A] focus:ring-2 focus:ring-[#1B437A]/15"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-4">
                <label
                  htmlFor="bulk-gathering"
                  className="mb-1.5 block text-xs font-medium text-[#334155]"
                >
                  Gathering
                </label>
                <select
                  id="bulk-gathering"
                  value={gathering}
                  onChange={(e) => setGathering(e.target.value as Gathering)}
                  className="h-10 w-full rounded-md border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] outline-none transition-colors focus:border-[#1B437A] focus:ring-2 focus:ring-[#1B437A]/15"
                >
                  {GATHERINGS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="bulk-via"
                  className="mb-1.5 block text-xs font-medium text-[#334155]"
                >
                  Via
                </label>
                <select
                  id="bulk-via"
                  value={via}
                  onChange={(e) => setVia(e.target.value as Via)}
                  className="h-10 w-full rounded-md border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] outline-none transition-colors focus:border-[#1B437A] focus:ring-2 focus:ring-[#1B437A]/15"
                >
                  {VIAS.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="bulk-names"
                  className="block text-xs font-medium text-[#334155]"
                >
                  Names List (1 person per line)
                </label>
                <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                  {parsedBulkLines.length > 0
                    ? `${parsedBulkLines.length} ready · ${bulkStats.matched} in Masterlist · ${bulkStats.newOnes} new`
                    : 'Example: PRINCESS, 14'}
                </span>
              </div>
              <textarea
                id="bulk-names"
                rows={6}
                value={bulkText}
                onChange={(e) => {
                  setBulkText(e.target.value);
                  setFormError(null);
                }}
                placeholder={`PRINCESS, 14\nMARK, 11\nJOSHUA (auto-fills age if in Masterlist)`}
                className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2.5 font-mono text-sm leading-relaxed text-[#0F172A] uppercase placeholder:normal-case placeholder:text-[#94A3B8] outline-none transition-colors focus:border-[#1B437A] focus:ring-2 focus:ring-[#1B437A]/15"
              />
            </div>

            {/* Open Masterlist Picker (Multi-Select) */}
            {masterlist.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#DBEAFE] bg-[#F2F6FC] px-3.5 py-2.5">
                <p className="text-xs text-[#334155]">
                  Mas mabilis pumili ng maraming pangalan sa Masterlist picker.
                </p>
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[#122F5C] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#1B437A] whitespace-nowrap tabular-nums"
                >
                  <ClipboardList className="h-3.5 w-3.5 text-[#F5B82E]" />
                  Select from Masterlist ({masterlist.length})
                </button>
              </div>
            )}

            {/* Live Parsed Preview */}
            {parsedBulkLines.length > 0 && (
              <div className="overflow-hidden rounded-md border border-[#E4E7EC]">
                <div className="bg-[#F8FAFC] px-3 py-2 text-[11px] font-semibold text-[#475569]">
                  Preview ({parsedBulkLines.length})
                </div>
                <ul className="max-h-48 divide-y divide-[#F1F5F9] overflow-y-auto bg-white text-xs">
                  {parsedBulkLines.map((p, idx) => (
                    <li
                      key={`${p.fullName}_${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                    >
                      <span className="font-semibold text-[#0F172A]">
                        {idx + 1}. {p.fullName}
                      </span>
                      <span className="font-mono text-[11px] text-[#475569] tabular-nums">
                        {p.age ? `Age ${p.age}` : 'No age'} · {p.category} ·{' '}
                        {p.matchedMasterlist
                          ? p.ageFromMasterlist
                            ? 'Auto-filled from Masterlist'
                            : 'In Masterlist'
                          : 'New'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-col gap-3 border-t border-[#E4E7EC] pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#475569]">
                  <input
                    type="checkbox"
                    checked={useMasterlistCategory}
                    onChange={(e) => setUseMasterlistCategory(e.target.checked)}
                    className="h-4 w-4 rounded border-[#CBD5E1] text-[#1B437A] accent-[#1B437A]"
                  />
                  <span>Use Masterlist category if found</span>
                </label>

                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#475569]">
                  <input
                    type="checkbox"
                    checked={alsoSaveMasterlist}
                    onChange={(e) => setAlsoSaveMasterlist(e.target.checked)}
                    className="h-4 w-4 rounded border-[#CBD5E1] text-[#1B437A] accent-[#1B437A]"
                  />
                  <UserPlus className="h-3.5 w-3.5 text-[#64748B]" />
                  <span>Also save new names to Masterlist</span>
                </label>
              </div>

              <button
                type="submit"
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-[#1B437A] px-5 text-sm font-medium text-white transition-colors hover:bg-[#153561] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B437A]/30 sm:h-10 sm:w-auto whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                {parsedBulkLines.length > 0
                  ? `Add ${parsedBulkLines.length} Entries`
                  : 'Add Entries'}
              </button>
            </div>

            {formError && (
              <p className="text-sm text-[#B91C1C]" role="alert">
                {formError}
              </p>
            )}
          </form>
        ) : (
        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
            <div className="sm:col-span-3">
              <label
                htmlFor="encode-date"
                className="mb-1.5 block text-xs font-medium text-[#334155]"
              >
                Date
              </label>
              <input
                id="encode-date"
                type="date"
                value={activeDate}
                onChange={(e) => onChangeDate(e.target.value)}
                required
                className="h-10 w-full rounded-md border border-[#CBD5E1] bg-white px-3 font-mono text-sm text-[#0F172A] outline-none transition-colors focus:border-[#1B437A] focus:ring-2 focus:ring-[#1B437A]/15"
              />
            </div>

            <div className="relative sm:col-span-6">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="encode-name"
                  className="block text-xs font-medium text-[#334155]"
                >
                  Full Name
                </label>
                {masterlist.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPickerOpen(true)}
                    className="inline-flex items-center gap-1 rounded-md bg-[#122F5C] px-2 py-0.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#1B437A] whitespace-nowrap tabular-nums"
                  >
                    <ClipboardList className="h-3 w-3 text-[#F5B82E]" />
                    Masterlist ({masterlist.length})
                  </button>
                )}
              </div>
              <input
                ref={nameRef}
                id="encode-name"
                type="text"
                value={nameInput}
                autoComplete="off"
                placeholder="Type full name or tap Masterlist..."
                onFocus={() => setShowDropdown(true)}
                onBlur={() => setTimeout(() => setShowDropdown(false), 160)}
                onChange={(e) => {
                  setNameInput(e.target.value);
                  setShowDropdown(true);
                  setFormError(null);
                }}
                className="h-10 w-full rounded-md border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] uppercase placeholder:normal-case placeholder:text-[#94A3B8] outline-none transition-colors focus:border-[#1B437A] focus:ring-2 focus:ring-[#1B437A]/15"
              />

              {showDropdown && matchingMasterlist.length > 0 && (
                <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-60 overflow-y-auto rounded-md border border-[#CBD5E1] bg-white shadow-lg">
                  <div className="border-b border-[#E4E7EC] px-3 py-1.5 text-[11px] font-medium text-[#64748B]">
                    Suggestions ({matchingMasterlist.length})
                  </div>
                  {matchingMasterlist.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSelectMember(m);
                      }}
                      className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm transition-colors hover:bg-[#EDF2F8]"
                    >
                      <span className="truncate font-medium text-[#0F172A]">
                        {m.fullName}
                      </span>
                      <span className="shrink-0 font-mono text-xs text-[#64748B] tabular-nums">
                        {m.category}
                        {m.age ? ` · ${m.age}` : ''}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="sm:col-span-3">
              <label
                htmlFor="encode-age"
                className="mb-1.5 block text-xs font-medium text-[#334155]"
              >
                Age
              </label>
              <input
                id="encode-age"
                type="number"
                min={0}
                max={99}
                value={ageInput}
                placeholder="e.g. 14"
                onChange={(e) => setAgeInput(e.target.value)}
                className="h-10 w-full rounded-md border border-[#CBD5E1] bg-white px-3 font-mono text-sm text-[#0F172A] tabular-nums placeholder:font-sans placeholder:text-[#94A3B8] outline-none transition-colors focus:border-[#1B437A] focus:ring-2 focus:ring-[#1B437A]/15"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
            <div className="sm:col-span-4">
              <label
                htmlFor="encode-category"
                className="mb-1.5 block text-xs font-medium text-[#334155]"
              >
                Category
              </label>
              <select
                id="encode-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as Category)}
                className="h-10 w-full rounded-md border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] outline-none transition-colors focus:border-[#1B437A] focus:ring-2 focus:ring-[#1B437A]/15"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-5">
              <label
                htmlFor="encode-gathering"
                className="mb-1.5 block text-xs font-medium text-[#334155]"
              >
                Gathering
              </label>
              <select
                id="encode-gathering"
                value={gathering}
                onChange={(e) => setGathering(e.target.value as Gathering)}
                className="h-10 w-full rounded-md border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] outline-none transition-colors focus:border-[#1B437A] focus:ring-2 focus:ring-[#1B437A]/15"
              >
                {GATHERINGS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-3">
              <label
                htmlFor="encode-via"
                className="mb-1.5 block text-xs font-medium text-[#334155]"
              >
                Via
              </label>
              <select
                id="encode-via"
                value={via}
                onChange={(e) => setVia(e.target.value as Via)}
                className="h-10 w-full rounded-md border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] outline-none transition-colors focus:border-[#1B437A] focus:ring-2 focus:ring-[#1B437A]/15"
              >
                {VIAS.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#E4E7EC] pt-4">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#475569]">
              <input
                type="checkbox"
                checked={alsoSaveMasterlist}
                onChange={(e) => setAlsoSaveMasterlist(e.target.checked)}
                disabled={existsInMasterlist && nameInput.trim().length > 0}
                className="h-4 w-4 rounded border-[#CBD5E1] text-[#1B437A] accent-[#1B437A]"
              />
              <UserPlus className="h-3.5 w-3.5 text-[#64748B]" />
              <span>
                {existsInMasterlist && nameInput.trim().length > 0
                  ? 'Already saved in Masterlist'
                  : 'Also save new name to Masterlist'}
              </span>
            </label>

            <button
              type="submit"
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-[#1B437A] px-5 text-sm font-medium text-white transition-colors hover:bg-[#153561] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B437A]/30 sm:h-10 sm:w-auto whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              {editingId ? 'Save Changes' : 'Add Attendance'}
            </button>
          </div>

          {formError && (
            <p className="text-sm text-[#B91C1C]" role="alert">
              {formError}
            </p>
          )}
        </form>
        )}
      </section>

      {/* Active Date Encoded List */}
      <section className="overflow-hidden rounded-lg border border-[#E4E7EC] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E7EC] px-4 py-3.5 sm:px-6 sm:py-4">
          <div>
            <h3 className="text-sm font-semibold text-[#0F172A] sm:text-base">
              Encoded for {formatDisplayDate(activeDate)}
            </h3>
            <p className="mt-0.5 text-xs text-[#64748B] tabular-nums">
              {dateRecords.length} total · {countsByCategory.TEENS} Teens ·{' '}
              {countsByCategory.SENIOR} Senior · {countsByCategory.JUNIOR} Junior
            </p>
          </div>
        </div>

        {dateRecords.length === 0 ? (
          <div className="px-4 py-12 text-center sm:px-6 sm:py-14">
            <p className="text-sm font-medium text-[#334155]">
              No attendance entries for {formatDisplayDate(activeDate)} yet
            </p>
            <p className="mt-1 text-xs text-[#64748B]">
              Use the form above to add names from your Masterlist or enter a new attendee.
            </p>
          </div>
        ) : (
          <div>
            {CATEGORIES.map((cat) => {
              const rows = dateRecords.filter((r) => r.category === cat);
              if (rows.length === 0) return null;
              const theme = CATEGORY_THEMES[cat];
              return (
                <div key={cat} className="border-b border-[#E4E7EC] last:border-b-0">
                  <div className={`flex items-center justify-between gap-2 px-4 py-2 sm:px-6 sm:py-2.5 ${theme.headerBg}`}>
                    <span className={`text-xs font-bold tracking-wide ${theme.headerText}`}>
                      {cat}
                    </span>
                    <span className={`font-mono text-[11px] font-medium tabular-nums sm:text-xs ${theme.headerText}`}>
                      {rows.length} · {formatDisplayDate(activeDate)}
                    </span>
                  </div>

                  {/* Mobile fit-to-screen stacked rows */}
                  <ul className="divide-y divide-[#F1F5F9] sm:hidden">
                    {rows.map((row) => (
                      <li
                        key={row.id}
                        className="flex items-start justify-between gap-3 px-4 py-3"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="break-words text-sm font-semibold text-[#0F172A]">
                            {row.fullName}
                          </p>
                          <p className="mt-0.5 font-mono text-xs text-[#475569] tabular-nums">
                            {buildFormattedGatheringVia(row.gathering, row.via)}
                            {row.age ? ` · Age ${row.age}` : ''}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => startEdit(row)}
                            className="rounded p-2 text-[#64748B] transition-colors hover:bg-[#E2E8F0] hover:text-[#0F172A]"
                            aria-label={`Edit ${row.fullName}`}
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRequestDeleteRecord(row)}
                            className="rounded p-2 text-[#64748B] transition-colors hover:bg-[#FEE2E2] hover:text-[#B91C1C]"
                            aria-label={`Delete ${row.fullName}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>

                  {/* Desktop table */}
                  <div className="hidden overflow-x-auto sm:block">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead>
                        <tr className={`border-b border-[#E4E7EC] text-[11px] font-semibold text-[#334155] ${theme.subHeaderBg}`}>
                          <th className="px-6 py-2.5">Full Name</th>
                          <th className="w-20 px-4 py-2.5 text-right">Age</th>
                          <th className="w-56 px-4 py-2.5">Gathering</th>
                          <th className="w-28 px-6 py-2.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F5F9]">
                        {rows.map((row) => (
                          <tr
                            key={row.id}
                            className="transition-colors hover:bg-[#F8FAFC]"
                          >
                            <td className="px-6 py-2.5 font-medium text-[#0F172A]">
                              {row.fullName}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-xs text-[#475569] tabular-nums">
                              {row.age || '—'}
                            </td>
                            <td className="px-4 py-2.5 font-mono text-xs text-[#334155]">
                              {buildFormattedGatheringVia(row.gathering, row.via)}
                            </td>
                            <td className="px-6 py-2.5 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => startEdit(row)}
                                  className="rounded p-1.5 text-[#64748B] transition-colors hover:bg-[#E2E8F0] hover:text-[#0F172A]"
                                  aria-label={`Edit ${row.fullName}`}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onRequestDeleteRecord(row)}
                                  className="rounded p-1.5 text-[#64748B] transition-colors hover:bg-[#FEE2E2] hover:text-[#B91C1C]"
                                  aria-label={`Delete ${row.fullName}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <MasterlistPickerModal
        open={pickerOpen}
        mode={encodeMode === 'bulk' && !editingId ? 'bulk' : 'single'}
        masterlist={masterlist}
        encodedNames={encodedNamesToday}
        alreadyQueuedNames={queuedBulkNames}
        onClose={() => setPickerOpen(false)}
        onSelectSingle={handleSelectMember}
        onConfirmBulk={handleConfirmBulkMembers}
      />
    </div>
  );
}
