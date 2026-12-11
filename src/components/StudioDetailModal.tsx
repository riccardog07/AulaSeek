"use client";

import { useState, useEffect, useMemo } from "react";
import { getHolidayName, isUniversityHoliday } from "@/lib/holidays";
import {
  X,
  Clock,
  Building2,
  User,
  Mail,
  MapPin,
  ChevronLeft,
  ChevronRight,
  Calendar,
  CheckCircle2,
} from "lucide-react";

export interface StudioDetailTarget {
  spaceId: string;
  label: string;
  category: string;
  officeHours: string;
  email?: string;
  buildingId: string;
  buildingCode: string;
  buildingName: string;
  buildingColor: string;
  floorId: string;
  floorLabel: string;
}

interface StudioDetailModalProps {
  studio: StudioDetailTarget | null;
  selectedDate: string;
  selectedTime: string;
  onClose: () => void;
  onJumpToMap?: (studio: StudioDetailTarget) => void;
}

interface ParsedOfficeSlot {
  dayOfWeek: number; // 1=Lun .. 5=Ven
  startTime: string;
  endTime: string;
  person?: string; // Specific professor if shared studio (e.g. "Francesco Simone Lucidi")
  extraNote?: string; // Only non-time notes like "Su appuntamento", "Solo tesisti", "Zoom"
}

const DAY_PATTERNS: [RegExp, number][] = [
  [/(?:^|[^a-zàèéìòù])lun(?:ed[iì])?(?![a-zàèéìòù])/gi, 1],
  [/(?:^|[^a-zàèéìòù])mar(?:ted[iì])?(?![a-zàèéìòù])/gi, 2],
  [/(?:^|[^a-zàèéìòù])mer(?:coled[iì])?(?![a-zàèéìòù])/gi, 3],
  [/(?:^|[^a-zàèéìòù])gio(?:ved[iì])?(?![a-zàèéìòù])/gi, 4],
  [/(?:^|[^a-zàèéìòù])ven(?:erd[iì])?(?![a-zàèéìòù])/gi, 5],
];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function normalizeTime(t: string): string {
  const [h, m] = t.split(":").map(Number);
  return `${pad2(h || 0)}:${pad2(m || 0)}`;
}

function resolvePersonName(shortName: string, studioCategory: string): string {
  const needle = shortName.trim().toLowerCase();
  if (!needle) return studioCategory;
  const parts = studioCategory.split(/\s*·\s*/).map((p) => p.trim()).filter(Boolean);
  const found = parts.find((p) => p.toLowerCase().includes(needle));
  return found ?? shortName.trim();
}

