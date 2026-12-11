import React, { useEffect, useState, useCallback } from 'react';
import {
  CalendarDays,
  RefreshCw,
  Download,
  MessageCircle,
  Clock,
  Trash2,
  FileSpreadsheet,
  Play,
  BookOpen,
  Video,
  Copy,
  Check,
  ExternalLink,
} from 'lucide-react';
import { getApiUrl } from '../config/api';
import { useTranslation } from '../modules/i18n/languageStore';
import { TEACHER_PHONE } from '../config/contact';
import { useAuthStore } from '../modules/auth/authStore';
import { authFetch } from '../modules/auth/authHeaders';
import {
  BOOKINGS_UPDATED_EVENT,
  getCancelledBookingIds,
  recordCancelledBookingIds,
  isBookingActive,
  getVerifiedMeetUrl,
  purgeBookingFromAllLocalCaches,
  upsertBookingInAllLocalCaches,
  syncAndHealAdminData,
  saveAdminBookingsVault,
  getAdminRosterVault,
  type BookingRecord,
} from '../modules/auth/vaultSync';
import {
  buildPersonalizedPathSections,
  findLessonAcrossAllGoalPaths,
  findPathLessonById,
} from '../modules/curriculum/pathCurriculum';
import { usePathStore } from '../modules/curriculum/pathStore';
import { Table, TableHeader, TableBody, TableRow, TableCell, TableHeaderCell, Button } from '../design-system/astryx';

