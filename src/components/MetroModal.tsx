"use client";

import { useState, useMemo } from "react";
import { X, ArrowRight, Clock, TrainFront } from "lucide-react";

interface MetroModalProps {
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  onClose: () => void;
}

type Direction = "msa_to_soccavo" | "soccavo_to_msa";

// Official EAV Linea 7 timetable (Mon–Fri, every 24 min, 3 min travel time)
// Source: https://www.eavsrl.it/download/orario-ferrovia-linea-7-soccavo-monte-s-angelo/?wpdmdl=37112
const DEPARTURES_MSA_TO_SOCCAVO = [
  "07:34", "07:58", "08:22", "08:46", "09:10", "09:34", "09:58",
  "10:22", "10:46", "11:10", "11:34", "11:58", "12:22", "12:46",
  "13:10", "13:34", "13:58", "14:22", "14:46", "15:10", "15:34",
  "15:58", "16:22", "16:46", "17:10", "17:34", "17:58", "18:22",
  "18:46", "19:10", "19:34",
];

const DEPARTURES_SOCCAVO_TO_MSA = [
  "07:26", "07:50", "08:14", "08:38", "09:02", "09:26", "09:50",
  "10:14", "10:38", "11:02", "11:26", "11:50", "12:14", "12:38",
  "13:02", "13:26", "13:50", "14:14", "14:38", "15:02", "15:26",
  "15:50", "16:14", "16:38", "17:02", "17:26", "17:50", "18:14",
  "18:38", "19:02", "19:26",
];

function toMin(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function addMinutes(hhmm: string, mins: number): string {
  const total = toMin(hhmm) + mins;
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function isWeekday(dateStr: string): boolean {
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3) return true;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  const day = d.getDay(); // 0=Sun, 6=Sat
  return day >= 1 && day <= 5;
}

function formatWait(diffMin: number): string {
  if (diffMin <= 0) return "In partenza";
  if (diffMin < 60) return `tra ${diffMin} min`;
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  return m > 0 ? `tra ${h}h ${m}m` : `tra ${h}h`;
}

export default function MetroModal({ date, time, onClose }: MetroModalProps) {
  const [direction, setDirection] = useState<Direction>("msa_to_soccavo");
  const [showAll, setShowAll] = useState<boolean>(false);

  const weekday = useMemo(() => isWeekday(date), [date]);
  const nowMin = useMemo(() => toMin(time), [time]);
  const departures =
    direction === "msa_to_soccavo" ? DEPARTURES_MSA_TO_SOCCAVO : DEPARTURES_SOCCAVO_TO_MSA;

  const upcoming = useMemo(() => {
    if (!weekday) return [];
    return departures
      .map((dep) => ({
        dep,
        arr: addMinutes(dep, 3),
        diff: toMin(dep) - nowMin,
      }))
      .filter((t) => t.diff >= 0);
  }, [departures, nowMin, weekday]);

  const nextTrain = upcoming[0] ?? null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 pt-3 sm:pt-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="sm:hidden mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
          <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="h-9 w-9 rounded-xl bg-rose-600 text-white font-black text-base flex items-center justify-center shrink-0">
              M
            </span>
            <div>
              <h2 className="text-base md:text-lg font-extrabold text-slate-900 dark:text-white leading-tight">
                Metro Linea 7 · Monte Sant&apos;Angelo
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
          </div>
        </div>

        <div className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-4">
          {/* Direction Switcher */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setDirection("msa_to_soccavo")}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs md:text-sm font-bold transition cursor-pointer ${
                direction === "msa_to_soccavo"
                  ? "bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              MSA <ArrowRight className="w-3.5 h-3.5" /> Soccavo
            </button>
            <button
              type="button"
              onClick={() => setDirection("soccavo_to_msa")}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs md:text-sm font-bold transition cursor-pointer ${
                direction === "soccavo_to_msa"
                  ? "bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              Soccavo <ArrowRight className="w-3.5 h-3.5" /> MSA
            </button>
          </div>

          {/* Next Train Hero */}
          {nextTrain ? (
            <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-900/60 p-4 flex items-center justify-between gap-3">
              <div>
                <div className="text-[11px] md:text-xs font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
                  Prossimo treno
                </div>
                <div className="mt-1 flex items-baseline gap-2.5">
                  <span className="text-3xl font-black text-slate-900 dark:text-white tabular-nums">
                    {nextTrain.dep}
                  </span>
                  <span className="text-xs md:text-sm font-semibold text-slate-500 dark:text-slate-400">
                    → arrivo {nextTrain.arr}
                  </span>
                </div>
              </div>
              <span className="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs md:text-sm font-extrabold shrink-0">
                {formatWait(nextTrain.diff)}
              </span>
            </div>
          ) : (
            <div className="rounded-2xl bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-4 space-y-1">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-100">
                <TrainFront className="w-4 h-4 text-rose-500" />
                {weekday ? "Servizio terminato per oggi" : "Nessun treno nel weekend"}
              </div>
              <p className="text-xs md:text-sm text-slate-600 dark:text-slate-400">
                Prima corsa feriale: <span className="font-bold text-slate-900 dark:text-white">{departures[0]}</span> · Ultima: <span className="font-bold text-slate-900 dark:text-white">{departures[departures.length - 1]}</span>
              </p>
            </div>
          )}

          {/* Upcoming Departures */}
          {upcoming.length > 1 && (
            <div className="space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Partenze successive
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {upcoming.slice(1, 5).map((t) => (
                  <div
                    key={t.dep}
                    className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3 py-2 text-center"
                  >
                    <div className="text-sm font-extrabold text-slate-900 dark:text-white tabular-nums">
                      {t.dep}
                    </div>
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {formatWait(t.diff)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Toggle Full Daily Timetable */}
          <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs md:text-sm font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              <Clock className="w-3.5 h-3.5" />
              {showAll ? "Nascondi orario completo" : `Mostra tutte le ${departures.length} corse`}
            </button>

            {showAll && (
              <div className="mt-3 max-h-44 overflow-y-auto grid grid-cols-4 sm:grid-cols-6 gap-1.5 pr-1">
                {departures.map((dep) => {
                  const isPast = weekday && toMin(dep) < nowMin;
                  const isNext = nextTrain?.dep === dep;
                  return (
                    <span
                      key={dep}
                      className={`px-2 py-1 rounded-lg text-center text-xs font-bold tabular-nums ${
                        isNext
                          ? "bg-rose-600 text-white"
                          : isPast
                          ? "bg-slate-100 dark:bg-slate-800/50 text-slate-400 dark:text-slate-500"
                          : "bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200"
                      }`}
                    >
                      {dep}
                    </span>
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
