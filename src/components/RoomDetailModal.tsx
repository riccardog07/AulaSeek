"use client";

import { useState, useEffect, useMemo } from "react";
import type { BuildingPolygon, LessonItem, RoomStatus } from "@/lib/types";
import { computeRoomLessonsForDate, type StaticSnapshot } from "@/lib/staticSchedule";
import {
  X,
  Star,
  Clock,
  Users,
  BookOpen,
  User,
  Building2,
  CheckCircle2,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Calendar,
} from "lucide-react";

interface RoomDetailModalProps {
  room: RoomStatus | null;
  snapshot: StaticSnapshot;
  buildingsConfig: BuildingPolygon[];
  isFavorite: boolean;
  onToggleFavorite: (roomId: string) => void;
  onClose: () => void;
  selectedDate: string;
  selectedTime: string;
}

function formatDuration(minutes: number | null): string {
  if (minutes === null) return "Libera per il resto della giornata";
  if (minutes < 60) return `Libera per altri ${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `Libera per ${h}h ${m}m` : `Libera per ${h}h`;
}

function addDays(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + delta));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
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

export default function RoomDetailModal({
  room,
  snapshot,
  buildingsConfig,
  isFavorite,
  onToggleFavorite,
  onClose,
  selectedDate,
  selectedTime,
}: RoomDetailModalProps) {
  const [viewDate, setViewDate] = useState<string>(selectedDate);

  // Reset viewed date whenever user opens a different room or changes main date
  useEffect(() => {
    setViewDate(selectedDate);
  }, [room?.id, selectedDate]);

  // 7 quick pills starting from selectedDate (selectedDate .. +6 days)
  const quickDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(selectedDate, i)),
    [selectedDate]
  );

  const displayedLessons: LessonItem[] = useMemo(() => {
    if (!room) return [];
    if (viewDate === selectedDate) return room.todayLessons;
    return computeRoomLessonsForDate(snapshot, buildingsConfig, room.id, viewDate);
  }, [room, viewDate, selectedDate, snapshot, buildingsConfig]);

  if (!room) return null;

  const isOccupied = room.status === "occupied";
  const isViewingSelectedDate = viewDate === selectedDate;
  const loadingDay = false;

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 p-5 pb-4 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
                {room.name}
              </h2>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${
                  isOccupied
                    ? "bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300"
                    : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                }`}
              >
                {isOccupied ? (
                  <>
                    <AlertCircle className="w-3.5 h-3.5" /> Occupata
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" /> Libera
                  </>
                )}
              </span>
            </div>
            <div className="mt-1.5 flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
              <span className="inline-flex items-center gap-1">
                <Building2 className="w-3.5 h-3.5" />
                {room.buildingCode} · {room.buildingName}
              </span>
              <span>•</span>
              <span>{room.floor}</span>
              {room.capacity > 0 && (
                <>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" />
                    {room.capacity} posti
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onToggleFavorite(room.id)}
              aria-label={isFavorite ? "Rimuovi dai preferiti" : "Aggiungi ai preferiti"}
              className={`p-2 rounded-xl border transition cursor-pointer ${
                isFavorite
                  ? "bg-amber-50 border-amber-300 text-amber-500 dark:bg-amber-950/40 dark:border-amber-700"
                  : "border-slate-200 dark:border-slate-700 text-slate-400 hover:text-amber-500"
              }`}
            >
              <Star className={`w-4 h-4 ${isFavorite ? "fill-amber-400" : ""}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Chiudi"
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5">
          {/* Status Card (for currently selected date & time) */}
          {isViewingSelectedDate &&
            (isOccupied && room.currentLesson ? (
              <div className="rounded-2xl p-4 bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60">
                <div className="flex items-center justify-between text-xs font-semibold text-rose-700 dark:text-rose-300 mb-1.5">
                  <span>LEZIONE IN CORSO ALLE {selectedTime}</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    {room.currentLesson.startTime} – {room.currentLesson.endTime}
                  </span>
                </div>
                <p className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                  {room.currentLesson.courseName}
                </p>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                  {room.currentLesson.teacher && (
                    <span className="inline-flex items-center gap-1">
                      <User className="w-3.5 h-3.5 text-rose-500" />
                      {room.currentLesson.teacher}
                    </span>
                  )}
                  {room.currentLesson.degreeProgram && (
                    <span className="inline-flex items-center gap-1">
                      <BookOpen className="w-3.5 h-3.5 text-rose-500" />
                      {room.currentLesson.degreeProgram}
                    </span>
                  )}
                  {room.currentLesson.department && (
                    <span className="px-2 py-0.5 rounded-md bg-white/80 dark:bg-slate-900/60 border border-rose-200/70 dark:border-rose-800/50 font-medium">
                      {room.currentLesson.department}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl p-4 bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60">
                <div className="text-sm font-bold text-emerald-800 dark:text-emerald-300">
                  {formatDuration(room.freeMinutes)}
                </div>
                {room.nextLesson ? (
                  <p className="text-xs text-emerald-700/90 dark:text-emerald-300/80 mt-1">
                    Prossima lezione alle <strong>{room.nextLesson.startTime}</strong>:{" "}
                    {room.nextLesson.courseName}
                  </p>
                ) : (
                  <p className="text-xs text-emerald-700/90 dark:text-emerald-300/80 mt-1">
                    Nessun&apos;altra lezione oggi.
                  </p>
                )}
              </div>
            ))}

          {/* Multi-Day Selector */}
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

            {/* 7-day quick pills */}
            <div className="grid grid-cols-7 gap-1.5">
              {quickDays.map((dStr, idx) => {
                const { dow, dayNum } = formatDayPill(dStr);
                const active = dStr === viewDate;
                return (
                  <button
                    key={dStr}
                    type="button"
                    onClick={() => setViewDate(dStr)}
                    className={`flex flex-col items-center py-1.5 px-1 rounded-xl border text-center transition cursor-pointer ${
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
                  </button>
                );
              })}
            </div>
          </div>

          {/* Full Day Schedule */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {formatFullDateIT(viewDate)} ({loadingDay ? "..." : displayedLessons.length})
              </h3>
            </div>

            {loadingDay ? (
              <div className="space-y-2.5 animate-pulse">
                <div className="h-16 rounded-xl bg-slate-100 dark:bg-slate-800/60" />
                <div className="h-16 rounded-xl bg-slate-100 dark:bg-slate-800/60" />
              </div>
            ) : displayedLessons.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-5 text-center rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-dashed border-slate-200 dark:border-slate-700">
                Nessuna lezione programmata in questa aula per {formatFullDateIT(viewDate).toLowerCase()}.
              </p>
            ) : (
              <div className="space-y-2.5">
                {displayedLessons.map((lesson) => {
                  const isCurrent =
                    isViewingSelectedDate && room.currentLesson?.id === lesson.id;
                  return (
                    <div
                      key={`${lesson.id}-${lesson.startTime}`}
                      className={`rounded-xl p-3 border transition ${
                        isCurrent
                          ? "bg-rose-50/60 dark:bg-rose-950/25 border-rose-300 dark:border-rose-800"
                          : "bg-slate-50 dark:bg-slate-800/50 border-slate-200/80 dark:border-slate-700/70"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                        <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400">
                          <Clock className="w-3.5 h-3.5" />
                          {lesson.startTime} – {lesson.endTime}
                        </span>
                        {lesson.department && (
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {lesson.department}
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-1">
                        {lesson.courseName}
                      </p>
                      {(lesson.teacher || lesson.degreeProgram) && (
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                          {[lesson.teacher, lesson.degreeProgram].filter(Boolean).join(" · ")}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
