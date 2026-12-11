"use client";

import { useState, useMemo } from "react";
import type { BuildingPolygon, BuildingSummary, OccupancyResponse, OccupancySlot } from "@/lib/types";
import { computeOccupancyStats, type StaticSnapshot } from "@/lib/staticSchedule";
import {
  Users,
  Flame,
  Clock,
  Building2,
  ArrowRight,
  CalendarDays,
  BarChart3,
} from "lucide-react";

interface OccupancyChartProps {
  date: string;
  time: string;
  buildings: BuildingSummary[];
  buildingsConfig: BuildingPolygon[];
  snapshot: StaticSnapshot;
  onSelectDate: (newDate: string) => void;
  onJumpToMapAtTime: (targetTime: string, buildingId?: string) => void;
}

function formatNum(n: number): string {
  return new Intl.NumberFormat("it-IT").format(n);
}

function formatDateHeader(dateStr: string): string {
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

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function getBarColor(pct: number, isPeak: boolean, isActive: boolean): string {
  if (isActive) return "#6366f1"; // indigo-500
  if (isPeak) return "#e11d48"; // rose-600
  if (pct >= 55) return "#f43f5e"; // rose-500
  if (pct >= 35) return "#f59e0b"; // amber-500
  if (pct >= 18) return "#3b82f6"; // blue-500
  return "#10b981"; // emerald-500
}

export default function OccupancyChart({
  date,
  time,
  buildings,
  buildingsConfig,
  snapshot,
  onSelectDate,
  onJumpToMapAtTime,
}: OccupancyChartProps) {
  const [buildingId, setBuildingId] = useState<string>("all");
  const [hoveredSlotTime, setHoveredSlotTime] = useState<string | null>(null);

  const data: OccupancyResponse = useMemo(
    () => computeOccupancyStats(snapshot, buildingsConfig, date, buildingId),
    [snapshot, buildingsConfig, date, buildingId]
  );
  const loading = false;

  // Find slot matching the currently selected time
  const currentTimeSlot: OccupancySlot | null = useMemo(() => {
    if (!data || data.slots.length === 0) return null;
    const nowMin = toMinutes(time);
    // Floor to nearest 30 min
    const floored = Math.floor(nowMin / 30) * 30;
    const exact = data.slots.find((s) => toMinutes(s.time) === floored);
    return exact ?? null;
  }, [data, time]);

  // Active inspected slot: hovered > currentTimeSlot > peakSlot > first slot
  const inspectedSlot: OccupancySlot | null = useMemo(() => {
    if (!data || data.slots.length === 0) return null;
    if (hoveredSlotTime) {
      const found = data.slots.find((s) => s.time === hoveredSlotTime);
      if (found) return found;
    }
    return currentTimeSlot ?? data.peakSlot ?? data.slots[0];
  }, [data, hoveredSlotTime, currentTimeSlot]);

  const maxSeatsInChart = useMemo(() => {
    if (!data) return 1000;
    const maxVal = Math.max(...data.slots.map((s) => s.occupiedSeats), 100);
    // Round up to nice step
    if (maxVal <= 500) return Math.ceil(maxVal / 100) * 100;
    if (maxVal <= 2000) return Math.ceil(maxVal / 250) * 250;
    return Math.ceil(maxVal / 500) * 500;
  }, [data]);

  const maxWeekSeats = useMemo(() => {
    if (!data || data.weekPeaks.length === 0) return 1;
    return Math.max(...data.weekPeaks.map((d) => d.peakSeats), 1);
  }, [data]);

  // Filter buildings that actually have rooms (>0)
  const activeBuildings = useMemo(
    () => buildings.filter((b) => b.totalRooms > 0),
    [buildings]
  );

  // SVG chart dimensions
  const chartW = 860;
  const chartH = 260;
  const padL = 54;
  const padR = 16;
  const padT = 22;
  const padB = 34;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(maxSeatsInChart * f));

  return (
    <div className="space-y-4">
      {/* Header & Building Filter */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-indigo-500" />
              Occupazione Aule
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {formatDateHeader(date)} · posti occupati
            </p>
          </div>
          {loading && (
            <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 animate-pulse">
              Calcolo occupazione...
            </span>
          )}
        </div>

        {/* Building Filter Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setBuildingId("all")}
            className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
              buildingId === "all"
                ? "bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white"
                : "bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-300"
            }`}
          >
            Tutto MSA
          </button>
          {activeBuildings.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setBuildingId(b.id)}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                buildingId === b.id
                  ? "bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white"
                  : "bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-300"
              }`}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: b.color }}
              />
              {b.code} · {b.shortName}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Cards */}
      {data && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Peak Card */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
              <span>Picco della giornata</span>
              <Flame className="w-4 h-4 text-rose-500" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-black text-slate-900 dark:text-white">
                {data.peakSlot ? formatNum(data.peakSlot.occupiedSeats) : "0"}
              </span>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                posti occupati
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-xs">
              <span className="font-bold text-rose-600 dark:text-rose-400">
                {data.peakSlot && data.peakSlot.occupiedSeats > 0
                  ? `Ore ${data.peakSlot.time}–${data.peakSlot.endTime}`
                  : "Nessuna lezione"}
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                {data.peakSlot
                  ? `${data.peakSlot.occupancyPct}% · ${data.peakSlot.occupiedRooms} aule`
                  : ""}
              </span>
            </div>
          </div>

          {/* Current / Selected Time Card */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
              <span>Occupazione alle {time}</span>
              <Clock className="w-4 h-4 text-indigo-500" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-black text-slate-900 dark:text-white">
                {currentTimeSlot ? formatNum(currentTimeSlot.occupiedSeats) : "0"}
              </span>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                posti occupati
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-xs">
              <span className="font-bold text-indigo-600 dark:text-indigo-400">
                {currentTimeSlot
                  ? `${currentTimeSlot.occupancyPct}% capienza`
                  : "Fuori fascia 08:00–20:00"}
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                {currentTimeSlot
                  ? `${currentTimeSlot.occupiedRooms}/${currentTimeSlot.totalRooms} aule`
                  : ""}
              </span>
            </div>
          </div>

          {/* Total Capacity Card */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
              <span>Capienza monitorata</span>
              <Users className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-black text-slate-900 dark:text-white">
                {formatNum(data.totalSeats)}
              </span>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                posti totali
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>{data.totalRooms} aule attive</span>
              <span>
                {buildingId === "all"
                  ? "Tutti gli edifici MSA"
                  : activeBuildings.find((b) => b.id === buildingId)?.code ?? buildingId}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Main Interactive Bar Chart */}
      {data && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-3">
          {/* Active Slot Inspector Strip */}
          {inspectedSlot && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800">
              <div className="flex items-center gap-3 flex-wrap text-xs">
                <span className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-extrabold">
                  {inspectedSlot.time} – {inspectedSlot.endTime}
                </span>
                <span className="font-extrabold text-slate-900 dark:text-white text-sm">
                  {formatNum(inspectedSlot.occupiedSeats)} posti occupati
                </span>
                <span className="text-slate-500 dark:text-slate-400 font-semibold">
                  ({inspectedSlot.occupancyPct}% di {formatNum(inspectedSlot.totalSeats)})
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  · <strong>{inspectedSlot.occupiedRooms}</strong>/{inspectedSlot.totalRooms} aule piene
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  onJumpToMapAtTime(
                    inspectedSlot.time,
                    buildingId === "all" ? undefined : buildingId
                  )
                }
                className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-xs font-bold transition cursor-pointer"
              >
                Mappa {inspectedSlot.time}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Responsive SVG Chart */}
          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              className="w-full min-w-[600px] h-auto select-none"
              role="img"
              aria-label="Grafico posti occupati per fascia oraria"
            >
              {/* Horizontal grid lines & Y labels */}
              {yTicks.map((val) => {
                const y = padT + plotH - (val / maxSeatsInChart) * plotH;
                return (
                  <g key={val}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={chartW - padR}
                      y2={y}
                      stroke="currentColor"
                      className="text-slate-200 dark:text-slate-800"
                      strokeDasharray={val === 0 ? undefined : "4 4"}
                      strokeWidth={1}
                    />
                    <text
                      x={padL - 8}
                      y={y + 4}
                      textAnchor="end"
                      className="fill-slate-400 dark:fill-slate-500 text-[10px] font-semibold"
                    >
                      {formatNum(val)}
                    </text>
                  </g>
                );
              })}

              {/* Bars */}
              {data.slots.map((slot, idx) => {
                const slotW = plotW / data.slots.length;
                const barW = Math.max(10, slotW - 8);
                const x = padL + idx * slotW + (slotW - barW) / 2;
                const barH =
                  maxSeatsInChart > 0
                    ? Math.max(
                        slot.occupiedSeats > 0 ? 4 : 0,
                        (slot.occupiedSeats / maxSeatsInChart) * plotH
                      )
                    : 0;
                const y = padT + plotH - barH;
                const isPeak =
                  data.peakSlot?.time === slot.time && slot.occupiedSeats > 0;
                const isActive = inspectedSlot?.time === slot.time;
                const isCurrentSlot = currentTimeSlot?.time === slot.time;
                const fill = getBarColor(slot.occupancyPct, isPeak, isActive);

                return (
                  <g
                    key={slot.time}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredSlotTime(slot.time)}
                    onClick={() => setHoveredSlotTime(slot.time)}
                  >
                    {/* Invisible full-height hover column */}
                    <rect
                      x={padL + idx * slotW}
                      y={padT}
                      width={slotW}
                      height={plotH + padB}
                      fill={isActive ? "rgba(99,102,241,0.08)" : "transparent"}
                      rx={6}
                    />

                    {/* Current-time marker */}
                    {isCurrentSlot && (
                      <line
                        x1={padL + idx * slotW + slotW / 2}
                        y1={padT - 6}
                        x2={padL + idx * slotW + slotW / 2}
                        y2={padT + plotH}
                        stroke="#6366f1"
                        strokeWidth={1.5}
                        strokeDasharray="3 3"
                      />
                    )}

                    {/* Bar */}
                    <rect
                      x={x}
                      y={y}
                      width={barW}
                      height={barH}
                      rx={5}
                      fill={fill}
                      opacity={isActive ? 1 : 0.88}
                      className="transition-all duration-150"
                    />

                    {/* Peak value label */}
                    {isPeak && (
                      <text
                        x={x + barW / 2}
                        y={Math.max(12, y - 6)}
                        textAnchor="middle"
                        className="fill-rose-600 dark:fill-rose-400 text-[10px] font-extrabold"
                      >
                        {formatNum(slot.occupiedSeats)}
                      </text>
                    )}

                    {/* X-axis labels every hour (:00) */}
                    {slot.time.endsWith(":00") && (
                      <text
                        x={x + barW / 2}
                        y={chartH - 12}
                        textAnchor="middle"
                        className={`text-[10px] font-bold ${
                          isActive
                            ? "fill-indigo-600 dark:fill-indigo-400"
                            : "fill-slate-500 dark:fill-slate-400"
                        }`}
                      >
                        {slot.time}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Legend */}
          <div className="flex items-center gap-3 flex-wrap pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> &lt;18%
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-blue-500" /> 18–35%
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" /> 35–55%
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-rose-600" /> Picco / &gt;55%
            </span>
          </div>
        </div>
      )}

      {/* Bottom Grid: Weekly Peaks + Building Breakdown */}
      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Weekly Comparison */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <CalendarDays className="w-4 h-4 text-indigo-500" />
                Picco settimanale (Lun – Sab)
              </h3>
            </div>
            <div className="space-y-2">
              {data.weekPeaks.map((d) => {
                const isSelected = d.date === date;
                const pctBar = Math.round((d.peakSeats / maxWeekSeats) * 100);
                return (
                  <button
                    key={d.date}
                    type="button"
                    onClick={() => onSelectDate(d.date)}
                    className={`w-full text-left p-2.5 rounded-xl border transition cursor-pointer ${
                      isSelected
                        ? "bg-indigo-50/70 dark:bg-indigo-950/35 border-indigo-400 dark:border-indigo-700"
                        : "bg-slate-50/70 dark:bg-slate-950/50 border-slate-200/70 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700"
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-bold text-slate-800 dark:text-slate-100">
                        {d.dayLabel} {d.dayNumber}
                        {isSelected && (
                          <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-indigo-600 text-white font-bold">
                            Selezionato
                          </span>
                        )}
                      </span>
                      <span className="font-bold text-slate-700 dark:text-slate-200">
                        {formatNum(d.peakSeats)} posti
                        {d.peakTime !== "—" && (
                          <span className="font-normal text-slate-500 dark:text-slate-400">
                            {" "}
                            · picco alle {d.peakTime}
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isSelected ? "bg-indigo-600" : "bg-rose-500/80"
                        }`}
                        style={{ width: `${Math.max(d.peakSeats > 0 ? 3 : 0, pctBar)}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Building Breakdown for Inspected Slot */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-indigo-500" />
                Posti occupati per edificio ({inspectedSlot?.time ?? time})
              </h3>
            </div>
            {!inspectedSlot || inspectedSlot.buildings.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                Nessun edificio con aule attive in questa selezione.
              </p>
            ) : (
              <div className="space-y-2.5">
                {inspectedSlot.buildings.map((b) => {
                  const pct =
                    b.totalSeats > 0
                      ? Math.round((b.occupiedSeats / b.totalSeats) * 100)
                      : 0;
                  return (
                    <div key={b.buildingId} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-2 font-bold text-slate-800 dark:text-slate-100">
                          <span
                            className="h-2.5 w-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: b.color }}
                          />
                          {b.code} · {b.shortName}
                        </span>
                        <span className="text-slate-600 dark:text-slate-300 font-semibold">
                          {formatNum(b.occupiedSeats)}/{formatNum(b.totalSeats)} posti{" "}
                          <span className="text-slate-400 font-normal">
                            ({b.occupiedRooms}/{b.totalRooms} aule)
                          </span>
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${Math.max(b.occupiedSeats > 0 ? 2 : 0, pct)}%`,
                            backgroundColor: b.color,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
