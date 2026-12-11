"use client";

import { useState } from "react";
import type { BuildingSummary } from "@/lib/types";

interface CampusMapProps {
  buildings: BuildingSummary[];
  selectedBuildingId: string | null;
  onSelectBuilding: (buildingId: string) => void;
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
    // Edificio 3 - Economia DEMI / DiSES (dark green, right-middle)
    id: "ed3",
    path: "M 454 328 L 636 328 L 636 376 L 580 376 L 580 364 L 542 364 L 542 376 L 454 376 Z",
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
    // Edificio 6 - Fisica E. Pancini (magenta/purple, upper center)
    id: "ed6",
    path: "M 296 106 L 354 106 L 354 126 L 376 126 L 376 144 L 396 144 L 396 164 L 368 164 L 368 152 L 346 152 L 346 176 L 418 176 L 418 196 L 430 196 L 430 212 L 374 212 L 374 202 L 326 202 L 326 212 L 296 212 Z",
    labelX: 314,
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

export default function CampusMap({
  buildings,
  selectedBuildingId,
  onSelectBuilding,
}: CampusMapProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const buildingMap = new Map(buildings.map((b) => [b.id, b]));
  const hovered = hoveredId ? buildingMap.get(hoveredId) : null;

  return (
    <div className="relative w-full rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm">
      <div className="p-2 sm:p-3 overflow-x-auto">
        <svg
          viewBox="0 0 780 560"
          className="w-full min-w-[540px] h-auto select-none"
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

          {/* Campus green perimeter traced from official DISTAR map */}
          <path
            d="M 118 14 L 194 42 L 270 50 L 380 86 L 444 138 L 496 242 L 732 254 L 748 310 L 668 352 L 560 442 L 496 514 L 306 520 L 210 510 L 146 392 L 32 308 L 12 204 L 46 130 Z"
            className="fill-[url(#campusGrass)] dark:fill-[url(#campusGrassDark)] stroke-emerald-700/30 dark:stroke-emerald-800/60"
            strokeWidth="2"
          />

          {/* Internal paved plazas / walkways */}
          <path
            d="M 282 384 L 552 384 L 552 448 L 282 448 Z"
            className="fill-rose-100/75 dark:fill-slate-800/70"
            rx="8"
          />
          <path
            d="M 284 306 L 642 306 L 642 384 L 284 384 Z"
            className="fill-rose-100/60 dark:fill-slate-800/55"
          />

          {/* Main campus ring road & Via Vicinale Cupa Cintia */}
          <g
            fill="none"
            className="stroke-slate-600/85 dark:stroke-slate-600"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {/* Outer loop */}
            <path
              d="M 272 522 L 200 478 L 176 346 L 146 270 L 32 256 C 18 250 18 228 24 196 L 62 118 L 136 58 L 236 58 L 368 88 L 434 156 L 478 248 L 624 272 L 690 318 L 624 388 L 494 494 L 316 518 Z"
              strokeWidth="12"
            />
            {/* Inner spur roads */}
            <path d="M 152 308 L 282 320 L 282 448" strokeWidth="8" />
            <path d="M 282 320 L 424 320" strokeWidth="7" />
            {/* Entrance road */}
            <path d="M 122 536 L 414 536" strokeWidth="16" className="stroke-slate-300 dark:stroke-slate-700" />
          </g>

          {/* Via Vicinale Cupa Cintia label */}
          <rect
            x="166"
            y="524"
            width="206"
            height="24"
            rx="6"
            className="fill-white/95 dark:fill-slate-900/95 stroke-slate-300 dark:stroke-slate-700"
            strokeWidth="1"
          />
          <text
            x="269"
            y="540"
            textAnchor="middle"
            className="fill-slate-800 dark:fill-slate-200 text-[11px] font-bold"
          >
            Via Vicinale Cupa Cintia (Ingresso)
          </text>

          {/* All buildings including Ed. 4 & Ed. 9 are now interactive */}

          {/* Parking icons */}
          {[
            [72, 92],
            [230, 82],
            [338, 172],
            [284, 240],
            [218, 324],
            [338, 324],
            [632, 286],
            [184, 468],
          ].map(([px, py], i) => (
            <g key={i} transform={`translate(${px}, ${py})`}>
              <rect
                x="-9"
                y="-9"
                width="18"
                height="18"
                rx="4"
                className="fill-blue-900/85 dark:fill-blue-800/90"
              />
              <text
                x="0"
                y="4"
                textAnchor="middle"
                className="fill-white text-[10px] font-extrabold"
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
                className="cursor-pointer transition-all"
              >
                <path
                  d={shape.path}
                  fill={b.color}
                  fillOpacity={isSelected ? 0.96 : isHovered ? 0.88 : 0.78}
                  stroke={isSelected ? "#0f172a" : "#ffffff"}
                  strokeWidth={isSelected ? 3.5 : 2}
                  className="transition-all duration-150"
                />

                {/* Building number */}
                <text
                  x={shape.labelX}
                  y={shape.labelY}
                  textAnchor="middle"
                  className="fill-white text-[15px] font-black pointer-events-none"
                  style={{ textShadow: "0 1px 3px rgba(0,0,0,0.45)" }}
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
                        x="-21"
                        y="-6.5"
                        width="42"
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
                        🚪 {b.totalSpaces}
                      </text>
                    </g>
                  )}
                </g>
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
      <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-3 flex-wrap text-slate-600 dark:text-slate-300 font-medium">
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

        {hovered && (
          <div className="text-slate-700 dark:text-slate-200 font-semibold">
            {`${hovered.name} · ${hovered.freeRooms}/${hovered.totalRooms} libere`}
          </div>
        )}
      </div>
    </div>
  );
}
