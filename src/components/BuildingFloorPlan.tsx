"use client";

import { useState, useEffect } from "react";
import type { BuildingPolygon, FloorSpaceShape, FloorZone, NonAulaKind, RoomStatus } from "@/lib/types";
import { Layers, Map as MapIcon, LayoutGrid, Info } from "lucide-react";

const ZONE_STYLES: Record<
  FloorZone["color"],
  { bg: string; border: string; pillBg: string; pillText: string }
> = {
  emerald: {
    bg: "fill-emerald-500/[0.06] dark:fill-emerald-400/[0.07]",
    border: "stroke-emerald-500/70 dark:stroke-emerald-400/65",
    pillBg: "fill-emerald-600 dark:fill-emerald-500",
    pillText: "fill-white",
  },
  fuchsia: {
    bg: "fill-fuchsia-500/[0.06] dark:fill-fuchsia-400/[0.07]",
    border: "stroke-fuchsia-500/70 dark:stroke-fuchsia-400/65",
    pillBg: "fill-fuchsia-600 dark:fill-fuchsia-500",
    pillText: "fill-white",
  },
  sky: {
    bg: "fill-sky-500/[0.06] dark:fill-sky-400/[0.07]",
    border: "stroke-sky-500/70 dark:stroke-sky-400/65",
    pillBg: "fill-sky-600 dark:fill-sky-500",
    pillText: "fill-white",
  },
  amber: {
    bg: "fill-amber-500/[0.07] dark:fill-amber-400/[0.08]",
    border: "stroke-amber-500/75 dark:stroke-amber-400/70",
    pillBg: "fill-amber-600 dark:fill-amber-500",
    pillText: "fill-white",
  },
};

interface BuildingFloorPlanProps {
  building: BuildingPolygon;
  rooms: RoomStatus[];
  selectedRoomId: string | null;
  onSelectRoom: (room: RoomStatus) => void;
}

const SPACE_STYLES: Record<NonAulaKind, { shape: string; text: string }> = {
  office: {
    shape: "fill-slate-200/80 dark:fill-slate-800/80 stroke-slate-400/70 dark:stroke-slate-600 hover:fill-slate-300/80",
    text: "fill-slate-700 dark:fill-slate-300",
  },
  library: {
    shape: "fill-teal-500/15 dark:fill-teal-500/20 stroke-teal-500/70 hover:fill-teal-500/25",
    text: "fill-teal-800 dark:fill-teal-200",
  },
  study: {
    shape: "fill-amber-400/20 dark:fill-amber-500/20 stroke-amber-500/75 hover:fill-amber-400/30",
    text: "fill-amber-900 dark:fill-amber-200",
  },
  bar: {
    shape: "fill-sky-500/20 dark:fill-sky-500/25 stroke-sky-500/80 hover:fill-sky-500/30",
    text: "fill-sky-900 dark:fill-sky-200",
  },
  secretary: {
    shape: "fill-fuchsia-500/15 dark:fill-fuchsia-500/20 stroke-fuchsia-500/70 hover:fill-fuchsia-500/25",
    text: "fill-fuchsia-900 dark:fill-fuchsia-200",
  },
  lab: {
    shape: "fill-cyan-500/15 dark:fill-cyan-500/20 stroke-cyan-500/70 hover:fill-cyan-500/25",
    text: "fill-cyan-900 dark:fill-cyan-200",
  },
  archive: {
    shape: "fill-blue-500/15 dark:fill-blue-500/20 stroke-blue-500/60 hover:fill-blue-500/25",
    text: "fill-blue-900 dark:fill-blue-200",
  },
  meeting: {
    shape: "fill-violet-500/15 dark:fill-violet-500/20 stroke-violet-500/70 hover:fill-violet-500/25",
    text: "fill-violet-900 dark:fill-violet-200",
  },
  wc: {
    shape: "fill-red-500/15 dark:fill-red-500/20 stroke-red-400/70",
    text: "fill-red-800 dark:fill-red-300",
  },
  service: {
    shape: "fill-zinc-200/70 dark:fill-zinc-800/70 stroke-zinc-400/60 dark:stroke-zinc-600",
    text: "fill-zinc-700 dark:fill-zinc-300",
  },
};

