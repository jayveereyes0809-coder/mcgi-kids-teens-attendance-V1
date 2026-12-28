import { useMemo, useState } from 'react';
import { Search, Trash2 } from 'lucide-react';
import {
  AttendanceRecord,
  CATEGORIES,
  Category,
  GATHERINGS,
  VIAS,
  buildFormattedGatheringVia,
  formatDisplayDate,
} from '../types/attendance';

interface SummaryViewProps {
  records: AttendanceRecord[];
  activeDate: string;
  onSelectDateToEncode: (date: string) => void;
  onRequestDeleteRecord: (record: AttendanceRecord) => void;
}

export function SummaryView({
  records,
  activeDate,
  onSelectDateToEncode,
  onRequestDeleteRecord,
}: SummaryViewProps) {
  const [dateFilter, setDateFilter] = useState<string>(activeDate);
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | Category>('ALL');
  const [gatheringFilter, setGatheringFilter] = useState<string>('ALL');
  const [viaFilter, setViaFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');

  const availableDates = useMemo(() => {
    const set = new Set<string>(records.map((r) => r.date).filter(Boolean));
    if (activeDate) set.add(activeDate);
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [records, activeDate]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records
      .filter((r) => {
        if (dateFilter !== 'ALL' && r.date !== dateFilter) return false;
        if (categoryFilter !== 'ALL' && r.category !== categoryFilter) return false;
        if (gatheringFilter !== 'ALL' && r.gathering !== gatheringFilter) return false;
        if (viaFilter !== 'ALL' && r.via !== viaFilter) return false;
        if (q && !r.fullName.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort(
        (a, b) =>
          b.date.localeCompare(a.date) ||
          a.category.localeCompare(b.category) ||
          a.fullName.localeCompare(b.fullName)
      );
  }, [records, dateFilter, categoryFilter, gatheringFilter, viaFilter, search]);

  const categoryCounts = useMemo(() => {
    const counts = { TEENS: 0, SENIOR: 0, JUNIOR: 0 };
    filtered.forEach((r) => {
      counts[r.category] += 1;
    });
    return counts;
  }, [filtered]);

  const gatheringBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    GATHERINGS.forEach((g) => map.set(g, 0));
    filtered.forEach((r) => map.set(r.gathering, (map.get(r.gathering) ?? 0) + 1));
    return Array.from(map.entries()).filter(([, count]) => count > 0);
  }, [filtered]);

  const viaBreakdown = useMemo(() => {
    return VIAS.map((v) => ({
      label: v,
      count: filtered.filter((r) => r.via === v).length,
    }));
  }, [filtered]);

  const maxGathering = Math.max(
    1,
    ...gatheringBreakdown.map(([, count]) => count)
  );
  const totalCount = filtered.length || 1;

  return (
    <div className="space-y-5 sm:space-y-8">
      {/* Filter Toolbar */}
      <section className="rounded-lg border border-[#E4E7EC] bg-white p-3.5 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4">
          <div className="grid grid-cols-2 gap-1 rounded-md bg-[#F1F5F9] p-1 sm:flex sm:flex-wrap sm:items-center">
            {(['ALL', ...CATEGORIES] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded px-2.5 py-2 text-xs font-medium transition-colors sm:px-3 sm:py-1.5 whitespace-nowrap shrink-0 ${
                  categoryFilter === cat
                    ? 'bg-white text-[#0F172A] shadow-sm'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                {cat === 'ALL' ? 'All Categories' : cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-2.5">
            <select
              aria-label="Filter by date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="h-10 w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 font-mono text-xs text-[#0F172A] outline-none focus:border-[#1B437A] sm:h-9 sm:w-auto sm:px-3"
            >
              <option value="ALL">All Dates</option>
              {availableDates.map((d) => (
                <option key={d} value={d}>
                  {formatDisplayDate(d)}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by gathering"
              value={gatheringFilter}
              onChange={(e) => setGatheringFilter(e.target.value)}
              className="h-10 w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#0F172A] outline-none focus:border-[#1B437A] sm:h-9 sm:w-auto sm:px-3"
            >
              <option value="ALL">All Gatherings</option>
              {GATHERINGS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by via"
              value={viaFilter}
              onChange={(e) => setViaFilter(e.target.value)}
              className="h-10 w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#0F172A] outline-none focus:border-[#1B437A] sm:h-9 sm:w-auto sm:px-3"
            >
              <option value="ALL">All Via</option>
              {VIAS.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3B8]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name..."
                className="h-10 w-full rounded-md border border-[#CBD5E1] bg-white pl-8 pr-2.5 text-xs text-[#0F172A] placeholder:text-[#94A3B8] outline-none focus:border-[#1B437A] sm:h-9 sm:w-44 sm:pr-3"
              />
            </div>
          </div>
        </div>
      </section>

      {/* KPI Strip (color-coded top wash per category, crisp hairline grid) */}
      <section className="grid grid-cols-2 divide-y divide-[#E4E7EC] overflow-hidden rounded-lg border border-[#E4E7EC] bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <div className="bg-[#F8FAFC] px-6 py-5">
          <p className="text-xs font-semibold text-[#122F5C]">Total Attendance</p>
          <p className="mt-2 font-mono text-2xl font-bold text-[#122F5C] tabular-nums">
            {filtered.length}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            {dateFilter === 'ALL' ? 'Across all dates' : formatDisplayDate(dateFilter)}
          </p>
        </div>
        <div className="bg-[#EFF6FF] px-6 py-5">
          <p className="text-xs font-semibold text-[#1E40AF]">Teens</p>
          <p className="mt-2 font-mono text-2xl font-bold text-[#1D4ED8] tabular-nums">
            {categoryCounts.TEENS}
          </p>
          <p className="mt-1 text-xs text-[#1E40AF]/80 tabular-nums">
            {filtered.length ? `${Math.round((categoryCounts.TEENS / totalCount) * 100)}% of view` : '0%'}
          </p>
        </div>
        <div className="bg-[#ECFDF5] px-6 py-5">
          <p className="text-xs font-semibold text-[#065F46]">Senior</p>
          <p className="mt-2 font-mono text-2xl font-bold text-[#047857] tabular-nums">
            {categoryCounts.SENIOR}
          </p>
          <p className="mt-1 text-xs text-[#065F46]/80 tabular-nums">
            {filtered.length ? `${Math.round((categoryCounts.SENIOR / totalCount) * 100)}% of view` : '0%'}
          </p>
        </div>
        <div className="bg-[#FFFBEB] px-6 py-5">
          <p className="text-xs font-semibold text-[#92400E]">Junior</p>
          <p className="mt-2 font-mono text-2xl font-bold text-[#B45309] tabular-nums">
            {categoryCounts.JUNIOR}
          </p>
          <p className="mt-1 text-xs text-[#92400E]/80 tabular-nums">
            {filtered.length ? `${Math.round((categoryCounts.JUNIOR / totalCount) * 100)}% of view` : '0%'}
          </p>
        </div>
      </section>

      {/* Breakdown Bars */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-lg border border-[#E4E7EC] bg-white p-6 lg:col-span-7">
          <h3 className="text-sm font-semibold text-[#0F172A]">By Gathering</h3>
          {gatheringBreakdown.length === 0 ? (
            <p className="mt-4 text-xs text-[#64748B]">
              No records match the current filters.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {gatheringBreakdown.map(([label, count]) => (
                <div key={label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#334155]">{label}</span>
                    <span className="font-mono text-[#0F172A] tabular-nums">{count}</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
                    <div
                      className="h-full rounded-full bg-[#1B437A] transition-all duration-200"
                      style={{ width: `${(count / maxGathering) * 100}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-lg border border-[#E4E7EC] bg-white p-6 lg:col-span-5">
          <h3 className="text-sm font-semibold text-[#0F172A]">By Via</h3>
          <div className="mt-4 space-y-4">
            {viaBreakdown.map((item) => {
              const pct = filtered.length
                ? Math.round((item.count / totalCount) * 100)
                : 0;
              return (
                <div key={item.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#334155]">{item.label}</span>
                    <span className="font-mono text-[#0F172A] tabular-nums">
                      {item.count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
                    <div
                      className={`h-full rounded-full transition-all duration-200 ${
                        item.label === 'LOKAL'
                          ? 'bg-[#1D4ED8]'
                          : item.label === 'ZOOM'
                          ? 'bg-[#0F766E]'
                          : 'bg-[#D97706]'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Filtered Attendance Table */}
      <section className="overflow-hidden rounded-lg border border-[#E4E7EC] bg-white">
        <div className="flex items-center justify-between gap-2 border-b border-[#E4E7EC] px-4 py-3.5 sm:px-6 sm:py-4">
          <h3 className="text-sm font-semibold text-[#0F172A] sm:text-base">
            Attendance Records ({filtered.length})
          </h3>
          {dateFilter !== 'ALL' && (
            <button
              type="button"
              onClick={() => onSelectDateToEncode(dateFilter)}
              className="text-xs font-medium text-[#1B437A] hover:underline whitespace-nowrap shrink-0"
            >
              Open in Encode
            </button>
          )}
        </div>

        {filtered.length === 0 ? (
          <div className="px-4 py-12 text-center sm:px-6">
            <p className="text-sm font-medium text-[#334155]">
              No matching attendance entries
            </p>
            <p className="mt-1 text-xs text-[#64748B]">
              Try clearing your filters or encode entries for this date.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile fit-to-screen stacked rows */}
            <ul className="divide-y divide-[#F1F5F9] sm:hidden">
              {filtered.map((row) => (
                <li
                  key={row.id}
                  className="flex items-start justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-semibold text-[#0F172A]">
                      {row.fullName}
                    </p>
                    <p className="mt-0.5 font-mono text-xs text-[#334155] tabular-nums">
                      {row.category} · {buildFormattedGatheringVia(row.gathering, row.via)}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-[#64748B] tabular-nums">
                      {formatDisplayDate(row.date)}
                      {row.age ? ` · Age ${row.age}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRequestDeleteRecord(row)}
                    className="shrink-0 rounded p-2 text-[#64748B] transition-colors hover:bg-[#FEE2E2] hover:text-[#B91C1C]"
                    aria-label={`Delete ${row.fullName}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E4E7EC] bg-[#F8FAFC] text-[11px] font-semibold text-[#475569]">
                    <th className="w-32 px-6 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Full Name</th>
                    <th className="w-20 px-4 py-2.5 text-right">Age</th>
                    <th className="w-28 px-4 py-2.5">Category</th>
                    <th className="w-48 px-4 py-2.5">Gathering</th>
                    <th className="w-16 px-6 py-2.5 text-right">Delete</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filtered.map((row) => (
                    <tr
                      key={row.id}
                      className="transition-colors hover:bg-[#F8FAFC]"
                    >
                      <td className="px-6 py-2.5 font-mono text-xs text-[#475569] tabular-nums">
                        {formatDisplayDate(row.date)}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-[#0F172A]">
                        {row.fullName}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs text-[#475569] tabular-nums">
                        {row.age || '—'}
                      </td>
                      <td className="px-4 py-2.5 text-xs font-medium text-[#334155]">
                        {row.category}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-[#334155]">
                        {buildFormattedGatheringVia(row.gathering, row.via)}
                      </td>
                      <td className="px-6 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => onRequestDeleteRecord(row)}
                          className="rounded p-1.5 text-[#64748B] transition-colors hover:bg-[#FEE2E2] hover:text-[#B91C1C]"
                          aria-label={`Delete ${row.fullName}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
