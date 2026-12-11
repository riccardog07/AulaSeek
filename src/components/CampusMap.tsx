"use client";

import { useState, useRef, useEffect, useMemo, memo } from "react";
import type { BuildingSummary, FloorViewpoint } from "@/lib/types";
import { clusterViewpoints, formatTakenAt } from "@/lib/viewpointClusters";
import { Eye, ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut, RotateCcw } from "lucide-react";

interface CampusMapProps {
  buildings: BuildingSummary[];
  selectedBuildingId: string | null;
  onSelectBuilding: (buildingId: string) => void;
  onSelectMetro?: () => void;
  viewpoints?: FloorViewpoint[];
}

interface VectorBuildingShape {
  id: string;
  path: string;
  labelX: number;
  labelY: number;
  badgeX: number;
  badgeY: number;
}

// Faithfully traced from the official UNINA DISTAR campus map (mappa_campus.png)
const VECTOR_BUILDINGS: VectorBuildingShape[] = [
  {
    // Edificio 1 - Centri Comuni (purple, bottom)
    id: "ed1",
    path: "M 285 456 L 348 456 L 348 446 L 435 446 L 435 456 L 478 456 L 478 446 L 516 446 L 516 472 L 490 472 L 490 488 L 315 488 L 315 478 L 285 478 Z",
    labelX: 356,
    labelY: 473,
    badgeX: 432,
    badgeY: 472,
  },
  {
    // Edificio 2 - Aulario A (dark blue, just above Ed. 1)
    id: "ed2",
    path: "M 326 392 L 382 392 L 382 400 L 404 400 L 404 392 L 468 392 L 468 400 L 538 400 L 538 412 L 472 412 L 472 432 L 398 432 L 398 424 L 376 424 L 376 432 L 326 432 L 326 418 L 304 418 L 304 406 L 326 406 Z",
    labelX: 364,
    labelY: 416,
    badgeX: 446,
    badgeY: 416,
  },
  {
    // Edificio 3 - Economia DEMI / DiSES (dark green, right-middle with 2 inner courtyards)
    id: "ed3",
    path: "M 454 326 L 636 326 L 636 376 L 584 376 L 584 364 L 540 364 L 540 376 L 454 376 Z",
    labelX: 492,
    labelY: 356,
    badgeX: 572,
    badgeY: 355,
  },
  {
    // Edificio 4 - Ufficio Tecnico & Centrale Tecnologica (brown, far right)
    id: "ed4",
    path: "M 702 288 L 736 288 L 736 344 L 702 344 Z",
    labelX: 719,
    labelY: 312,
    badgeX: 719,
    badgeY: 358,
  },
  {
    // Edificio 5a - Matematica DMA (light blue right wing)
    id: "ed5a",
    path: "M 480 288 L 502 288 L 510 270 L 522 270 L 522 282 L 542 282 L 546 270 L 560 270 L 564 294 L 598 294 L 598 312 L 480 312 Z",
    labelX: 522,
    labelY: 303,
    badgeX: 572,
    badgeY: 302,
  },
  {
    // Edificio 5b - Scienze Chimiche (blue center wing)
    id: "ed5b",
    path: "M 294 218 L 310 218 L 310 280 L 348 280 L 352 264 L 368 264 L 372 280 L 390 280 L 394 264 L 412 264 L 416 280 L 434 280 L 438 264 L 456 264 L 460 280 L 478 280 L 478 312 L 436 312 L 436 356 L 414 356 L 414 312 L 294 312 Z",
    labelX: 368,
    labelY: 299,
    badgeX: 432,
    badgeY: 298,
  },
  {
    // Edificio 6 - Fisica E. Pancini (faithful C-shape with Giardino delle Camelie courtyard & east double-prong wing)
    id: "ed6",
    path: "M 296 102 L 320 102 L 320 110 L 368 110 L 368 124 L 394 124 L 394 150 L 352 150 L 352 134 L 326 134 L 326 184 L 386 184 L 386 176 L 434 176 L 424 190 L 404 190 L 404 196 L 432 196 L 424 212 L 368 212 L 368 204 L 326 204 L 326 212 L 296 212 Z",
    labelX: 311,
    labelY: 162,
    badgeX: 374,
    badgeY: 192,
  },
  {
    // Edificio 7 - Biologia (orange, upper left-center)
    id: "ed7",
    path: "M 180 72 L 196 72 L 196 116 L 234 116 L 238 102 L 254 102 L 258 116 L 274 116 L 278 102 L 292 102 L 292 146 L 198 146 L 198 186 L 180 186 Z",
    labelX: 256,
    labelY: 130,
    badgeX: 222,
    badgeY: 130,
  },
  {
    // Edificio 8 - Aule T, G, H (red, far left)
    id: "ed8",
    path: "M 88 122 L 106 122 L 106 196 L 130 196 L 130 226 L 170 226 L 170 246 L 136 246 L 136 258 L 108 258 L 108 246 L 32 246 L 32 216 L 46 216 L 28 190 L 58 148 L 88 148 Z",
    labelX: 66,
    labelY: 192,
    badgeX: 98,
    badgeY: 228,
  },
  {
    // Edificio 9 - Centrale Termica (lavender/purple, between Ed. 8 and Ed. 10)
    id: "ed9",
    path: "M 140 156 L 176 156 L 176 218 L 134 218 L 134 176 Z",
    labelX: 156,
    labelY: 184,
    badgeX: 156,
    badgeY: 205,
  },
  {
    // Edificio 10 / L - DiSTAR Geologia (pink/magenta square block, center-left)
    id: "ed10",
    path: "M 196 186 L 284 186 L 284 212 L 274 212 L 274 306 L 166 306 L 188 264 L 188 198 L 196 198 Z",
    labelX: 236,
    labelY: 248,
    badgeX: 234,
    badgeY: 282,
  },
];

