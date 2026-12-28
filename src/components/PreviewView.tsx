import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Printer,
} from 'lucide-react';
import {
  APP_TITLE,
  AttendanceRecord,
  CATEGORIES,
  CATEGORY_THEMES,
  MasterlistMember,
  buildFormattedGatheringVia,
  formatDisplayDate,
} from '../types/attendance';
import { AppIcon } from './AppIcon';
import {
  buildAttendanceCsv,
  buildMessengerSummaryText,
  buildSpreadsheetUrl,
} from '../lib/googleSheets';

interface PreviewViewProps {
  activeDate: string;
  onChangeDate: (date: string) => void;
  records: AttendanceRecord[];
  masterlist: MasterlistMember[];
  activeSheetId: string | null;
}

export function PreviewView({
  activeDate,
  onChangeDate,
  records,
  masterlist,
  activeSheetId,
}: PreviewViewProps) {
  const [sheetTab, setSheetTab] = useState<'ATTENDANCE' | 'MASTERLIST'>('ATTENDANCE');
  const [copied, setCopied] = useState(false);

  const availableDates = useMemo(() => {
    const set = new Set<string>(records.map((r) => r.date).filter(Boolean));
    if (activeDate) set.add(activeDate);
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [records, activeDate]);

  const dateRecords = useMemo(
    () => records.filter((r) => r.date === activeDate),
    [records, activeDate]
  );

  const handleCopyText = async () => {
    const text =
      sheetTab === 'ATTENDANCE'
        ? buildMessengerSummaryText(activeDate, records)
        : [
            'MASTERLIST',
            '',
            ...CATEGORIES.flatMap((cat) => {
              const members = masterlist
                .filter((m) => m.category === cat)
                .sort((a, b) => a.fullName.localeCompare(b.fullName));
              return [
                `${cat} (${members.length})`,
                ...(members.length === 0
                  ? ['- None']
                  : members.map((m, i) => `${i + 1}. ${m.fullName}${m.age ? ` (${m.age})` : ''}`)),
                '',
              ];
            }),
          ]
            .join('\n')
            .trim();

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored inside restricted clipboard context
    }
  };

  const handleDownloadCsv = () => {
    const csv =
      sheetTab === 'ATTENDANCE'
        ? buildAttendanceCsv(activeDate, records)
        : [
            'MASTERLIST,',
            ...CATEGORIES.flatMap((cat) => {
              const members = masterlist
                .filter((m) => m.category === cat)
                .sort((a, b) => a.fullName.localeCompare(b.fullName));
              return [
                `${cat},`,
                'NAME,AGE',
                ...members.map((m) => `"${m.fullName.replace(/"/g, '""')}",${m.age}`),
                ',',
              ];
            }),
          ].join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download =
      sheetTab === 'ATTENDANCE'
        ? `MCGI_KT_Attendance_${activeDate}.csv`
        : 'MCGI_KT_Masterlist.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Preview Toolbar */}
      <div className="no-print flex flex-col gap-3 rounded-lg border border-[#E4E7EC] bg-white p-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4 sm:p-4">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
          <div className="grid grid-cols-2 gap-1 rounded-md bg-[#F1F5F9] p-1 sm:flex sm:items-center">
            <button
              type="button"
              onClick={() => setSheetTab('ATTENDANCE')}
              className={`rounded px-3 py-2 text-xs font-medium transition-colors sm:py-1.5 whitespace-nowrap shrink-0 ${
                sheetTab === 'ATTENDANCE'
                  ? 'bg-white text-[#0F172A] shadow-sm'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              Attendance Tab
            </button>
            <button
              type="button"
              onClick={() => setSheetTab('MASTERLIST')}
              className={`rounded px-3 py-2 text-xs font-medium transition-colors sm:py-1.5 whitespace-nowrap shrink-0 ${
                sheetTab === 'MASTERLIST'
                  ? 'bg-white text-[#0F172A] shadow-sm'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              Masterlist Tab
            </button>
          </div>

          {sheetTab === 'ATTENDANCE' && (
            <select
              aria-label="Preview date"
              value={activeDate}
              onChange={(e) => onChangeDate(e.target.value)}
              className="h-10 w-full rounded-md border border-[#CBD5E1] bg-white px-3 font-mono text-xs text-[#0F172A] outline-none focus:border-[#1B437A] sm:h-9 sm:w-auto"
            >
              {availableDates.map((d) => (
                <option key={d} value={d}>
                  {formatDisplayDate(d)}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <button
            type="button"
            onClick={handleCopyText}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 text-xs font-medium text-[#334155] transition-colors hover:bg-[#F8FAFC] sm:h-9 whitespace-nowrap shrink-0"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[#15803D]" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copied ? 'Copied' : 'Copy to Send'}
          </button>

          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 text-xs font-medium text-[#334155] transition-colors hover:bg-[#F8FAFC] sm:h-9 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md bg-[#1B437A] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#153561] sm:h-9 whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>

          {activeSheetId && (
            <a
              href={buildSpreadsheetUrl(activeSheetId)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md border border-[#1B437A] bg-[#EDF2F8] px-3 text-xs font-medium text-[#1B437A] transition-colors hover:bg-[#E2EAF4] sm:h-9 whitespace-nowrap shrink-0"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open GSheet
            </a>
          )}
        </div>
      </div>

      {/* Printable Sheet Paper Preview */}
      <div className="print-area mx-auto max-w-3xl rounded-lg border border-[#E4E7EC] bg-white p-3 shadow-sm sm:p-8">
        {sheetTab === 'ATTENDANCE' ? (
          <div className="space-y-4 sm:space-y-6">
            {/* Sheet Title Banner (A1:C1 merged) */}
            <div className="flex items-center justify-center gap-2.5 border-2 border-[#122F5C] border-b-[#E5A91C] bg-[#153B70] px-3 py-2.5 text-center text-xs font-bold tracking-wide text-white sm:gap-3 sm:px-4 sm:py-3 sm:text-base">
              <AppIcon size="sm" />
              <span>{APP_TITLE}</span>
            </div>

            {CATEGORIES.map((category) => {
              const rows = dateRecords.filter((r) => r.category === category);
              const theme = CATEGORY_THEMES[category];
              return (
                <table
                  key={category}
                  className="w-full table-fixed border-collapse border border-[#475569] text-sm"
                >
                  <colgroup>
                    <col className="w-[48%]" />
                    <col className="w-[29%]" />
                    <col className="w-[23%]" />
                  </colgroup>
                  <thead>
                    {/* Category Header Row: TEENS | (blank) | DATE (single-line on mobile) */}
                    <tr className={`border-b border-[#CBD5E1] ${theme.headerBg}`}>
                      <th
                        className={`px-2 py-2 text-left text-xs font-bold tracking-wide sm:px-3 whitespace-nowrap ${theme.headerText}`}
                      >
                        {category}
                      </th>
                      <th
                        colSpan={2}
                        className="px-2 py-2 text-right font-mono text-[11px] font-bold text-[#0F172A] tabular-nums whitespace-nowrap sm:px-3 sm:text-xs"
                      >
                        {formatDisplayDate(activeDate)}
                      </th>
                    </tr>
                    {/* Column Header Row: FULL NAME | GATHERING (2 merged cells head only) */}
                    <tr className={`border-b border-[#475569] ${theme.subHeaderBg}`}>
                      <th className="border-r border-[#CBD5E1] px-2 py-1.5 text-left text-[11px] font-bold text-[#0F172A] sm:px-3">
                        FULL NAME
                      </th>
                      <th
                        colSpan={2}
                        className="px-2 py-1.5 text-center text-[11px] font-bold text-[#0F172A] sm:px-3"
                      >
                        GATHERING
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.length === 0 ? (
                      <tr>
                        <td className="border-r border-[#CBD5E1] px-3 py-2.5 text-xs italic text-[#94A3B8]">
                          &nbsp;
                        </td>
                        <td colSpan={2} className="px-3 py-2.5 text-xs text-[#94A3B8]">
                          &nbsp;
                        </td>
                      </tr>
                    ) : (
                      rows.map((rec) => (
                        <tr key={rec.id} className="border-t border-[#CBD5E1]">
                          <td className="break-words border-r border-[#CBD5E1] px-2 py-2 text-[11px] font-medium text-[#0F172A] sm:px-3 sm:text-xs">
                            {rec.fullName}
                          </td>
                          <td
                            colSpan={2}
                            className="break-words px-2 py-2 font-mono text-[11px] text-[#0F172A] sm:px-3 sm:text-xs"
                          >
                            {buildFormattedGatheringVia(rec.gathering, rec.via)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              );
            })}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E4E7EC] pt-3 font-mono text-[11px] font-semibold text-[#475569] tabular-nums">
              <span>TOTAL ATTENDANCE: {dateRecords.length}</span>
              <span>
                <span className="text-[#1E40AF]">TEENS: {dateRecords.filter((r) => r.category === 'TEENS').length}</span>
                {' · '}
                <span className="text-[#065F46]">SENIOR: {dateRecords.filter((r) => r.category === 'SENIOR').length}</span>
                {' · '}
                <span className="text-[#92400E]">JUNIOR: {dateRecords.filter((r) => r.category === 'JUNIOR').length}</span>
              </span>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex items-center justify-center gap-3 border-2 border-[#122F5C] border-b-[#E5A91C] bg-[#153B70] px-4 py-3 text-center text-base font-bold tracking-wide text-white">
              <AppIcon size="sm" />
              <span>MASTERLIST</span>
            </div>

            {CATEGORIES.map((category) => {
              const members = masterlist
                .filter((m) => m.category === category)
                .sort((a, b) => a.fullName.localeCompare(b.fullName));
              const theme = CATEGORY_THEMES[category];
              return (
                <table
                  key={category}
                  className="w-full table-fixed border-collapse border border-[#475569] text-sm"
                >
                  <colgroup>
                    <col className="w-[76%]" />
                    <col className="w-[24%]" />
                  </colgroup>
                  <thead>
                    <tr className={`border-b border-[#CBD5E1] ${theme.headerBg}`}>
                      <th
                        colSpan={2}
                        className={`px-3 py-2 text-left text-xs font-bold tracking-wide ${theme.headerText}`}
                      >
                        {category}
                      </th>
                    </tr>
                    <tr className={`border-b border-[#475569] ${theme.subHeaderBg}`}>
                      <th className="border-r border-[#CBD5E1] px-3 py-1.5 text-left text-[11px] font-bold text-[#0F172A]">
                        NAME
                      </th>
                      <th className="px-3 py-1.5 text-center text-[11px] font-bold text-[#0F172A]">
                        AGE
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {members.length === 0 ? (
                      <tr>
                        <td className="border-r border-[#CBD5E1] px-3 py-2.5 text-xs text-[#94A3B8]">
                          &nbsp;
                        </td>
                        <td className="px-3 py-2.5 text-center text-xs text-[#94A3B8]">
                          &nbsp;
                        </td>
                      </tr>
                    ) : (
                      members.map((m) => (
                        <tr key={m.id} className="border-t border-[#CBD5E1]">
                          <td className="border-r border-[#CBD5E1] px-3 py-2 text-xs font-medium text-[#0F172A]">
                            {m.fullName}
                          </td>
                          <td className="px-3 py-2 text-center font-mono text-xs text-[#0F172A] tabular-nums">
                            {m.age || ''}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              );
            })}
          </div>
        )}
      </div>

      <p className="no-print text-center text-xs text-[#64748B]">
        Matches the exact formatting written to the <strong className="font-medium text-[#334155]">{sheetTab}</strong> tab in Google Sheets when you click Sync to Sheet.
      </p>
    </div>
  );
}