function extractExtraNote(text: string): string | undefined {
  // Strip professor prefix, day names, time ranges, and punctuation leftovers
  let cleaned = text
    .replace(/^[A-ZÀ-Ù][a-zà-ù'’\s]+:\s*/u, "")
    .replace(/(?:^|[^a-zàèéìòù])(?:lun(?:ed[iì])?|mar(?:ted[iì])?|mer(?:coled[iì])?|gio(?:ved[iì])?|ven(?:erd[iì])?)(?![a-zàèéìòù])/gi, " ")
    .replace(/\d{1,2}:\d{2}\s*[–\-]\s*\d{1,2}:\d{2}/g, " ")
    .replace(/\d{1,2}:\d{2}/g, " ")
    .replace(/\b(?:e|o)\b/gi, " ")
    .replace(/[()·,]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return undefined;
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export function parseOfficeHours(raw: string, studioCategory = ""): ParsedOfficeSlot[] {
  if (!raw) return [];
  const slots: ParsedOfficeSlot[] = [];

  // Split by " · " first (separates different professors in shared studios)
  const topChunks = raw.split(/\s*·\s*/).map((c) => c.trim()).filter(Boolean);

  for (const top of topChunks) {
    let person: string | undefined;
    let body = top;
    const profMatch = /^([A-ZÀ-Ù][a-zà-ù'’]+):\s*(.+)$/u.exec(top);
    if (profMatch) {
      person = resolvePersonName(profMatch[1], studioCategory);
      body = profMatch[2].trim();
    }

    // Separate parenthetical day-clauses like "Giovedì 11:00–12:00 (Mer 15:00–16:00 Mezzocannone)"
    const expanded: string[] = [];
    const parenDayRx = /\(([^)]*(?:lun|mar|mer|gio|ven)[^)]*)\)/gi;
    let mainWithoutParenDays = body;
    let pm: RegExpExecArray | null;
    while ((pm = parenDayRx.exec(body)) !== null) {
      expanded.push(pm[1].trim());
      mainWithoutParenDays = mainWithoutParenDays.replace(pm[0], "").trim();
    }
    if (mainWithoutParenDays) expanded.unshift(mainWithoutParenDays);

    let lastDays: number[] = [];

    for (const block of expanded) {
      // Split by comma or " e " when followed by another day or another time
      const subParts = block
        .split(/,\s*|(?<=\d{2})\s+e\s+(?=(?:Lun|Mar|Mer|Gio|Ven))/i)
        .map((s) => s.trim())
        .filter(Boolean);

      for (const part of subParts) {
        const days: number[] = [];
        for (const [rx, dow] of DAY_PATTERNS) {
          if (rx.test(part)) {
            if (!days.includes(dow)) days.push(dow);
          }
          rx.lastIndex = 0;
        }
        const effectiveDays = days.length > 0 ? days : lastDays;
        if (days.length > 0) lastDays = days;

        const rangeMatches = [...part.matchAll(/(\d{1,2}:\d{2})\s*[–\-]\s*(\d{1,2}:\d{2})/g)];
        const extraNote = extractExtraNote(part);

        if (effectiveDays.length > 0 && rangeMatches.length > 0) {
          for (const d of effectiveDays) {
            for (const m of rangeMatches) {
              slots.push({
                dayOfWeek: d,
                startTime: normalizeTime(m[1]),
                endTime: normalizeTime(m[2]),
                person,
                extraNote,
              });
            }
          }
        } else if (effectiveDays.length > 0) {
          const single = part.match(/(\d{1,2}:\d{2})/);
          for (const d of effectiveDays) {
            slots.push({
              dayOfWeek: d,
              startTime: single ? normalizeTime(single[1]) : "",
              endTime: "",
              person,
              extraNote,
            });
          }
        }
      }
    }
  }

  slots.sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime));
  return slots;
}

function getIsoDow(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const jsDay = dt.getUTCDay(); // 0=Sun..6=Sat
  return jsDay === 0 ? 7 : jsDay; // 1=Mon..7=Sun
}

function addDays(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + delta));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function formatDayPill(dateStr: string): { dow: string; dayNum: string } {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const dow = new Intl.DateTimeFormat("it-IT", {
    weekday: "short",
    timeZone: "UTC",
  })
    .format(dt)
    .replace(".", "");
  return {
    dow: dow.charAt(0).toUpperCase() + dow.slice(1),
    dayNum: String(d),
  };
}

function formatFullDateIT(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const s = new Intl.DateTimeFormat("it-IT", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(dt);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export default function StudioDetailModal({
  studio,
  selectedDate,
  selectedTime,
  onClose,
  onJumpToMap,
}: StudioDetailModalProps) {
  const [viewDate, setViewDate] = useState<string>(selectedDate);

  useEffect(() => {
    setViewDate(selectedDate);
  }, [studio?.spaceId, selectedDate]);

  const quickDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(selectedDate, i)),
    [selectedDate]
  );

  const parsedSlots = useMemo(
    () => (studio ? parseOfficeHours(studio.officeHours, studio.category) : []),
    [studio]
  );

  const slotsForViewDate = useMemo(() => {
    if (isUniversityHoliday(viewDate)) return [];
    const dow = getIsoDow(viewDate);
    return parsedSlots.filter((s) => s.dayOfWeek === dow);
  }, [parsedSlots, viewDate]);

  const slotsForSelectedDate = useMemo(() => {
    if (isUniversityHoliday(selectedDate)) return [];
    const dow = getIsoDow(selectedDate);
    return parsedSlots.filter((s) => s.dayOfWeek === dow);
  }, [parsedSlots, selectedDate]);

  if (!studio) return null;

  const viewHoliday = getHolidayName(viewDate);

  const isViewingSelectedDate = viewDate === selectedDate;
  const activeSlotNow = slotsForSelectedDate.find(
    (s) => s.startTime && s.endTime && selectedTime >= s.startTime && selectedTime < s.endTime
  );
  const hasToday = slotsForSelectedDate.length > 0;
  const isAppointmentOnly = parsedSlots.length === 0;

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-end sm:items-center justify-center bg-slate-950/65 md:bg-slate-950/55 md:backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl glass-modal"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="sticky top-0 z-10 p-5 pb-4 pt-3 sm:pt-5 bg-white/95 dark:bg-slate-900/95 md:bg-white/70 md:dark:bg-slate-900/70 md:backdrop-blur-md border-b border-slate-900/8 dark:border-white/10">
          <div className="sm:hidden mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
          <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
                Studio {studio.label}
              </h2>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${
                  activeSlotNow
                    ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                    : hasToday
                    ? "bg-indigo-100 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300"
                    : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                {activeSlotNow ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" /> Ricevimento attivo
                  </>
                ) : hasToday ? (
                  <>
                    <Clock className="w-3.5 h-3.5" /> Ricevimento oggi
                  </>
                ) : (
                  <>
                    <User className="w-3.5 h-3.5" /> Ricevimento
                  </>
                )}
              </span>
            </div>
            <div className="mt-1.5 flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
              <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200">
                <User className="w-3.5 h-3.5" />
                {studio.category}
              </span>
              <span>•</span>
              <span className="inline-flex items-center gap-1">
                <Building2 className="w-3.5 h-3.5" />
                {studio.buildingCode} · {studio.floorLabel}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-5">
          {/* Status / Weekly summary card */}
          <div
            className={`rounded-2xl p-4 border ${
              activeSlotNow
                ? "bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60"
                : "bg-indigo-50/70 dark:bg-indigo-950/25 border-indigo-200 dark:border-indigo-900/60"
            }`}
          >
            <div
              className={`text-xs font-bold uppercase tracking-wider mb-1 ${
                activeSlotNow
                  ? "text-emerald-700 dark:text-emerald-300"
                  : "text-indigo-700 dark:text-indigo-300"
              }`}
            >
              {activeSlotNow
                ? `RICEVIMENTO IN CORSO ALLE ${selectedTime}`
                : "ORARIO SETTIMANALE"}
            </div>
            <p className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
              {studio.officeHours}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              {studio.email && (
                <a
                  href={`mailto:${studio.email}`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/90 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-400 transition"
                >
                  <Mail className="w-3.5 h-3.5 text-indigo-500" />
                  {studio.email}
                </a>
              )}
              {onJumpToMap && (
                <button
                  type="button"
                  onClick={() => onJumpToMap(studio)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 transition cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  Mostra sulla mappa
                </button>
              )}
            </div>
          </div>

          {/* Multi-Day Selector (identical to RoomDetailModal) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Scegli giorno
              </span>
              <div className="flex items-center gap-1.5">
                {!isViewingSelectedDate && (
                  <button
                    type="button"
                    onClick={() => setViewDate(selectedDate)}
                    className="px-2 py-1 rounded-lg text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition cursor-pointer"
                  >
                    Torna al {formatDayPill(selectedDate).dow} {formatDayPill(selectedDate).dayNum}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setViewDate((d) => addDays(d, -1))}
                  aria-label="Giorno precedente"
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <div className="relative flex items-center">
                  <Calendar className="w-3 h-3 text-slate-400 absolute left-2 pointer-events-none" />
                  <input
                    type="date"
                    value={viewDate}
                    onChange={(e) => {
                      if (e.target.value) setViewDate(e.target.value);
                    }}
                    aria-label="Seleziona data"
                    className="pl-6 pr-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setViewDate((d) => addDays(d, 1))}
                  aria-label="Giorno successivo"
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {quickDays.map((dStr, idx) => {
                const { dow, dayNum } = formatDayPill(dStr);
                const active = dStr === viewDate;
                const hasSlot =
                  !isUniversityHoliday(dStr) &&
                  parsedSlots.some((s) => s.dayOfWeek === getIsoDow(dStr));
                return (
                  <button
                    key={dStr}
                    type="button"
                    onClick={() => setViewDate(dStr)}
                    className={`relative flex flex-col items-center py-1.5 px-1 rounded-xl border text-center transition cursor-pointer ${
                      active
                        ? "bg-indigo-600 border-indigo-600 text-white shadow-xs"
                        : "bg-slate-50 dark:bg-slate-800/60 border-slate-200/80 dark:border-slate-700/70 text-slate-700 dark:text-slate-300 hover:border-indigo-400"
                    }`}
                  >
                    <span
                      className={`text-[10px] font-semibold uppercase ${
                        active ? "text-indigo-100" : "text-slate-400 dark:text-slate-400"
                      }`}
                    >
                      {idx === 0 ? "Oggi" : dow}
                    </span>
                    <span className="text-xs font-extrabold mt-0.5">{dayNum}</span>
                    {hasSlot && (
                      <span
                        className={`mt-0.5 h-1.5 w-1.5 rounded-full ${
                          active ? "bg-white" : "bg-indigo-500"
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Day Schedule */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {formatFullDateIT(viewDate)} ({slotsForViewDate.length})
              </h3>
            </div>

            {viewHoliday ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-5 text-center rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-dashed border-slate-200 dark:border-slate-700">
                Nessun ricevimento ({viewHoliday}).
              </p>
            ) : isAppointmentOnly ? (
              <div className="rounded-xl p-3 bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70">
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Ricevimento su appuntamento
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {studio.officeHours}
                </p>
              </div>
            ) : slotsForViewDate.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-5 text-center rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-dashed border-slate-200 dark:border-slate-700">
                Nessun ricevimento programmato per {formatFullDateIT(viewDate).toLowerCase()}.
              </p>
            ) : (
              <div className="space-y-2.5">
                {slotsForViewDate.map((slot, idx) => (
                  <div
                    key={`${slot.dayOfWeek}-${slot.startTime}-${idx}`}
                    className="rounded-xl p-3 border bg-slate-50 dark:bg-slate-800/50 border-slate-200/80 dark:border-slate-700/70"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                      <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400">
                        <Clock className="w-3.5 h-3.5" />
                        {slot.endTime ? `${slot.startTime} – ${slot.endTime}` : slot.startTime || "Su appuntamento"}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Studio {studio.label}
                      </span>
                    </div>
                    <p className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-1">
                      Ricevimento · {slot.person ?? studio.category}
                    </p>
                    {slot.extraNote && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                        {slot.extraNote}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