export const AdminBookingsTable: React.FC = () => {
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [sheetsStatus, setSheetsStatus] = useState<{
    configured: boolean;
    sheetId?: string;
    mode: string;
    totalSynced: number;
    lastSyncTime?: string;
  } | null>(null);
  const { isEs } = useTranslation();
  const openLessonSimulator = usePathStore((s) => s.openLessonSimulator);
  const ensureSessionToken = useAuthStore((s) => s.ensureSessionToken);
  const rosterUsers = getAdminRosterVault();

  const fetchSheetsStatus = async () => {
    try {
      const res = await authFetch(getApiUrl('/api/sheets/status'));
      if (res.ok) {
        const data = await res.json();
        setSheetsStatus(data);
      }
    } catch {}
  };

  const fetchBookings = useCallback(async (force = false) => {
    setIsLoading(true);
    setError(null);
    try {
      if (force) {
        await authFetch(getApiUrl('/api/bookings?force=true')).catch(() => {});
      }
      // Authoritative Union Sync: filters out all cancelled / tombstoned IDs
      const { bookings: merged } = await syncAndHealAdminData();
      const cancelledSet = new Set(getCancelledBookingIds());
      setBookings(merged.filter((b) => isBookingActive(b, cancelledSet)));
      fetchSheetsStatus();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBookings();
  }, [fetchBookings]);

  // Real-time live update whenever a booking is added, rescheduled, or cancelled anywhere in the app
  useEffect(() => {
    const handleBookingsChanged = () => {
      const cancelledSet = new Set(getCancelledBookingIds());
      fetchBookings(false).catch(() => {
        setBookings((prev) => prev.filter((b) => isBookingActive(b, cancelledSet)));
      });
    };
    window.addEventListener(BOOKINGS_UPDATED_EVENT, handleBookingsChanged);
    return () => window.removeEventListener(BOOKINGS_UPDATED_EVENT, handleBookingsChanged);
  }, [fetchBookings]);

  const handleExportCsv = () => {
    if (bookings.length === 0) return;
    const headers = [
      'ID',
      'Date',
      'Day',
      'Start Time',
      'End Time',
      'Student Name',
      'Student Email',
      'Country',
      'Learning Goal',
      'Meet Link',
      'Meeting Code',
      'Created At',
    ];
    const rows = bookings.map((b) => [
      b.id,
      b.date,
      b.dayOfWeek,
      b.startTime,
      b.endTime,
      `"${b.studentName.replace(/"/g, '""')}"`,
      b.studentEmail,
      `"${b.studentCountry}"`,
      `"${b.learningGoal.replace(/"/g, '""')}"`,
      getVerifiedMeetUrl(b) || '',
      getVerifiedMeetUrl(b) ? (b.meetingCode || '') : '',
      b.createdAt,
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `teacher_ivan_booked_classes_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleCopyMeet = async (b: BookingRecord) => {
    const url = getVerifiedMeetUrl(b);
    if (!url || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(b.id);
      setTimeout(() => setCopiedId((curr) => (curr === b.id ? null : curr)), 2000);
    } catch {}
  };

  const handleAssignMeetLink = async (b: BookingRecord) => {
    const promptMsg = isEs
      ? `Pega el enlace real de Google Meet para ${b.studentName} (${b.date} ${b.startTime}):`
      : `Paste a real Google Meet link for ${b.studentName} (${b.date} ${b.startTime}):`;
    const input = window.prompt(promptMsg, 'https://meet.google.com/');
    if (!input || !input.trim()) return;

    try {
      setError(null);
      await ensureSessionToken();
      const res = await authFetch(getApiUrl(`/api/bookings/${b.id}/meet-link`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ meetLink: input.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.booking) {
        throw new Error((isEs ? data.errorEs : data.errorEn) || data.error || 'Invalid Google Meet link.');
      }
      upsertBookingInAllLocalCaches(data.booking);
      setBookings((prev) => prev.map((item) => (item.id === b.id ? data.booking : item)));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCancel = async (id: string) => {
    if (!window.confirm(isEs ? '¿Cancelar y eliminar esta clase agendada?' : 'Cancel this class booking from database?')) return;

    // Immediately remove from Dev Mode screen, local vaults, and record tombstone
    const remaining = bookings.filter((b) => b.id !== id);
    setBookings(remaining);
    purgeBookingFromAllLocalCaches(id);

    try {
      await ensureSessionToken();
      const res = await authFetch(getApiUrl(`/api/bookings/${id}`), {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (Array.isArray(data.cancelledBookingIds)) {
        recordCancelledBookingIds(data.cancelledBookingIds);
      }
      if (res.ok || res.status === 404) {
        await fetchBookings(true);
      }
    } catch {}
  };

  const handleLaunchBookingLesson = (b: BookingRecord, specificLessonId?: string) => {
    const matchedStudent = rosterUsers.find(
      (u) => u.id === b.studentId || u.email.toLowerCase() === b.studentEmail.toLowerCase()
    );
    const sections = buildPersonalizedPathSections({
      targetLevel: matchedStudent?.learningGoals?.targetLevel || matchedStudent?.cefrLevel || 'B1',
      primaryGoal: matchedStudent?.learningGoals?.primaryGoal || b.learningGoal,
      focusSkill: matchedStudent?.learningGoals?.focusSkill,
      personalObjective: matchedStudent?.learningGoals?.personalObjective,
    });
    const stage = b.studentStageSnapshot || matchedStudent?.learningStage;
    const lessonId =
      specificLessonId || b.focusLessons?.[0]?.id || stage?.currentLessonId || sections[0]?.units[0]?.nodes[0]?.id || '';
    const found =
      findPathLessonById(sections, lessonId) ||
      findLessonAcrossAllGoalPaths(lessonId) ||
      sections[0].units[0].nodes[0];

    if (found) {
      openLessonSimulator(found, {
        bookingId: b.id,
        studentName: b.studentName,
        isLiveClassMode: true,
      });
    }
  };

  const handleAdminAssignFocusLesson = async (
    b: BookingRecord,
    lessonId: string
  ) => {
    if (!lessonId) return;
    const matchedStudent = rosterUsers.find(
      (u) => u.id === b.studentId || u.email.toLowerCase() === b.studentEmail.toLowerCase()
    );
    const sections = buildPersonalizedPathSections({
      targetLevel: matchedStudent?.learningGoals?.targetLevel || matchedStudent?.cefrLevel || 'B1',
      primaryGoal: matchedStudent?.learningGoals?.primaryGoal || b.learningGoal,
      focusSkill: matchedStudent?.learningGoals?.focusSkill,
      personalObjective: matchedStudent?.learningGoals?.personalObjective,
    });
    const found = findPathLessonById(sections, lessonId);
    if (!found) return;

    const existing = b.focusLessons || [];
    const dayTag = isEs ? found.dayLabelEs.slice(0, 3) : found.dayLabelEn.slice(0, 3);
    const nextItem = {
      id: found.id,
      title: isEs ? found.titleEs : found.titleEn,
      cefrBand: found.cefrBand,
      unitLabel: `${isEs ? 'S' : 'W'}${found.weekNumber}·${dayTag}`,
      source: found.source || 'path',
    };
    const merged = existing.some((f) => f.id === found.id)
      ? existing
      : [...existing, nextItem].slice(0, 5);

    const updatedList = bookings.map((item) =>
      item.id === b.id ? { ...item, focusLessons: merged } : item
    );
    setBookings(updatedList);
    saveAdminBookingsVault(updatedList);

    try {
      await ensureSessionToken();
      await authFetch(getApiUrl(`/api/bookings/${b.id}/focus-lessons`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          focusLessons: merged,
          studentStageSnapshot: b.studentStageSnapshot || matchedStudent?.learningStage,
        }),
      });
    } catch {}
  };

  return (
    <div
      id="admin-bookings-table-panel"
      className="w-full rounded-2xl bg-[#12223a] border border-[#A7C7E7]/30 p-4 sm:p-6 shadow-xl text-[#FAFAFA]"
    >
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-4 border-b border-[#A7C7E7]/20">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#E09B30]/20 border border-[#E09B30] flex items-center justify-center text-[#E09B30]">
            <CalendarDays size={16} />
          </div>
          <div>
            <h3 className="font-montserrat font-bold text-sm text-[#FAFAFA] flex items-center gap-2">
              <span>{isEs ? 'Clases 1-a-1 Agendadas (Dev Mode)' : 'All Booked 1-on-1 Classes (Dev Mode)'}</span>
              <span className="px-2 py-0.5 rounded-full bg-[#E09B30] text-[#1A3153] font-mono text-[11px] font-bold">
                {bookings.length}
              </span>
              {sheetsStatus?.configured ? (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[10px] font-mono flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span>Google DB</span>
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-mono flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                  <span>Local Buffer</span>
                </span>
              )}
            </h3>
            <p className="text-[11px] text-[#A7C7E7]">
              {isEs
                ? 'Sincronizado en tiempo real con Google Sheets (Bookings tab)'
                : 'Real-time 2-way sync with Google Sheets (Bookings tab)'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
          {sheetsStatus?.sheetId && sheetsStatus.sheetId !== 'AppsScriptWebhook' && (
            <a
              href={`https://docs.google.com/spreadsheets/d/${sheetsStatus.sheetId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-xl border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/20 text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <FileSpreadsheet size={13} className="text-emerald-400" />
              <span>{isEs ? 'Ver Google Sheet ↗' : 'View Google Sheet ↗'}</span>
            </a>
          )}
          <button
            type="button"
            onClick={() => fetchBookings(true)}
            disabled={isLoading}
            className="px-3 py-1.5 rounded-xl border border-[#A7C7E7]/30 text-xs text-[#A7C7E7] hover:text-[#FAFAFA] hover:bg-[#1A3153] flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RefreshCw size={13} className={isLoading ? 'animate-spin' : ''} />
            <span>{isEs ? 'Actualizar' : 'Refresh'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={bookings.length === 0}
            className="px-3.5 py-1.5 rounded-xl bg-[#E09B30] text-[#1A3153] font-montserrat font-bold text-xs uppercase tracking-wider hover:bg-[#c88624] hover:text-[#FAFAFA] flex items-center gap-1.5 transition-all shadow-sm cursor-pointer disabled:opacity-50"
          >
            <Download size={13} />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="my-3 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300">
          {error}
        </div>
      )}

      {/* Table Container */}
      <div className="mt-4 overflow-x-auto">
        <Table className="w-full text-left text-xs border-collapse">
          <TableHeader>
            <TableRow isHoverable={false}>
              <TableHeaderCell className="py-2.5 px-3">Date / Day</TableHeaderCell>
              <TableHeaderCell className="py-2.5 px-3">Time Slot</TableHeaderCell>
              <TableHeaderCell className="py-2.5 px-3">Student</TableHeaderCell>
              <TableHeaderCell className="py-2.5 px-3">Country</TableHeaderCell>
              <TableHeaderCell className="py-2.5 px-3">Goal &amp; Stage</TableHeaderCell>
              <TableHeaderCell className="py-2.5 px-3">{isEs ? 'Lecciones de Clase' : 'Class Focus'}</TableHeaderCell>
              <TableHeaderCell className="py-2.5 px-3 text-right">Actions</TableHeaderCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {bookings.length === 0 ? (
              <TableRow isHoverable={false}>
                <TableCell colSpan={7} className="py-8 text-center text-xs text-[#A7C7E7]/70 italic">
                  {isLoading ? 'Loading bookings from server...' : 'No booked classes yet in calendar.'}
                </TableCell>
              </TableRow>
            ) : (
              bookings.map((b) => (
                <TableRow key={b.id} className="hover:bg-[#1A3153]/40 transition-colors">
                  <TableCell className="py-3 px-3 font-semibold text-[#FAFAFA]">
                    <div>{b.date}</div>
                    <div className="text-[11px] text-[#E09B30] font-normal">{b.dayOfWeek}</div>
                  </TableCell>
                  <TableCell className="py-3 px-3">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#E09B30]/20 text-[#E09B30] font-mono text-[11px] font-bold">
                      <Clock size={11} />
                      <span>{b.startTime} to {b.endTime}</span>
                    </span>
                    {(() => {
                      const verifiedUrl = getVerifiedMeetUrl(b);
                      return verifiedUrl ? (
                        <div className="mt-1 flex items-center gap-1">
                          <a
                            id={`admin-meet-link-${b.id}`}
                            href={verifiedUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500 hover:text-[#091326] font-mono text-[10px] font-bold transition-colors"
                            title={verifiedUrl}
                          >
                            <Video size={10} aria-hidden="true" />
                            <span>Meet</span>
                            <ExternalLink size={9} aria-hidden="true" />
                          </a>
                          <button
                            type="button"
                            onClick={() => handleCopyMeet(b)}
                            className="p-1 rounded bg-[#1A3153] border border-[#A7C7E7]/25 text-[#A7C7E7] hover:text-[#FAFAFA] cursor-pointer"
                            title={isEs ? 'Copiar enlace Meet' : 'Copy Meet link'}
                          >
                            {copiedId === b.id ? (
                              <Check size={10} className="text-emerald-400" />
                            ) : (
                              <Copy size={10} />
                            )}
                          </button>
                        </div>
                      ) : (
                        <div className="mt-1 flex items-center gap-1">
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-300 font-mono text-[10px]">
                            {isEs ? 'Meet pendiente' : 'Meet pending'}
                          </span>
                          <button
                            id={`admin-assign-meet-${b.id}`}
                            type="button"
                            onClick={() => handleAssignMeetLink(b)}
                            className="px-2 py-0.5 rounded-full bg-[#1A3153] border border-[#A7C7E7]/30 text-[#A7C7E7] hover:text-[#FAFAFA] font-montserrat text-[10px] font-bold cursor-pointer"
                          >
                            {isEs ? 'Asignar Meet' : 'Set Meet'}
                          </button>
                        </div>
                      );
                    })()}
                  </TableCell>
                  <TableCell className="py-3 px-3">
                    <div className="font-semibold text-[#FAFAFA]">{b.studentName}</div>
                    <div className="text-[11px] text-[#A7C7E7] font-mono">{b.studentEmail}</div>
                  </TableCell>
                  <TableCell className="py-3 px-3 text-[#FAFAFA]">
                    {b.studentCountry || 'Bolivia'}
                  </TableCell>
                  <TableCell className="py-3 px-3 text-[#A7C7E7]">
                    {(() => {
                      const matchedStudent = rosterUsers.find(
                        (u) =>
                          u.id === b.studentId ||
                          u.email.toLowerCase() === b.studentEmail.toLowerCase()
                      );
                      const stage = b.studentStageSnapshot || matchedStudent?.learningStage;
                      return (
                        <div className="space-y-0.5">
                          <span className="truncate max-w-[180px] inline-block" title={b.learningGoal}>
                            {b.learningGoal}
                          </span>
                          {stage && (
                            <div className="text-[10px] font-mono text-[#E09B30]">
                              {isEs
                                ? `S${stage.sectionNumber}·${stage.dayLabelEs?.slice(0, 3) || `U${stage.unitNumber}`} (${stage.weeklyCompletionPct}%)`
                                : `W${stage.sectionNumber}·${stage.dayLabelEn?.slice(0, 3) || `D${stage.unitNumber}`} (${stage.weeklyCompletionPct}%)`}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </TableCell>
                  <TableCell className="py-3 px-3">
                    {(() => {
                      const matchedStudent = rosterUsers.find(
                        (u) =>
                          u.id === b.studentId ||
                          u.email.toLowerCase() === b.studentEmail.toLowerCase()
                      );
                      const sections = buildPersonalizedPathSections({
                        targetLevel:
                          matchedStudent?.learningGoals?.targetLevel ||
                          matchedStudent?.cefrLevel ||
                          'B1',
                        primaryGoal: matchedStudent?.learningGoals?.primaryGoal || b.learningGoal,
                      });
                      const allUnitNodes = sections.flatMap((s) => s.units.flatMap((u) => u.nodes)).slice(0, 8);
                      return (
                        <div className="space-y-1.5 min-w-[160px]">
                          {b.focusLessons && b.focusLessons.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {b.focusLessons.map((fl) => (
                                <button
                                  key={fl.id}
                                  type="button"
                                  onClick={() => handleLaunchBookingLesson(b, fl.id)}
                                  className="px-2 py-0.5 rounded-full bg-[#E09B30]/20 border border-[#E09B30]/50 text-[#E09B30] text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer hover:bg-[#E09B30] hover:text-[#091326]"
                                  title={isEs ? 'Abrir esta lección' : 'Launch this lesson'}
                                >
                                  <BookOpen size={10} />
                                  <span className="truncate max-w-[120px]">{fl.title}</span>
                                </button>
                              ))}
                            </div>
                          ) : (
                            <select
                              aria-label={isEs ? 'Asignar lección' : 'Assign lesson'}
                              defaultValue=""
                              onChange={(e) => handleAdminAssignFocusLesson(b, e.target.value)}
                              className="bg-[#1A3153] text-[#A7C7E7] text-[10px] rounded-lg border border-[#A7C7E7]/30 px-2 py-1 cursor-pointer max-w-[155px]"
                            >
                              <option value="">{isEs ? '+ Fijar lección' : '+ Pin lesson'}</option>
                              {allUnitNodes.map((n) => (
                                <option key={n.id} value={n.id}>
                                  {isEs ? n.titleEs : n.titleEn}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      );
                    })()}
                  </TableCell>
                  <TableCell className="py-3 px-3 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        id={`admin-launch-lesson-btn-${b.id}`}
                        type="button"
                        onClick={() => handleLaunchBookingLesson(b)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#E09B30] hover:bg-[#ECAA41] text-[#091326] font-montserrat font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer"
                        title={isEs ? 'Abrir Lección en Vivo' : 'Launch Selected Lesson for Class'}
                      >
                        <Play size={11} fill="currentColor" />
                        <span>{isEs ? 'Lección' : 'Lesson'}</span>
                      </button>
                      <a
                        href={`https://wa.me/${TEACHER_PHONE.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(
                          `Hola Teacher Ivan, sobre la clase del ${b.date} a las ${b.startTime} con ${b.studentName}:`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 rounded-lg bg-[#10b981]/20 text-[#10b981] hover:bg-[#10b981] hover:text-white transition-colors"
                        title="Open WhatsApp chat"
                      >
                        <MessageCircle size={14} />
                      </a>
                      <button
                        type="button"
                        onClick={() => handleCancel(b.id)}
                        className="p-1.5 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500 hover:text-white transition-colors cursor-pointer"
                        title="Cancel booking"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
};

export default AdminBookingsTable;
