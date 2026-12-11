"use client";

import { useState, useEffect } from "react";
import {
  Map,
  Search,
  Eye,
  TrainFront,
  X,
  ChevronRight,
  ChevronLeft,
  ArrowRight,
  Clock,
} from "lucide-react";

interface OnboardingModalProps {
  onClose: () => void;
}

const TOTAL_STEPS = 4;

export default function OnboardingModal({ onClose }: OnboardingModalProps) {
  const [step, setStep] = useState(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") setStep((s) => Math.min(TOTAL_STEPS - 1, s + 1));
      if (e.key === "ArrowLeft") setStep((s) => Math.max(0, s - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const isLast = step === TOTAL_STEPS - 1;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 md:bg-slate-950/50 md:backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl glass-modal overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top close button only */}
        <div className="px-5 pt-4 flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi"
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full glass-pill text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Content */}
        <div className="px-6 pt-1 pb-6 text-center space-y-4">
          {step === 0 && (
            <>
              <div className="mx-auto h-14 w-14 rounded-2xl bg-gradient-to-br from-indigo-500 to-blue-600 text-white flex items-center justify-center shadow-lg">
                <Map className="w-7 h-7" />
              </div>
              <div className="space-y-2">
                <h2 className="text-lg md:text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                  Mappa &amp; Planimetrie
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Seleziona un edificio di Monte Sant&apos;Angelo per aprire la planimetria piano
                  per piano e vedere in tempo reale quali aule sono libere o occupate.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-left pt-1">
                <div className="rounded-2xl p-3 bg-emerald-500/12 border border-emerald-500/30">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-sm font-extrabold text-slate-900 dark:text-white">G3</span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">
                      Libera
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                    Ed. 8 · Piano 1
                  </p>
                </div>
                <div className="rounded-2xl p-3 bg-rose-500/12 border border-rose-500/30">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-sm font-extrabold text-slate-900 dark:text-white">T6</span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/20 text-rose-700 dark:text-rose-300">
                      Occupata
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                    Ed. 8 · Piano 2
                  </p>
                </div>
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <div className="mx-auto h-14 w-14 rounded-2xl bg-gradient-to-br from-violet-500 to-indigo-600 text-white flex items-center justify-center shadow-lg">
                <Search className="w-7 h-7" />
              </div>
              <div className="space-y-2">
                <h2 className="text-lg md:text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                  Corsi, aule e studi prof
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Cerca un corso per sapere quando sarà la prossima lezione, oppure un docente per
                  trovare studio e orario di ricevimento.
                </p>
              </div>
              <div className="space-y-2 text-left pt-1">
                <div className="rounded-2xl p-3 glass-pill">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                      Analisi Matematica I
                    </span>
                    <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                      Aula A1
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                    Prossima lezione: domani alle 09:00 (09:00–11:00)
                  </p>
                </div>
                <div className="rounded-2xl p-3 glass-pill">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                      Studio D17 · Ed. 3 · Piano 1
                    </span>
                    <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                      Ricevimento
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                    Martedì e Mercoledì 12:00–14:00
                  </p>
                </div>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div className="mx-auto h-14 w-14 rounded-2xl bg-gradient-to-br from-cyan-500 to-sky-600 text-white flex items-center justify-center shadow-lg">
                <Eye className="w-7 h-7" />
              </div>
              <div className="space-y-2">
                <h2 className="text-lg md:text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                  Foto del campus
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Attiva il pulsante Foto sulla mappa o in un edificio per aprire gli scatti reali
                  di corridoi, ingressi e punti di riferimento.
                </p>
              </div>
              <div className="rounded-2xl p-3 glass-pill flex items-center justify-between gap-3 text-left pt-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="h-8 w-8 rounded-full bg-cyan-500/20 border border-cyan-500/40 text-cyan-600 dark:text-cyan-300 flex items-center justify-center shrink-0">
                    <Eye className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                      Corridoio verso G3
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Scattata il 17 dic 2026, 15:55
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-xl bg-cyan-600 text-white text-[11px] font-bold shrink-0">
                  Foto (10)
                </span>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div className="mx-auto h-14 w-14 rounded-2xl bg-gradient-to-br from-rose-500 to-rose-700 text-white flex items-center justify-center shadow-lg">
                <TrainFront className="w-7 h-7" />
              </div>
              <div className="space-y-2">
                <h2 className="text-lg md:text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                  Metro Linea 7
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Tocca la stazione Metro sulla mappa del campus per vedere subito il prossimo treno
                  in partenza da Monte Sant&apos;Angelo o da Soccavo.
                </p>
              </div>
              <div className="rounded-2xl p-3 bg-rose-500/12 border border-rose-500/30 flex items-center justify-between gap-3 text-left">
                <div>
                  <p className="text-xs font-bold text-rose-700 dark:text-rose-300 inline-flex items-center gap-1">
                    MSA <ArrowRight className="w-3.5 h-3.5" /> Soccavo
                  </p>
                  <p className="text-lg font-black text-slate-900 dark:text-white leading-tight mt-0.5">
                    14:22
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-600 text-white text-xs font-bold">
                  <Clock className="w-3.5 h-3.5" />
                  tra 8 min
                </span>
              </div>
            </>
          )}
        </div>

        {/* Footer controls */}
        <div className="px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] border-t border-slate-900/8 dark:border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            {Array.from({ length: TOTAL_STEPS }).map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setStep(idx)}
                aria-label={`Vai allo step ${idx + 1}`}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  idx === step
                    ? "w-6 bg-indigo-600 dark:bg-indigo-400"
                    : "w-2 bg-slate-300 dark:bg-slate-600 hover:bg-slate-400"
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-2">
            {step > 0 ? (
              <button
                type="button"
                onClick={() => setStep((s) => s - 1)}
                className="min-h-[40px] px-3 py-2 rounded-xl glass-pill text-xs md:text-sm font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                Indietro
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] px-3 py-2 rounded-xl text-xs md:text-sm font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white transition cursor-pointer"
              >
                Salta
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (isLast) onClose();
                else setStep((s) => s + 1);
              }}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs md:text-sm font-bold inline-flex items-center gap-1 shadow-sm hover:opacity-90 transition cursor-pointer"
            >
              {isLast ? "Inizia" : "Avanti"}
              {!isLast && <ChevronRight className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