export default function BuildingFloorPlan({
  building,
  rooms,
  selectedRoomId,
  onSelectRoom,
}: BuildingFloorPlanProps) {
  const getInitialFloorId = () =>
    building.floors.find((f) => f.defaultFloor)?.id ?? building.floors[0]?.id ?? "";

  const [activeFloorId, setActiveFloorId] = useState<string>(getInitialFloorId);
  const [viewMode, setViewMode] = useState<"schema" | "cad">("schema");
  const [selectedSpace, setSelectedSpace] = useState<FloorSpaceShape | null>(null);
  const [highlightMode, setHighlightMode] = useState<"none" | "wc" | "stairs">("none");

  useEffect(() => {
    setActiveFloorId(
      building.floors.find((f) => f.defaultFloor)?.id ?? building.floors[0]?.id ?? ""
    );
    setSelectedSpace(null);
  }, [building.id, building.floors]);

  const floor = building.floors.find((f) => f.id === activeFloorId) ?? building.floors[0];
  const roomMap = new Map(rooms.map((r) => [r.id, r]));

  if (!floor) return null;

  const isWcSpace = (sp: FloorSpaceShape) =>
    sp.kind === "wc" && /\bwc\b/i.test(sp.label);
  const isStairsSpace = (sp: FloorSpaceShape) =>
    /\b(scal|asc\.?|scalinata|scalone|rampe)\b/i.test(sp.label);

  const wcCountOnFloor = (floor.spaces ?? []).filter(isWcSpace).length;
  const nearestWcFloor =
    wcCountOnFloor === 0
      ? building.floors
          .filter((f) => (f.spaces ?? []).some(isWcSpace))
          .sort((a, b) => Math.abs(a.level - floor.level) - Math.abs(b.level - floor.level))[0] ?? null
      : null;

  const floorRooms = floor.rooms
    .map((shape) => roomMap.get(shape.roomId))
    .filter((r): r is RoomStatus => Boolean(r));

  const floorOccupied = floorRooms.filter((r) => r.status === "occupied").length;
  const floorFree = floorRooms.length - floorOccupied;
  const floorAuleTotal = floor.totalAule ?? floorRooms.length;
  const floorStanzeTotal = floor.totalSpaces ?? (floorAuleTotal + (floor.spaces?.length ?? 0));

  const [, , vbW, vbH] = floor.viewBox.split(" ").map(Number);

  return (
    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
      {/* Header & Controls */}
      <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div>
            <div className="flex items-center gap-2">
              <span
                className="inline-block h-3 w-3 rounded-full"
                style={{ backgroundColor: building.color }}
              />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {building.name}
              </h3>
            </div>
            {/* Exact requested stats header */}
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold">
              <span className="text-slate-700 dark:text-slate-200">
                {floorStanzeTotal} stanze di cui {floorAuleTotal} aule
              </span>
              <span className="text-slate-300 dark:text-slate-600">—</span>
              <span className="text-rose-600 dark:text-rose-400">
                {floorOccupied} occupate
              </span>
              <span className="text-slate-300 dark:text-slate-600">—</span>
              <span className="text-emerald-600 dark:text-emerald-400">
                {floorFree} libere
              </span>
            </div>
          </div>

          {/* Mode & Quick Finder Controls */}
          <div className="flex items-center gap-2 flex-wrap self-start sm:self-auto">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
              <button
                type="button"
                onClick={() => {
                  setViewMode("schema");
                  setHighlightMode((m) => (m === "wc" ? "none" : "wc"));
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                  highlightMode === "wc"
                    ? "bg-rose-600 text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                WC
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewMode("schema");
                  setHighlightMode((m) => (m === "stairs" ? "none" : "stairs"));
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                  highlightMode === "stairs"
                    ? "bg-amber-600 text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                Scale
              </button>
            </div>

            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setViewMode("schema")}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                  viewMode === "schema"
                    ? "bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                Vista SVG
              </button>
              <button
                type="button"
                onClick={() => setViewMode("cad")}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                  viewMode === "cad"
                    ? "bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                <MapIcon className="w-3.5 h-3.5" />
                Planimetria CAD
              </button>
            </div>
          </div>
        </div>

        {/* Floor Tabs */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <Layers className="w-4 h-4 text-slate-400 mr-1 hidden sm:block" />
          {building.floors.map((f) => {
            const active = f.id === floor.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setActiveFloorId(f.id);
                  setSelectedSpace(null);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                  active
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        {/* Compact Sector Legend (Ed. 5b, 7, 8, 10) */}
        {building.id === "ed5b" && (
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white font-black text-[10px]">Mb</span>
              Ala Ovest · CH1–CH2 · Lab
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="px-1.5 py-0.5 rounded bg-sky-600 text-white font-black text-[10px]">P</span>
              Ala Est · COB1–COB2 · 6 Torri
            </span>
          </div>
        )}

        {building.id === "ed7" && (
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white font-black text-[10px]">D</span>
              Ovest · Uffici &amp; Ricerca
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="px-1.5 py-0.5 rounded bg-fuchsia-600 text-white font-black text-[10px]">F</span>
              Est · BIO1–7 · Serra
            </span>
          </div>
        )}

        {building.id === "ed8" && (
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="px-1.5 py-0.5 rounded bg-amber-600 text-white font-black text-[10px]">8A</span>
              Sinistra · T1–T10
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="px-1.5 py-0.5 rounded bg-sky-600 text-white font-black text-[10px]">8B</span>
              Destra · G1–G7 · LG3–5 · H1–H6
            </span>
          </div>
        )}

        {building.id === "ed10" && (
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white font-black text-[10px]">L1</span>
              Torre Ovest · Bar · GEO 5–8
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="px-1.5 py-0.5 rounded bg-amber-600 text-white font-black text-[10px]">L2</span>
              Centro (solo P0) · GEO 1–3
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="px-1.5 py-0.5 rounded bg-sky-600 text-white font-black text-[10px]">L3</span>
              Torre Est · GEO 4, 9–11
            </span>
          </div>
        )}
      </div>

      {/* VIEW 1: Interactive Vector SVG Floorplan */}
      {viewMode === "schema" && (
        <div className="p-4 sm:p-6 bg-slate-50/70 dark:bg-slate-950/60 overflow-x-auto space-y-3">
          {highlightMode === "wc" && wcCountOnFloor === 0 && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-3.5 py-2 text-xs text-rose-800 dark:text-rose-200 font-semibold">
              <span>Nessun WC su {floor.label}</span>
              {nearestWcFloor && (
                <button
                  type="button"
                  onClick={() => setActiveFloorId(nearestWcFloor.id)}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-bold hover:bg-rose-700 transition cursor-pointer"
                >
                  WC al {nearestWcFloor.label} →
                </button>
              )}
            </div>
          )}
          <svg
            viewBox={floor.viewBox}
            className="w-full min-w-[660px] h-auto select-none"
            role="img"
            aria-label={`Piantina SVG ${building.name} - ${floor.label}`}
          >
            {/* Outer architectural shell */}
            {floor.shellPath ? (
              <path
                d={floor.shellPath}
                className="fill-white dark:fill-slate-900 stroke-slate-300 dark:stroke-slate-700"
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
            ) : (
              <rect
                x="6"
                y="6"
                width={(vbW || 640) - 12}
                height={(vbH || 260) - 12}
                rx="16"
                className="fill-white dark:fill-slate-900 stroke-slate-200 dark:stroke-slate-700"
                strokeWidth="2"
              />
            )}

            {/* Colored Sector Zones (e.g. Fisica Settore M, N, G, H) */}
            {floor.zones?.map((z) => {
              const zs = ZONE_STYLES[z.color] ?? ZONE_STYLES.sky;
              const pillText = z.sublabel ? `${z.label} · ${z.sublabel}` : z.label;
              const pillW = Math.min(z.w - 16, Math.max(96, pillText.length * 6.4 + 20));
              return (
                <g key={z.id} className="pointer-events-none">
                  <rect
                    x={z.x}
                    y={z.y}
                    width={z.w}
                    height={z.h}
                    rx="12"
                    className={`${zs.bg} ${zs.border}`}
                    strokeWidth="1.8"
                    strokeDasharray="6 4"
                  />
                  <rect
                    x={z.x + 10}
                    y={z.y - 10}
                    width={pillW}
                    height="20"
                    rx="10"
                    className={zs.pillBg}
                  />
                  <text
                    x={z.x + 10 + pillW / 2}
                    y={z.y + 3.5}
                    textAnchor="middle"
                    className={`${zs.pillText} text-[9.5px] font-extrabold tracking-wide`}
                  >
                    {pillText}
                  </text>
                </g>
              );
            })}

            {/* Corridors / Common areas */}
            {floor.corridors.map((c, idx) => (
              <g key={idx}>
                {c.path ? (
                  <path
                    d={c.path}
                    className="fill-orange-400/15 dark:fill-orange-500/15 stroke-orange-400/40 dark:stroke-orange-500/30"
                    strokeWidth="1.2"
                  />
                ) : (
                  <rect
                    x={c.x}
                    y={c.y}
                    width={c.w}
                    height={c.h}
                    rx="8"
                    className="fill-slate-100 dark:fill-slate-800/80 stroke-slate-200 dark:stroke-slate-700"
                    strokeDasharray="4 4"
                    strokeWidth="1"
                  />
                )}
                {c.label && (
                  <text
                    x={c.labelX ?? (c.x ?? 0) + (c.w ?? 0) / 2}
                    y={c.labelY ?? (c.y ?? 0) + (c.h ?? 0) / 2 + 4}
                    textAnchor="middle"
                    className="fill-slate-500 dark:fill-slate-400 text-[10px] font-semibold pointer-events-none"
                  >
                    {c.label}
                  </text>
                )}
              </g>
            ))}

            {/* Non-classroom architectural spaces (Uffici, Biblioteche, Bar, Segreterie, WC, etc.) */}
            {floor.spaces?.map((sp) => {
              const st = SPACE_STYLES[sp.kind] ?? SPACE_STYLES.service;
              const cx = sp.labelX ?? (sp.x ?? 0) + (sp.w ?? 0) / 2;
              const cy = sp.labelY ?? (sp.y ?? 0) + (sp.h ?? 0) / 2;
              const isSel = selectedSpace?.id === sp.id;
              const isTower =
                sp.badge === "tower" ||
                (!sp.path && /\btorr[ei]\b/i.test(sp.label));
              const isPi = sp.badge === "pi";
              const isHbar = sp.badge === "hbar";

              // Custom chamfered architectural tower polygon when isTower && rect coords
              const x = sp.x ?? 0;
              const y = sp.y ?? 0;
              const w = sp.w ?? 0;
              const h = sp.h ?? 0;
              const cut = Math.min(12, w * 0.14, h * 0.14);
              const towerPath =
                isTower && !sp.path && w > 0 && h > 0
                  ? `M ${x + cut} ${y} L ${x + w - cut} ${y} L ${x + w} ${y + cut} L ${x + w} ${y + h - cut} L ${x + w - cut} ${y + h} L ${x + cut} ${y + h} L ${x} ${y + h - cut} L ${x} ${y + cut} Z`
                  : null;

              const isWcMatch = highlightMode === "wc" && isWcSpace(sp);
              const isStairsMatch = highlightMode === "stairs" && isStairsSpace(sp);
              const isHighlighted = isWcMatch || isStairsMatch;
              const isDimmed = highlightMode !== "none" && !isHighlighted;

              return (
                <g
                  key={sp.id}
                  onClick={() => setSelectedSpace(isSel ? null : sp)}
                  className={`cursor-pointer transition-opacity ${
                    isDimmed ? "opacity-25" : "opacity-100"
                  }`}
                >
                  {isHighlighted && !sp.path && (
                    <rect
                      x={x - 3}
                      y={y - 3}
                      width={w + 6}
                      height={h + 6}
                      rx="10"
                      className={
                        isWcMatch
                          ? "fill-rose-500/20 stroke-rose-500 animate-pulse pointer-events-none"
                          : "fill-amber-500/20 stroke-amber-500 animate-pulse pointer-events-none"
                      }
                      strokeWidth="2.5"
                    />
                  )}
                  {sp.path ? (
                    <path
                      d={sp.path}
                      className={st.shape}
                      strokeWidth={isSel ? 2.5 : 1.4}
                    />
                  ) : towerPath ? (
                    <>
                      {/* Outer chamfered tower shell */}
                      <path
                        d={towerPath}
                        className="fill-indigo-500/15 dark:fill-indigo-400/20 stroke-indigo-500/80 dark:stroke-indigo-400/80 hover:fill-indigo-500/25"
                        strokeWidth={isSel ? 2.6 : 1.7}
                      />
                      {/* Inner stepped elevation frame */}
                      {w > 34 && h > 34 && (
                        <rect
                          x={x + 6}
                          y={y + 6}
                          width={w - 12}
                          height={h - 12}
                          rx="4"
                          className="fill-none stroke-indigo-400/35 dark:stroke-indigo-300/30 pointer-events-none"
                          strokeWidth="1"
                          strokeDasharray="3 2"
                        />
                      )}
                      {/* Mini architectural spire/tower emblem at top center */}
                      <g
                        transform={`translate(${cx}, ${y - 2})`}
                        className="pointer-events-none"
                      >
                        <circle
                          r="10"
                          className="fill-indigo-600 dark:fill-indigo-500 stroke-white dark:stroke-slate-900"
                          strokeWidth="1.5"
                        />
                        <path
                          d="M -4 4 L -4 -2 L -2 -2 L -2 -4 L 0 -6 L 2 -4 L 2 -2 L 4 -2 L 4 4 Z"
                          className="fill-white"
                        />
                      </g>
                    </>
                  ) : (
                    <rect
                      x={sp.x}
                      y={sp.y}
                      width={sp.w}
                      height={sp.h}
                      rx="7"
                      className={st.shape}
                      strokeWidth={isSel ? 2.5 : 1.4}
                    />
                  )}

                  {/* Floating Pi (π) or Planck h-bar (ħ) emblem above the room */}
                  {(isPi || isHbar) && (
                    <g
                      transform={`translate(${cx}, ${y - 1})`}
                      className="pointer-events-none"
                    >
                      <circle
                        r="12"
                        className={
                          isPi
                            ? "fill-violet-600 dark:fill-violet-500 stroke-white dark:stroke-slate-900"
                            : "fill-amber-600 dark:fill-amber-500 stroke-white dark:stroke-slate-900"
                        }
                        strokeWidth="1.8"
                      />
                      <text
                        x="0"
                        y="4.5"
                        textAnchor="middle"
                        className="fill-white text-[14px] font-black"
                        style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
                      >
                        {isPi ? "π" : "ħ"}
                      </text>
                    </g>
                  )}

                  <text
                    x={cx}
                    y={cy + (isPi || isHbar || isTower ? 6 : 3)}
                    textAnchor="middle"
                    className={`${
                      isTower
                        ? "fill-indigo-900 dark:fill-indigo-200"
                        : st.text
                    } text-[9.5px] font-bold pointer-events-none`}
                  >
                    {sp.label}
                  </text>
                </g>
              );
            })}

            {/* Landmarks (Scale / Ingressi) */}
            {floor.landmarks?.map((lm, idx) => {
              const isStairs = lm.kind === "stairs";
              const isStairsHi = highlightMode === "stairs" && isStairs;
              const isDimmed = highlightMode !== "none" && !isStairsHi;
              if (isStairs) {
                return (
                  <g
                    key={idx}
                    transform={`translate(${lm.x}, ${lm.y})`}
                    className={`pointer-events-none transition-opacity ${
                      isDimmed ? "opacity-20" : "opacity-100"
                    }`}
                  >
                    {isStairsHi && (
                      <circle
                        r="16"
                        className="fill-amber-500/25 stroke-amber-500 animate-pulse"
                        strokeWidth="2"
                      />
                    )}
                    <circle
                      r="11"
                      className={
                        isStairsHi
                          ? "fill-amber-600 stroke-white dark:stroke-slate-900"
                          : "fill-amber-100/95 dark:fill-amber-950/85 stroke-amber-400/80 dark:stroke-amber-600/80"
                      }
                      strokeWidth={isStairsHi ? 1.8 : 1.2}
                    />
                    <path
                      d="M -5 5 L -5 2 L -2 2 L -2 -1 L 1 -1 L 1 -4 L 5 -4"
                      fill="none"
                      stroke="currentColor"
                      className={
                        isStairsHi
                          ? "text-white"
                          : "text-amber-800 dark:text-amber-300"
                      }
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                );
              }
              return (
                <g
                  key={idx}
                  className={isDimmed ? "opacity-20" : "opacity-100"}
                >
                  <rect
                    x={lm.x - 46}
                    y={lm.y - 11}
                    width="92"
                    height="21"
                    rx="10"
                    className="fill-amber-100 dark:fill-amber-900/50 stroke-amber-300 dark:stroke-amber-700"
                    strokeWidth="1"
                  />
                  <text
                    x={lm.x}
                    y={lm.y + 3}
                    textAnchor="middle"
                    className="fill-amber-900 dark:fill-amber-200 text-[9.5px] font-semibold"
                  >
                    {lm.label}
                  </text>
                </g>
              );
            })}

            {/* Interactive Classrooms (Aule) */}
            {floor.rooms.map((shape) => {
              const st = roomMap.get(shape.roomId);
              const isOccupied = st?.status === "occupied";
              const isSelected = shape.roomId === selectedRoomId;
              const isDimmed = highlightMode !== "none";
              const fillClass = isOccupied
                ? "fill-rose-500/20 dark:fill-rose-500/30 stroke-rose-500 hover:fill-rose-500/30"
                : "fill-emerald-500/20 dark:fill-emerald-500/25 stroke-emerald-500 hover:fill-emerald-500/30";
              const cx = shape.labelX ?? (shape.x ?? 0) + (shape.w ?? 0) / 2;
              const cy = shape.labelY ?? (shape.y ?? 0) + (shape.h ?? 0) / 2;

              return (
                <g
                  key={`${shape.roomId}-${shape.label}`}
                  onClick={() => {
                    setSelectedSpace(null);
                    if (st) onSelectRoom(st);
                  }}
                  className={`cursor-pointer transition-opacity ${
                    isDimmed ? "opacity-25" : "opacity-100"
                  }`}
                >
                  {shape.path ? (
                    <path
                      d={shape.path}
                      className={fillClass}
                      strokeWidth={isSelected ? 3 : 1.8}
                    />
                  ) : (
                    <rect
                      x={shape.x}
                      y={shape.y}
                      width={shape.w}
                      height={shape.h}
                      rx="9"
                      className={fillClass}
                      strokeWidth={isSelected ? 3 : 1.8}
                    />
                  )}
                  <text
                    x={cx}
                    y={cy + 4}
                    textAnchor="middle"
                    className="fill-slate-900 dark:fill-slate-100 text-[12px] font-extrabold pointer-events-none"
                  >
                    {shape.label}
                  </text>
                </g>
              );
            })}
          </svg>

          {/* Info strip when clicking a non-aula space */}
          {selectedSpace && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs">
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 text-indigo-500 shrink-0" />
                <span className="font-bold text-slate-900 dark:text-white">
                  {selectedSpace.label}
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  · {selectedSpace.category}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSpace(null)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 font-bold cursor-pointer"
              >
                Chiudi
              </button>
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: Official UNINA Architectural CAD Blueprint */}
      {viewMode === "cad" && (
        <div className="p-3 sm:p-5 bg-slate-50/70 dark:bg-slate-950/60 space-y-4">
          {floor.cadImages && floor.cadImages.length > 0 ? (
            <div
              className={`grid grid-cols-1 ${
                floor.cadImages.length > 1 ? "lg:grid-cols-2" : ""
              } gap-4`}
            >
              {floor.cadImages.map((img) => (
                <div
                  key={img.src}
                  className="rounded-xl overflow-hidden bg-white border border-slate-200 dark:border-slate-700 p-2 sm:p-3 space-y-2"
                >
                  <p className="text-xs font-bold text-slate-700 px-1">
                    {img.label}
                  </p>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}${img.src}`}
                    alt={`${building.name} - ${img.label}`}
                    className="w-full max-h-[520px] object-contain mx-auto"
                  />
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl overflow-hidden bg-white border border-slate-200 dark:border-slate-700 p-2 sm:p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/floorplans/${floor.id}.png`}
                alt={`Planimetria ufficiale UNINA ${building.name} - ${floor.label}`}
                className="w-full max-h-[520px] object-contain mx-auto"
              />
            </div>
          )}

          {floorRooms.length > 0 && (
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                Aule del piano
              </p>
              <div className="flex flex-wrap gap-2">
                {floorRooms.map((st) => {
                  const isOccupied = st.status === "occupied";
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => onSelectRoom(st)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        isOccupied
                          ? "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800 hover:bg-rose-100"
                          : "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 hover:bg-emerald-100"
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          isOccupied ? "bg-rose-500" : "bg-emerald-500"
                        }`}
                      />
                      <span>{st.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Footer Legend */}
      <div className="px-4 py-2.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        {viewMode === "schema" ? (
          <div className="flex items-center gap-3 flex-wrap">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              Aula libera
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
              Aula occupata
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-slate-300 dark:bg-slate-600" />
              Uffici / Altri locali
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-3 flex-wrap">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs bg-green-600/70" /> Aule
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs bg-orange-400" /> Corridoi
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs bg-blue-500" /> Bar/Ristoro
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs bg-red-500" /> WC
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
