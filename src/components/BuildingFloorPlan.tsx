"use client";

import { useState, useEffect, useRef, useMemo, memo } from "react";
import type { BuildingPolygon, FloorSpaceShape, FloorViewpoint, FloorZone, NonAulaKind, RoomStatus } from "@/lib/types";
import type { StudioDetailTarget } from "./StudioDetailModal";
import { clusterViewpoints, formatTakenAt } from "@/lib/viewpointClusters";
import { Layers, Map as MapIcon, LayoutGrid, Info, Eye, ChevronLeft, ChevronRight, X, Clock, Mail, Plus, Minus, RotateCcw } from "lucide-react";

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
  onSelectStudio?: (studio: StudioDetailTarget) => void;
  focusTarget?: { floorId: string; spaceId: string; nonce: number } | null;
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

function BuildingFloorPlan({
  building,
  rooms,
  selectedRoomId,
  onSelectRoom,
  onSelectStudio,
  focusTarget,
}: BuildingFloorPlanProps) {
  const initialFocusFloor = focusTarget
    ? building.floors.find((f) => f.id === focusTarget.floorId)
    : undefined;
  const initialFloorId =
    initialFocusFloor?.id ??
    building.floors.find((f) => f.defaultFloor)?.id ??
    building.floors[0]?.id ??
    "";
  const initialSelectedSpace =
    initialFocusFloor && focusTarget
      ? initialFocusFloor.spaces?.find((s) => s.id === focusTarget.spaceId) ?? null
      : null;

  const [activeFloorId, setActiveFloorId] = useState<string>(initialFloorId);
  const [viewMode, setViewMode] = useState<"schema" | "cad">("schema");
  const [selectedSpace, setSelectedSpace] = useState<FloorSpaceShape | null>(initialSelectedSpace);
  const [showViewpoints, setShowViewpoints] = useState<boolean>(false);
  const [lightbox, setLightbox] = useState<{ items: FloorViewpoint[]; index: number } | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
    rectW: number;
    rectH: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, origPanX: 0, origPanY: 0, rectW: 1, rectH: 1 });
  const rafRef = useRef<number | null>(null);

  const viewStateRef = useRef<{
    zoom: number;
    pan: { x: number; y: number };
    vbX0: number;
    vbY0: number;
    vbW: number;
    vbH: number;
  }>({
    zoom: 1,
    pan: { x: 0, y: 0 },
    vbX0: 0,
    vbY0: 0,
    vbW: 640,
    vbH: 260,
  });

  const writeViewBox = (px: number, py: number, z: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const { vbX0: x0, vbY0: y0, vbW: w, vbH: h } = viewStateRef.current;
    svg.setAttribute(
      "viewBox",
      `${(x0 + px).toFixed(1)} ${(y0 + py).toFixed(1)} ${(w / z).toFixed(1)} ${(h / z).toFixed(1)}`
    );
  };

  const scheduleViewBoxWrite = () => {
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const { pan: curPan, zoom: curZoom } = viewStateRef.current;
      writeViewBox(curPan.x, curPan.y, curZoom);
    });
  };

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [activeFloorId]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    let pinch: {
      startDist: number;
      startZoom: number;
      anchorX: number;
      anchorY: number;
      rectLeft: number;
      rectTop: number;
      rectW: number;
      rectH: number;
    } | null = null;

    const getDist = (t1: Touch, t2: Touch) =>
      Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        dragRef.current.active = false;
        const rect = svg.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const { zoom: curZoom, pan: curPan, vbW: w, vbH: h } = viewStateRef.current;
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        const anchorX = curPan.x + ((midX - rect.left) / rect.width) * (w / curZoom);
        const anchorY = curPan.y + ((midY - rect.top) / rect.height) * (h / curZoom);
        pinch = {
          startDist: Math.max(10, getDist(e.touches[0], e.touches[1])),
          startZoom: curZoom,
          anchorX,
          anchorY,
          rectLeft: rect.left,
          rectTop: rect.top,
          rectW: rect.width,
          rectH: rect.height,
        };
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinch) {
        e.preventDefault();
        dragRef.current.moved = true;
        const { vbW: w, vbH: h } = viewStateRef.current;
        const dist = getDist(e.touches[0], e.touches[1]);
        const nextZoom = Math.max(1, Math.min(3.5, Number((pinch.startZoom * (dist / pinch.startDist)).toFixed(2))));
        if (nextZoom <= 1.01) {
          viewStateRef.current.zoom = 1;
          viewStateRef.current.pan = { x: 0, y: 0 };
          scheduleViewBoxWrite();
          return;
        }
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        const ratioX = (midX - pinch.rectLeft) / pinch.rectW;
        const ratioY = (midY - pinch.rectTop) / pinch.rectH;
        const nextW = w / nextZoom;
        const nextH = h / nextZoom;
        const maxX = w - nextW;
        const maxY = h - nextH;
        viewStateRef.current.zoom = nextZoom;
        viewStateRef.current.pan = {
          x: Math.max(0, Math.min(maxX, pinch.anchorX - ratioX * nextW)),
          y: Math.max(0, Math.min(maxY, pinch.anchorY - ratioY * nextH)),
        };
        scheduleViewBoxWrite();
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (pinch && e.touches.length < 2) {
        pinch = null;
        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        const { zoom: finalZoom, pan: finalPan } = viewStateRef.current;
        writeViewBox(finalPan.x, finalPan.y, finalZoom);
        setZoom(finalZoom);
        setPan(finalPan);
      }
    };

    svg.addEventListener("touchstart", onTouchStart, { passive: false });
    svg.addEventListener("touchmove", onTouchMove, { passive: false });
    svg.addEventListener("touchend", onTouchEnd);
    svg.addEventListener("touchcancel", onTouchEnd);
    return () => {
      svg.removeEventListener("touchstart", onTouchStart);
      svg.removeEventListener("touchmove", onTouchMove);
      svg.removeEventListener("touchend", onTouchEnd);
      svg.removeEventListener("touchcancel", onTouchEnd);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [viewMode, activeFloorId, building.id]);

  useEffect(() => {
    if (!focusTarget) return;
    const targetFloor = building.floors.find((f) => f.id === focusTarget.floorId);
    if (!targetFloor) return;
    const targetSpace = targetFloor.spaces?.find((s) => s.id === focusTarget.spaceId) ?? null;
    setActiveFloorId(targetFloor.id);
    setViewMode("schema");
    setSelectedSpace(targetSpace);
    setLightbox(null);
    requestAnimationFrame(() => {
      containerRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }, [building.floors, focusTarget]);

  const floor = building.floors.find((f) => f.id === activeFloorId) ?? building.floors[0];
  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const floorViewpoints = floor?.viewpoints;
  const clusteredViewpoints = useMemo(
    () => (showViewpoints ? clusterViewpoints(floorViewpoints ?? [], 34) : []),
    [showViewpoints, floorViewpoints]
  );

  if (!floor) return null;

  const floorRooms = floor.rooms
    .map((shape) => roomMap.get(shape.roomId))
    .filter((r): r is RoomStatus => Boolean(r));

  const floorOccupied = floorRooms.filter((r) => r.status === "occupied").length;
  const floorFree = floorRooms.length - floorOccupied;
  const floorAuleTotal = floor.totalAule ?? floorRooms.length;
  const floorStanzeTotal = floor.totalSpaces ?? (floorAuleTotal + (floor.spaces?.length ?? 0));

  const [vbX0 = 0, vbY0 = 0, vbW = 640, vbH = 260] = floor.viewBox.split(" ").map(Number);
  viewStateRef.current = { zoom, pan, vbX0, vbY0, vbW, vbH };

  const clampPan = (px: number, py: number, z: number) => {
    const maxX = vbW - vbW / z;
    const maxY = vbH - vbH / z;
    return {
      x: Math.max(0, Math.min(maxX, px)),
      y: Math.max(0, Math.min(maxY, py)),
    };
  };

  const applyZoom = (nextZoom: number) => {
    const z = Math.max(1, Math.min(3.5, Number(nextZoom.toFixed(2))));
    if (z === 1) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      return;
    }
    const curW = vbW / zoom;
    const curH = vbH / zoom;
    const centerX = pan.x + curW / 2;
    const centerY = pan.y + curH / 2;
    const nextW = vbW / z;
    const nextH = vbH / z;
    setZoom(z);
    setPan(clampPan(centerX - nextW / 2, centerY - nextH / 2, z));
  };

  const dynamicViewBox = `${(vbX0 + pan.x).toFixed(1)} ${(vbY0 + pan.y).toFixed(1)} ${(vbW / zoom).toFixed(1)} ${(vbH / zoom).toFixed(1)}`;

  return (
    <div
      ref={containerRef}
      className="rounded-3xl glass-panel overflow-hidden"
    >
      {/* Header & Controls */}
      <div className="p-4 border-b border-slate-900/8 dark:border-white/10 space-y-3">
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
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs md:text-sm font-semibold">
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

          {/* View Mode Controls */}
          <div className="flex items-center gap-2 flex-wrap self-start sm:self-auto">
            {(floor.viewpoints?.length ?? 0) > 0 && (
              <button
                type="button"
                onClick={() => {
                  setViewMode("schema");
                  setShowViewpoints((v) => !v);
                }}
                className={`min-h-[40px] inline-flex items-center gap-1.5 px-3 md:px-3.5 py-2 rounded-xl text-xs md:text-sm font-bold border transition cursor-pointer ${
                  showViewpoints && viewMode === "schema"
                    ? "bg-cyan-600 text-white border-cyan-600 shadow-xs"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200/80 dark:border-slate-700 hover:border-cyan-400"
                }`}
              >
                <Eye className="w-3.5 h-3.5 md:w-4 md:h-4" />
                Foto ({floor.viewpoints!.length})
              </button>
            )}
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setViewMode("schema")}
                className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 md:px-3.5 py-1.5 rounded-lg text-xs md:text-sm font-bold transition cursor-pointer ${
                  viewMode === "schema"
                    ? "bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5 md:w-4 md:h-4" />
                Mappa
              </button>
              <button
                type="button"
                onClick={() => setViewMode("cad")}
                className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 md:px-3.5 py-1.5 rounded-lg text-xs md:text-sm font-bold transition cursor-pointer ${
                  viewMode === "cad"
                    ? "bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                <MapIcon className="w-3.5 h-3.5 md:w-4 md:h-4" />
                Planimetria
              </button>
            </div>
          </div>
        </div>

        {/* Floor Tabs */}
        <div className="flex items-center gap-1.5 md:gap-2 overflow-x-auto pb-0.5 -mx-1 px-1">
          <Layers className="w-4 h-4 text-slate-400 mr-1 hidden sm:block shrink-0" />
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
                className={`shrink-0 min-h-[40px] px-3.5 py-2 rounded-xl text-xs md:text-sm font-semibold transition cursor-pointer ${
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
        <div className="p-2.5 sm:p-5 bg-white/35 dark:bg-slate-950/35 space-y-3">
          <div className="relative rounded-2xl overflow-hidden">
            {/* Floating Zoom Controls */}
            <div className="absolute top-2 right-2 z-10 flex items-center gap-1 glass-pill rounded-2xl p-1">
              <button
                type="button"
                onClick={() => applyZoom(zoom - 0.5)}
                disabled={zoom <= 1}
                aria-label="Riduci zoom planimetria"
                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 transition cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => applyZoom(zoom + 0.5)}
                disabled={zoom >= 3.5}
                aria-label="Aumenta zoom planimetria"
                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 transition cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
              {zoom > 1 && (
                <button
                  type="button"
                  onClick={() => applyZoom(1)}
                  aria-label="Ripristina zoom"
                  className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <svg
              ref={svgRef}
              viewBox={dynamicViewBox}
              onPointerDown={(e) => {
                if (zoom <= 1 || !svgRef.current) return;
                const rect = svgRef.current.getBoundingClientRect();
                if (!rect.width || !rect.height) return;
                dragRef.current = {
                  active: true,
                  moved: false,
                  startX: e.clientX,
                  startY: e.clientY,
                  origPanX: viewStateRef.current.pan.x,
                  origPanY: viewStateRef.current.pan.y,
                  rectW: rect.width,
                  rectH: rect.height,
                };
              }}
              onPointerMove={(e) => {
                const drag = dragRef.current;
                if (!drag.active) return;
                const dxPx = e.clientX - drag.startX;
                const dyPx = e.clientY - drag.startY;
                if (Math.abs(dxPx) > 4 || Math.abs(dyPx) > 4) {
                  drag.moved = true;
                }
                if (!drag.moved) return;
                const curZoom = viewStateRef.current.zoom;
                const scaleX = (vbW / curZoom) / drag.rectW;
                const scaleY = (vbH / curZoom) / drag.rectH;
                viewStateRef.current.pan = clampPan(
                  drag.origPanX - dxPx * scaleX,
                  drag.origPanY - dyPx * scaleY,
                  curZoom
                );
                scheduleViewBoxWrite();
              }}
              onPointerUp={() => {
                const drag = dragRef.current;
                if (!drag.active) return;
                drag.active = false;
                if (drag.moved) {
                  if (rafRef.current !== null) {
                    cancelAnimationFrame(rafRef.current);
                    rafRef.current = null;
                  }
                  const { pan: finalPan, zoom: finalZoom } = viewStateRef.current;
                  writeViewBox(finalPan.x, finalPan.y, finalZoom);
                  setPan(finalPan);
                }
              }}
              onPointerCancel={() => {
                const drag = dragRef.current;
                if (!drag.active) return;
                drag.active = false;
                if (rafRef.current !== null) {
                  cancelAnimationFrame(rafRef.current);
                  rafRef.current = null;
                }
                const { pan: finalPan, zoom: finalZoom } = viewStateRef.current;
                writeViewBox(finalPan.x, finalPan.y, finalZoom);
                setPan(finalPan);
              }}
              onClickCapture={(e) => {
                if (dragRef.current.moved) {
                  e.stopPropagation();
                  e.preventDefault();
                  dragRef.current.moved = false;
                }
              }}
              className={`w-full h-auto select-none ${
                zoom > 1 ? "touch-none cursor-grab active:cursor-grabbing" : "touch-pan-y"
              }`}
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

              const shapeClass = isPi
                ? "fill-red-950/90 dark:fill-red-950/95 stroke-red-700/90 dark:stroke-red-600 hover:fill-red-900/95"
                : st.shape;

              return (
                <g
                  key={sp.id}
                  onClick={() => {
                    if (isPi) {
                      onSelectRoom({
                        id: "AULA_PI_GRECO",
                        name: "Aula π",
                        buildingId: "ed6",
                        buildingCode: "Ed. 6",
                        buildingName: "Fisica (Ed. 6)",
                        floor: "Piano -1",
                        capacity: 314,
                        roomType: "Aula",
                        status: "free",
                        currentLesson: null,
                        nextLesson: null,
                        freeUntil: null,
                        freeMinutes: null,
                        todayLessons: [],
                      });
                      return;
                    }
                    if (sp.officeHours && onSelectStudio) {
                      setSelectedSpace(sp);
                      onSelectStudio({
                        spaceId: sp.id,
                        label: sp.label,
                        category: sp.category,
                        officeHours: sp.officeHours,
                        email: sp.email,
                        buildingId: building.id,
                        buildingCode: building.shortName,
                        buildingName: building.name,
                        buildingColor: building.color,
                        floorId: floor.id,
                        floorLabel: floor.label,
                      });
                      return;
                    }
                    setSelectedSpace(isSel ? null : sp);
                  }}
                  className="cursor-pointer"
                >
                  <title>{`${sp.label} · ${sp.category}`}</title>
                  {sp.path ? (
                    <path
                      d={sp.path}
                      className={shapeClass}
                      strokeWidth={isSel ? 2.5 : isPi ? 1.8 : 1.4}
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
                      className={shapeClass}
                      strokeWidth={isSel ? 2.5 : isPi ? 1.8 : 1.4}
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
                            ? "fill-red-900 dark:fill-red-900 stroke-red-500/90 dark:stroke-red-500"
                            : "fill-amber-600 dark:fill-amber-500 stroke-white dark:stroke-slate-900"
                        }
                        strokeWidth="1.8"
                      />
                      <text
                        x="0"
                        y="4.5"
                        textAnchor="middle"
                        className={isPi ? "fill-red-100 text-[14px] font-black" : "fill-white text-[14px] font-black"}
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
                      isPi
                        ? "fill-red-200 dark:fill-red-200"
                        : isTower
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
              if (isStairs) {
                return (
                  <g
                    key={idx}
                    transform={`translate(${lm.x}, ${lm.y})`}
                    className="pointer-events-none"
                  >
                    <circle
                      r="11"
                      className="fill-amber-100/95 dark:fill-amber-950/85 stroke-amber-400/80 dark:stroke-amber-600/80"
                      strokeWidth={1.2}
                    />
                    <path
                      d="M -5 5 L -5 2 L -2 2 L -2 -1 L 1 -1 L 1 -4 L 5 -4"
                      fill="none"
                      stroke="currentColor"
                      className="text-amber-800 dark:text-amber-300"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                );
              }
              return (
                <g key={idx}>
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
                  className="cursor-pointer"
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

            {/* Photo Viewpoints (clustered when nearby; visible when Foto mode is toggled on) */}
            {showViewpoints &&
              clusteredViewpoints.map((cluster) => {
                const count = cluster.items.length;
                const first = cluster.items[0];
                const tip =
                  count > 1
                    ? `${count} foto in questo punto`
                    : first.caption
                    ? `${first.caption}${first.takenAt ? ` (${formatTakenAt(first.takenAt)})` : ""}`
                    : "Apri foto viewpoint";
                return (
                  <g
                    key={cluster.id}
                    transform={`translate(${cluster.x}, ${cluster.y})`}
                    onClick={() => {
                      setSelectedSpace(null);
                      setLightbox({ items: cluster.items, index: 0 });
                    }}
                    className="cursor-pointer group"
                  >
                    <title>{tip}</title>
                    <circle
                      r="11.5"
                      className="fill-cyan-600 dark:fill-cyan-500 stroke-white dark:stroke-slate-900 group-hover:fill-cyan-500 transition"
                      strokeWidth="2"
                    />
                    <path
                      d="M -6 0 Q 0 -4.8 6 0 Q 0 4.8 -6 0 Z"
                      fill="none"
                      stroke="white"
                      strokeWidth="1.4"
                      strokeLinejoin="round"
                      className="pointer-events-none"
                    />
                    <circle cx="0" cy="0" r="2" fill="white" className="pointer-events-none" />
                    {count > 1 && (
                      <g transform="translate(10, -10)" className="pointer-events-none">
                        <circle
                          r="7.5"
                          className="fill-slate-900 dark:fill-white stroke-white dark:stroke-slate-900"
                          strokeWidth="1.5"
                        />
                        <text
                          x="0"
                          y="3"
                          textAnchor="middle"
                          className="fill-white dark:fill-slate-900 text-[9px] font-black"
                        >
                          {count}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
          </svg>
          </div>

          {/* Info strip when clicking a non-aula space */}
          {selectedSpace && (
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-xs md:text-sm space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Info className="w-4 h-4 text-indigo-500 shrink-0" />
                  <span className="font-bold text-slate-900 dark:text-white shrink-0">
                    {selectedSpace.label}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 truncate">
                    · {selectedSpace.category}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedSpace(null)}
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 font-bold cursor-pointer shrink-0"
                >
                  Chiudi
                </button>
              </div>
              {(selectedSpace.officeHours || selectedSpace.email) && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pl-6 text-xs text-slate-600 dark:text-slate-300">
                  {selectedSpace.officeHours && (
                    <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-600 dark:text-indigo-400">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      Ricevimento: {selectedSpace.officeHours}
                    </span>
                  )}
                  {selectedSpace.email && (
                    <a
                      href={`mailto:${selectedSpace.email}`}
                      className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 hover:text-indigo-500 transition"
                    >
                      <Mail className="w-3.5 h-3.5 shrink-0" />
                      {selectedSpace.email}
                    </a>
                  )}
                </div>
              )}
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
                    loading="lazy"
                    decoding="async"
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
                loading="lazy"
                decoding="async"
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
            {(floor.viewpoints?.length ?? 0) > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-cyan-500" />
                Foto ({floor.viewpoints!.length})
              </span>
            )}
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

      {/* Viewpoint Photo Lightbox */}
      {lightbox && lightbox.items[lightbox.index] && (() => {
        const vps = lightbox.items;
        const vp = vps[lightbox.index];
        const hasMany = vps.length > 1;
        return (
          <div
            className="fixed inset-0 z-50 bg-slate-950/90 md:bg-slate-950/85 md:backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setLightbox(null)}
          >
            <div
              className="relative w-full max-w-4xl rounded-2xl bg-slate-900 border border-slate-700/80 shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-800">
                <div className="flex items-center gap-2 min-w-0">
                  <Eye className="w-4 h-4 text-cyan-400 shrink-0" />
                  <span className="text-sm font-bold text-white truncate">
                    {vp.caption || `${building.code} · ${floor.label}`}
                  </span>
                  {vp.takenAt && (
                    <span className="shrink-0 px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-[11px] font-semibold">
                      Scattata il {formatTakenAt(vp.takenAt)}
                    </span>
                  )}
                  {vp.aiModified && (
                    <span className="shrink-0 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[11px] font-semibold">
                      Modificato con AI
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {hasMany && (
                    <span className="text-xs font-semibold text-slate-400">
                      {lightbox.index + 1} / {vps.length}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setLightbox(null)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                    aria-label="Chiudi foto"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="relative bg-black flex items-center justify-center min-h-[280px] max-h-[75vh]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}${vp.src}`}
                  alt={vp.caption || `${building.name} - ${floor.label}`}
                  decoding="async"
                  className="max-h-[75vh] max-w-full object-contain"
                />
                {hasMany && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setLightbox({ items: vps, index: (lightbox.index - 1 + vps.length) % vps.length })
                      }
                      className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-slate-900/80 hover:bg-slate-800 text-white border border-slate-700 transition cursor-pointer"
                      aria-label="Foto precedente"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setLightbox({ items: vps, index: (lightbox.index + 1) % vps.length })
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-slate-900/80 hover:bg-slate-800 text-white border border-slate-700 transition cursor-pointer"
                      aria-label="Foto successiva"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

export default memo(BuildingFloorPlan);