function CampusMap({
  buildings,
  selectedBuildingId,
  onSelectBuilding,
  onSelectMetro,
  viewpoints = [],
}: CampusMapProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [showViewpoints, setShowViewpoints] = useState<boolean>(false);
  const [lightbox, setLightbox] = useState<{ items: FloorViewpoint[]; index: number } | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    panX: number;
    panY: number;
    moved: boolean;
    rectW: number;
    rectH: number;
  } | null>(null);
  const suppressClickRef = useRef<boolean>(false);
  const rafRef = useRef<number | null>(null);
  const viewStateRef = useRef<{ zoom: number; pan: { x: number; y: number } }>({
    zoom: 1,
    pan: { x: 0, y: 0 },
  });

  const buildingMap = useMemo(() => new Map(buildings.map((b) => [b.id, b])), [buildings]);
  const hovered = hoveredId ? buildingMap.get(hoveredId) : null;

  const BASE_W = 780;
  const BASE_H = 640;
  const MIN_ZOOM = 1;
  const MAX_ZOOM = 4;

  viewStateRef.current = { zoom, pan };

  const zoomBucket = Math.round(zoom * 4) / 4;
  const clusteredViewpoints = useMemo(
    () => (showViewpoints ? clusterViewpoints(viewpoints, Math.max(6, 20 / zoomBucket)) : []),
    [showViewpoints, viewpoints, zoomBucket]
  );

  const clampPan = (x: number, y: number, z: number) => {
    const maxX = BASE_W - BASE_W / z;
    const maxY = BASE_H - BASE_H / z;
    return {
      x: Math.max(0, Math.min(maxX, x)),
      y: Math.max(0, Math.min(maxY, y)),
    };
  };

  const writeViewBox = (x: number, y: number, z: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    svg.setAttribute("viewBox", `${x} ${y} ${BASE_W / z} ${BASE_H / z}`);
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
        dragRef.current = null;
        setIsDragging(false);
        const rect = svg.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const { zoom: curZoom, pan: curPan } = viewStateRef.current;
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        const anchorX = curPan.x + ((midX - rect.left) / rect.width) * (BASE_W / curZoom);
        const anchorY = curPan.y + ((midY - rect.top) / rect.height) * (BASE_H / curZoom);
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
        suppressClickRef.current = true;
        const dist = getDist(e.touches[0], e.touches[1]);
        const nextZoom = Math.max(
          MIN_ZOOM,
          Math.min(MAX_ZOOM, Math.round(pinch.startZoom * (dist / pinch.startDist) * 100) / 100)
        );
        if (nextZoom <= 1.01) {
          viewStateRef.current = { zoom: 1, pan: { x: 0, y: 0 } };
          scheduleViewBoxWrite();
          return;
        }
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        const ratioX = (midX - pinch.rectLeft) / pinch.rectW;
        const ratioY = (midY - pinch.rectTop) / pinch.rectH;
        const nextW = BASE_W / nextZoom;
        const nextH = BASE_H / nextZoom;
        const maxX = BASE_W - nextW;
        const maxY = BASE_H - nextH;
        viewStateRef.current = {
          zoom: nextZoom,
          pan: {
            x: Math.max(0, Math.min(maxX, pinch.anchorX - ratioX * nextW)),
            y: Math.max(0, Math.min(maxY, pinch.anchorY - ratioY * nextH)),
          },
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
  }, []);

  const applyZoom = (nextZoomRaw: number, focusX?: number, focusY?: number) => {
    const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(nextZoomRaw * 100) / 100));
    if (nextZoom <= 1) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      return;
    }
    const curW = BASE_W / zoom;
    const curH = BASE_H / zoom;
    const fx = focusX ?? pan.x + curW / 2;
    const fy = focusY ?? pan.y + curH / 2;
    const nextW = BASE_W / nextZoom;
    const nextH = BASE_H / nextZoom;
    const ratioX = (fx - pan.x) / curW;
    const ratioY = (fy - pan.y) / curH;
    setZoom(nextZoom);
    setPan(clampPan(fx - ratioX * nextW, fy - ratioY * nextH, nextZoom));
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    if (zoom <= 1 && !e.ctrlKey) return;
    e.preventDefault();
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const vbW = BASE_W / zoom;
    const vbH = BASE_H / zoom;
    const focusX = pan.x + ((e.clientX - rect.left) / rect.width) * vbW;
    const focusY = pan.y + ((e.clientY - rect.top) / rect.height) * vbH;
    const factor = e.deltaY < 0 ? 1.25 : 1 / 1.25;
    applyZoom(zoom * factor, focusX, focusY);
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (zoom <= 1 || e.button !== 0) return;
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return;
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      panX: viewStateRef.current.pan.x,
      panY: viewStateRef.current.pan.y,
      moved: false,
      rectW: rect.width,
      rectH: rect.height,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dxPx = e.clientX - drag.startX;
    const dyPx = e.clientY - drag.startY;
    if (Math.abs(dxPx) > 4 || Math.abs(dyPx) > 4) {
      drag.moved = true;
    }
    if (!drag.moved) return;
    const curZoom = viewStateRef.current.zoom;
    const vbW = BASE_W / curZoom;
    const vbH = BASE_H / curZoom;
    const dxSvg = (dxPx / drag.rectW) * vbW;
    const dySvg = (dyPx / drag.rectH) * vbH;
    viewStateRef.current = {
      zoom: curZoom,
      pan: clampPan(drag.panX - dxSvg, drag.panY - dySvg, curZoom),
    };
    scheduleViewBoxWrite();
  };

  const handlePointerUp = () => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    setIsDragging(false);
    if (drag.moved) {
      suppressClickRef.current = true;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      const { pan: finalPan, zoom: finalZoom } = viewStateRef.current;
      writeViewBox(finalPan.x, finalPan.y, finalZoom);
      setPan(finalPan);
    }
  };

  const vbW = BASE_W / zoom;
  const vbH = BASE_H / zoom;
  const clamped = clampPan(pan.x, pan.y, zoom);

  return (
    <div className="relative w-full rounded-3xl overflow-hidden glass-panel">
      <div className="relative p-2 sm:p-3 overflow-x-auto">
        {/* Compact Zoom Controls */}
        <div className="absolute top-3 right-3 sm:top-4 sm:right-4 z-10 flex items-center gap-1 p-1 rounded-2xl glass-pill">
          <button
            type="button"
            onClick={() => applyZoom(zoom * 1.35)}
            disabled={zoom >= MAX_ZOOM}
            aria-label="Ingrandisci mappa"
            className="p-1.5 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition cursor-pointer"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => applyZoom(zoom / 1.35)}
            disabled={zoom <= MIN_ZOOM}
            aria-label="Riduci mappa"
            className="p-1.5 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition cursor-pointer"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          {zoom > 1 && (
            <button
              type="button"
              onClick={() => applyZoom(1)}
              aria-label="Ripristina zoom"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {Math.round(zoom * 100)}%
            </button>
          )}
        </div>

        <svg
          ref={svgRef}
          viewBox={`${clamped.x} ${clamped.y} ${vbW} ${vbH}`}
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={handlePointerUp}
          onClickCapture={(e) => {
            if (suppressClickRef.current) {
              suppressClickRef.current = false;
              e.stopPropagation();
              e.preventDefault();
            }
          }}
          className={`w-full min-w-[540px] h-auto select-none ${
            zoom > 1 ? (isDragging ? "cursor-grabbing" : "cursor-grab") : ""
          }`}
          style={{ touchAction: zoom > 1 ? "none" : "pan-x pan-y" }}
          role="img"
          aria-label="Mappa vettoriale del Complesso Universitario di Monte Sant'Angelo"
        >
          <defs>
            <linearGradient id="campusGrass" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#65b741" stopOpacity="0.88" />
              <stop offset="100%" stopColor="#4ea030" stopOpacity="0.92" />
            </linearGradient>
            <linearGradient id="campusGrassDark" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#14331d" />
              <stop offset="100%" stopColor="#0f2918" />
            </linearGradient>
          </defs>

          {/* Campus green perimeter traced from official DiSTAR mappa_campus.pdf (+ Metro L7 south-east area) */}
          <path
            d="M 118 14 L 194 42 L 200 76 L 378 96 L 444 150 L 496 242 L 516 254 L 544 236 L 736 256 L 748 312 L 736 364 L 682 356 L 628 468 L 570 590 L 210 590 L 194 484 L 146 392 L 32 308 L 12 204 L 46 130 Z"
            className="fill-[url(#campusGrass)] dark:fill-[url(#campusGrassDark)] stroke-emerald-700/35 dark:stroke-emerald-800/65"
            strokeWidth="2"
            strokeLinejoin="round"
          />

          {/* Paved plazas / pedestrian terraces around buildings (from mappa_campus.pdf) */}
          <g className="fill-rose-100/80 dark:fill-slate-800/75">
            {/* Ed. 1 & Ed. 2 terrace */}
            <path d="M 280 384 L 552 384 L 552 450 L 522 450 L 522 496 L 280 496 Z" />
            {/* Ed. 5b, 5a, 3 terrace */}
            <path d="M 286 274 L 604 274 L 604 320 L 644 320 L 644 384 L 446 384 L 446 320 L 286 320 Z" />
            {/* Ed. 6 terrace & inner courtyard */}
            <path d="M 290 98 L 402 98 L 402 156 L 438 156 L 438 218 L 290 218 Z" />
            {/* Ed. 7 terrace */}
            <path d="M 174 68 L 298 68 L 298 154 L 204 154 L 204 188 L 174 188 Z" />
            {/* Ed. 8 terrace */}
            <path d="M 24 190 L 82 118 L 112 118 L 112 192 L 176 192 L 176 254 L 24 254 Z" />
            {/* Ed. 4 terrace */}
            <path d="M 696 282 L 740 282 L 740 350 L 696 350 Z" />
          </g>

          {/* Grey paved parking lots (from mappa_campus.pdf) */}
          <g className="fill-slate-400/75 dark:fill-slate-700/85">
            {/* North-west main parking */}
            <polygon points="88,82 126,38 190,48 188,82" />
            {/* North of Ed. 7 */}
            <rect x="210" y="72" width="120" height="22" rx="3" />
            {/* Giardino delle Camelie (square parking courtyard inside Ed. 6) */}
            <rect x="330" y="140" width="38" height="36" rx="3" />
            {/* Between Ed. 10 & Ed. 5b */}
            <rect x="274" y="218" width="18" height="62" rx="2" />
            {/* South of Ed. 5b (west & east) */}
            <rect x="314" y="316" width="36" height="24" rx="2" />
            <rect x="358" y="316" width="46" height="24" rx="2" />
            {/* East of Ed. 5a */}
            <rect x="614" y="274" width="44" height="36" rx="3" />
            {/* West entrance & bottom parking */}
            <polygon points="154,432 184,424 202,494 174,504" />
            <rect x="206" y="494" width="194" height="24" rx="3" />
            <rect x="306" y="494" width="128" height="14" rx="2" />
          </g>

          {/* Giardino delle Camelie (parcheggio quadrato interno a Fisica) */}
          <g>
            <rect
              x="330"
              y="140"
              width="38"
              height="36"
              rx="3"
              fill="none"
              className="stroke-emerald-500/85 dark:stroke-emerald-400/80"
              strokeWidth="1.4"
            />
            <title>Giardino delle Camelie (Parcheggio interno Fisica)</title>
          </g>

          {/* Main campus ring road, internal spurs & Via Vicinale Cupa Cintia */}
          <g
            fill="none"
            className="stroke-slate-600/90 dark:stroke-slate-500"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {/* Outer loop (passes around Metro L7 on the south-east) */}
            <path
              d="M 216 584 L 200 478 L 176 346 L 146 270 L 32 256 C 18 250 18 228 24 196 L 62 118 L 136 58 L 236 58 L 368 88 L 434 156 L 478 248 L 624 272 L 690 318 L 664 388 L 622 464 L 564 584 Z"
              strokeWidth="11"
            />
            {/* Ed. 6 courtyard road spurs (from mappa_campus.pdf) */}
            <path d="M 398 118 L 444 118" strokeWidth="6" />
            <path d="M 380 162 L 454 162" strokeWidth="6" />
            <path d="M 308 268 Q 318 224 358 228 Q 414 234 470 220" strokeWidth="6" />
            {/* Inner spur roads */}
            <path d="M 152 308 L 282 320 L 282 448" strokeWidth="7.5" />
            <path d="M 244 320 Q 248 410 218 456 Q 260 474 286 488" strokeWidth="5.5" />
            <path d="M 282 320 L 424 320" strokeWidth="6.5" />
            {/* Entrance road */}
            <path d="M 122 612 L 414 612" strokeWidth="16" className="stroke-slate-300 dark:stroke-slate-700" />
          </g>

          {/* Stazione Metro Linea 7 – Monte Sant'Angelo (apre modale Prossimo treno) */}
          <g
            transform="translate(556, 492)"
            onClick={() => onSelectMetro?.()}
            className="cursor-pointer group transition-all"
          >
            <title>Metro Linea 7 · Orari prossimo treno</title>
            <rect
              x="-36"
              y="-15"
              width="72"
              height="30"
              rx="9"
              className="fill-rose-100/95 dark:fill-slate-800/95 group-hover:fill-rose-200 dark:group-hover:fill-slate-700 stroke-rose-500 transition"
              strokeWidth="1.8"
            />
            <rect
              x="-30"
              y="-10"
              width="20"
              height="20"
              rx="5"
              className="fill-rose-600"
            />
            <text
              x="-20"
              y="4"
              textAnchor="middle"
              className="fill-white text-[12px] font-black pointer-events-none"
            >
              M
            </text>
            <text
              x="11"
              y="3.5"
              textAnchor="middle"
              className="fill-slate-900 dark:fill-white text-[10.5px] font-extrabold pointer-events-none"
            >
              Metro
            </text>
          </g>

          {/* Via Vicinale Cupa Cintia label */}
          <rect
            x="166"
            y="600"
            width="206"
            height="24"
            rx="6"
            className="fill-white/95 dark:fill-slate-900/95 stroke-slate-300 dark:stroke-slate-700"
            strokeWidth="1"
          />
          <text
            x="269"
            y="616"
            textAnchor="middle"
            className="fill-slate-800 dark:fill-slate-200 text-[11px] font-bold"
          >
            Via Vicinale Cupa Cintia (Ingresso)
          </text>

          {/* Bus stop markers along the ring road (from mappa_campus.pdf) */}
          {[
            [188, 60],
            [334, 80],
            [426, 132],
            [498, 250],
            [672, 360],
            [624, 458],
            [208, 476],
            [302, 584],
          ].map(([bx, by], i) => (
            <g key={`bus-${i}`} transform={`translate(${bx}, ${by})`} className="pointer-events-none">
              <rect
                x="-4.5"
                y="-4.5"
                width="9"
                height="9"
                rx="1.5"
                className="fill-white dark:fill-slate-900 stroke-slate-700 dark:stroke-slate-300"
                strokeWidth="1"
              />
              <circle cx="0" cy="0" r="2.6" className="fill-rose-600" />
            </g>
          ))}

          {/* Parking icons */}
          {[
            [92, 74],
            [230, 82],
            [348, 152],
            [284, 240],
            [218, 304],
            [330, 326],
            [378, 326],
            [636, 290],
            [182, 468],
          ].map(([px, py], i) => (
            <g key={i} transform={`translate(${px}, ${py})`}>
              <rect
                x="-8.5"
                y="-8.5"
                width="17"
                height="17"
                rx="3.5"
                className="fill-blue-900/90 dark:fill-blue-800/95"
              />
              <text
                x="0"
                y="3.5"
                textAnchor="middle"
                className="fill-white text-[9.5px] font-extrabold"
              >
                P
              </text>
            </g>
          ))}

          {/* Interactive Academic Buildings (1, 2, 3, 5a, 5b, 6, 7, 8, 10) */}
          {VECTOR_BUILDINGS.map((shape) => {
            const b = buildingMap.get(shape.id);
            if (!b) return null;
            const isSelected = b.id === selectedBuildingId;
            const isHovered = b.id === hoveredId;
            const occRatio = b.totalRooms > 0 ? b.occupiedRooms / b.totalRooms : 0;
            const statusColor =
              occRatio >= 0.75 ? "#e11d48" : occRatio >= 0.35 ? "#f59e0b" : "#10b981";

            return (
              <g
                key={b.id}
                onClick={() => onSelectBuilding(b.id)}
                onMouseEnter={() => setHoveredId(b.id)}
                onMouseLeave={() => setHoveredId(null)}
                className="cursor-pointer transition-opacity duration-150"
              >
                <path
                  d={shape.path}
                  fill={b.color}
                  fillOpacity={isSelected ? 0.96 : isHovered ? 0.88 : 0.78}
                  stroke={isSelected ? "#0f172a" : "#ffffff"}
                  strokeWidth={isSelected ? 3.5 : 2}
                  className="transition-opacity duration-150"
                />

                {/* Building number */}
                <text
                  x={shape.labelX}
                  y={shape.labelY}
                  textAnchor="middle"
                  className="fill-white text-[15px] font-black pointer-events-none"
                  paintOrder="stroke"
                  stroke="rgba(0,0,0,0.45)"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                >
                  {b.code.replace("Ed. ", "")}
                </text>

                {/* Live availability pill + total rooms sub-badge */}
                <g transform={`translate(${shape.badgeX}, ${shape.badgeY})`} className="pointer-events-none">
                  <rect
                    x="-26"
                    y="-10"
                    width="52"
                    height="20"
                    rx="10"
                    fill={isSelected ? "#0f172a" : "rgba(255,255,255,0.95)"}
                    stroke={statusColor}
                    strokeWidth="2"
                  />
                  <circle cx="-15" cy="0" r="3.8" fill={statusColor} />
                  <text
                    x="5"
                    y="3.5"
                    textAnchor="middle"
                    fill={isSelected ? "#ffffff" : "#0f172a"}
                    className="text-[10px] font-extrabold"
                  >
                    {b.freeRooms}/{b.totalRooms}
                  </text>
                  {b.totalSpaces > 0 && (
                    <g transform="translate(0, 17)">
                      <rect
                        x="-35"
                        y="-6.5"
                        width="70"
                        height="13"
                        rx="6.5"
                        fill={isSelected ? "rgba(15,23,42,0.92)" : "rgba(255,255,255,0.9)"}
                        stroke="rgba(148,163,184,0.6)"
                        strokeWidth="1"
                      />
                      <text
                        x="0"
                        y="2.5"
                        textAnchor="middle"
                        fill={isSelected ? "#e2e8f0" : "#475569"}
                        className="text-[7.5px] font-bold"
                      >
                        🚪 {b.totalSpaces} · 📷 {b.totalPhotos}
                      </text>
                    </g>
                  )}
                </g>
              </g>
            );
          })}

          {/* Campus Outdoor Viewpoints (clustered dynamically by zoom; visible when Foto mode is toggled on) */}
          {showViewpoints &&
            clusteredViewpoints.map((cluster) => {
              const count = cluster.items.length;
              const first = cluster.items[0];
              const pinScale = 1 / Math.pow(zoom, 0.55);
              const tip =
                count > 1
                  ? `${count} foto in questo punto`
                  : first.caption
                  ? `${first.caption}${first.takenAt ? ` (${formatTakenAt(first.takenAt)})` : ""}`
                  : "Apri foto viewpoint";
              return (
                <g
                  key={cluster.id}
                  transform={`translate(${cluster.x}, ${cluster.y}) scale(${pinScale})`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setLightbox({ items: cluster.items, index: 0 });
                  }}
                  className="cursor-pointer group"
                >
                  <title>{tip}</title>
                  <circle
                    r="7.5"
                    className="fill-cyan-600 dark:fill-cyan-500 stroke-white dark:stroke-slate-900 group-hover:fill-cyan-500 transition"
                    strokeWidth="1.5"
                  />
                  <path
                    d="M -4.2 0 Q 0 -3.2 4.2 0 Q 0 3.2 -4.2 0 Z"
                    fill="none"
                    stroke="white"
                    strokeWidth="1.15"
                    strokeLinejoin="round"
                    className="pointer-events-none"
                  />
                  <circle cx="0" cy="0" r="1.4" fill="white" className="pointer-events-none" />
                  {count > 1 && (
                    <g transform="translate(6.5, -6.5)" className="pointer-events-none">
                      <circle
                        r="5"
                        className="fill-slate-900 dark:fill-white stroke-white dark:stroke-slate-900"
                        strokeWidth="1.2"
                      />
                      <text
                        x="0"
                        y="2.1"
                        textAnchor="middle"
                        className="fill-white dark:fill-slate-900 text-[6.5px] font-black"
                      >
                        {count}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

          {/* Map Title & Compass */}
          <g transform="translate(530, 32)">
            <text
              x="105"
              y="18"
              textAnchor="middle"
              className="fill-slate-800 dark:fill-slate-100 text-[15px] font-black tracking-tight"
            >
              COMPLESSO UNIVERSITARIO
            </text>
            <text
              x="105"
              y="38"
              textAnchor="middle"
              className="fill-slate-600 dark:fill-slate-400 text-[13px] font-bold"
            >
              MONTE SANT&apos;ANGELO
            </text>
          </g>
        </svg>
      </div>

      {/* Hover / Active Building Strip */}
      <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-2 text-xs md:text-sm">
        <div className="flex items-center gap-3.5 flex-wrap text-slate-600 dark:text-slate-300 font-medium">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            Molte libere
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
            Parzialmente occupato
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
            Quasi pieno
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          {hovered && (
            <div className="text-slate-700 dark:text-slate-200 font-semibold">
              {`${hovered.name} · ${hovered.freeRooms}/${hovered.totalRooms} libere`}
            </div>
          )}
          {viewpoints.length > 0 && (
            <button
              type="button"
              onClick={() => setShowViewpoints((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 md:px-3.5 py-1 md:py-1.5 rounded-xl text-xs md:text-sm font-bold border transition cursor-pointer ${
                showViewpoints
                  ? "bg-cyan-600 text-white border-cyan-600 shadow-xs"
                  : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-cyan-400"
              }`}
            >
              <Eye className="w-3.5 h-3.5 md:w-4 md:h-4" />
              Foto ({viewpoints.length})
            </button>
          )}
        </div>
      </div>

      {/* Campus Viewpoint Photo Lightbox */}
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
                    {vp.caption || "Complesso Monte Sant'Angelo"}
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
                  alt={vp.caption || "Monte Sant'Angelo"}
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

export default memo(CampusMap);
