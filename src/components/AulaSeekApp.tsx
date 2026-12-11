"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import type { BuildingPolygon, RoomStatus, ScheduleResponse } from "@/lib/types";
import { computeScheduleAt, type StaticSnapshot } from "@/lib/staticSchedule";
import CampusMap from "./CampusMap";
import BuildingFloorPlan from "./BuildingFloorPlan";
import RoomDetailModal from "./RoomDetailModal";
import OccupancyChart from "./OccupancyChart";
import {
  Map,
  DoorOpen,
  Search,
  Star,
  Clock,
  Sun,
  Moon,
  Building2,
  Users,
  Calendar,
  RotateCcw,
  BookOpen,
  User,
  BarChart3,
} from "lucide-react";

interface AulaSeekAppProps {
  snapshot: StaticSnapshot;
  buildingsConfig: BuildingPolygon[];
}

type TabKey = "map" | "free" | "all" | "occupancy";
type StatusFilter = "all" | "free" | "occupied" | "favorites";

function formatFreeBadge(room: RoomStatus): string {
  if (room.status === "occupied") {
    return `Fino alle ${room.currentLesson?.endTime ?? ""}`;
  }
  if (room.freeMinutes === null) return "Libera tutto il giorno";
  if (room.freeMinutes < 60) return `Libera ${room.freeMinutes} min`;
  const h = Math.floor(room.freeMinutes / 60);
  const m = room.freeMinutes % 60;
  return m > 0 ? `Libera ${h}h ${m}m` : `Libera ${h}h`;
}

function getNowRome(): { date: string; time: string } {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Rome",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const [date, time] = fmt.format(now).split(" ");
  return { date, time };
}

export default function AulaSeekApp({
  snapshot,
  buildingsConfig,
}: AulaSeekAppProps) {
  const [date, setDate] = useState<string>("2026-12-09");
  const [time, setTime] = useState<string>("11:00");
  const [isCustomTime, setIsCustomTime] = useState<boolean>(false);
  const loading = false;

  // Hydrate live Rome date & time on client mount
  useEffect(() => {
    const now = getNowRome();
    setDate(now.date);
    setTime(now.time);
  }, []);

  const schedule: ScheduleResponse = useMemo(
    () => computeScheduleAt(snapshot, buildingsConfig, date, time),
    [snapshot, buildingsConfig, date, time]
  );

  const [activeTab, setActiveTab] = useState<TabKey>("map");
  const [selectedBuildingId, setSelectedBuildingId] = useState<string>(
    buildingsConfig[0]?.id ?? "ed2"
  );
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [buildingFilter, setBuildingFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const [favorites, setFavorites] = useState<string[]>([]);
  const [darkMode, setDarkMode] = useState<boolean>(false);

  // Hydrate favorites & theme from localStorage
  useEffect(() => {
    try {
      const savedFavs = localStorage.getItem("aulaseek_favorites");
      if (savedFavs) setFavorites(JSON.parse(savedFavs));
      const savedTheme = localStorage.getItem("aulaseek_theme");
      const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      const shouldDark = savedTheme ? savedTheme === "dark" : prefersDark;
      setDarkMode(shouldDark);
      document.documentElement.classList.toggle("dark", shouldDark);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleTheme = () => {
    const next = !darkMode;
    setDarkMode(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("aulaseek_theme", next ? "dark" : "light");
    } catch {
      // ignore
    }
  };

  const toggleFavorite = useCallback((roomId: string) => {
    setFavorites((prev) => {
      const next = prev.includes(roomId)
        ? prev.filter((id) => id !== roomId)
        : [...prev, roomId];
      try {
        localStorage.setItem("aulaseek_favorites", JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const handleDateChange = (newDate: string) => {
    setDate(newDate);
    setIsCustomTime(true);
  };

  const handleTimeChange = (newTime: string) => {
    setTime(newTime);
    setIsCustomTime(true);
  };

  const resetToNow = () => {
    const now = getNowRome();
    setDate(now.date);
    setTime(now.time);
    setIsCustomTime(false);
  };

  const selectedRoom = useMemo(
    () => schedule.rooms.find((r) => r.id === selectedRoomId) ?? null,
    [schedule.rooms, selectedRoomId]
  );

  const selectedBuildingConfig = useMemo(
    () => buildingsConfig.find((b) => b.id === selectedBuildingId) ?? buildingsConfig[0],
    [buildingsConfig, selectedBuildingId]
  );

  const totalFree = useMemo(
    () => schedule.rooms.filter((r) => r.status === "free").length,
    [schedule.rooms]
  );
  const totalOccupied = schedule.rooms.length - totalFree;

  const filteredRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return schedule.rooms.filter((room) => {
      if (buildingFilter !== "all" && room.buildingId !== buildingFilter) return false;
      if (activeTab === "free" && room.status !== "free") return false;
      if (activeTab === "all") {
        if (statusFilter === "free" && room.status !== "free") return false;
        if (statusFilter === "occupied" && room.status !== "occupied") return false;
        if (statusFilter === "favorites" && !favorites.includes(room.id)) return false;
      }
      if (!q) return true;
      const inMeta =
        room.name.toLowerCase().includes(q) ||
        room.buildingName.toLowerCase().includes(q) ||
        room.buildingCode.toLowerCase().includes(q) ||
        room.floor.toLowerCase().includes(q);
      if (inMeta) return true;
      return room.todayLessons.some(
        (l) =>
          l.courseName.toLowerCase().includes(q) ||
          l.teacher.toLowerCase().includes(q) ||
          l.degreeProgram.toLowerCase().includes(q) ||
          l.department.toLowerCase().includes(q)
      );
    });
  }, [schedule.rooms, buildingFilter, activeTab, statusFilter, favorites, searchQuery]);

  // Sort free rooms: longest free time first (null = free all day comes first)
  const sortedFreeRooms = useMemo(() => {
    return [...filteredRooms].sort((a, b) => {
      const aFav = favorites.includes(a.id) ? 1 : 0;
      const bFav = favorites.includes(b.id) ? 1 : 0;
      if (aFav !== bFav) return bFav - aFav;
      const aMin = a.freeMinutes === null ? 9999 : a.freeMinutes;
      const bMin = b.freeMinutes === null ? 9999 : b.freeMinutes;
      return bMin - aMin;
    });
  }, [filteredRooms, favorites]);

  const handleSelectBuilding = useCallback((id: string) => {
    setSelectedBuildingId(id);
  }, []);

  return (
    <div className="min-h-screen pb-24 md:pb-10">
      {/* Alpha Version Banner */}
      <div className="bg-amber-500/15 dark:bg-amber-500/20 border-b border-amber-400/40 dark:border-amber-500/30 text-amber-950 dark:text-amber-200">
        <div className="max-w-6xl mx-auto px-4 py-1 flex items-center justify-center gap-2 text-center text-xs font-semibold">
          <span className="px-2 py-0.5 rounded-md bg-amber-500 text-white font-black text-[10px] tracking-wider uppercase shrink-0">
            VERSIONE ALPHA
          </span>
        </div>
      </div>

      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-white/85 dark:bg-slate-950/85 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-indigo-600 to-blue-600 text-white flex items-center justify-center font-black text-base shadow-sm">
              A
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white leading-none">
                AulaSeek
              </h1>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                UNINA · Monte Sant&apos;Angelo
              </p>
            </div>
          </div>

          {/* Desktop Tab Switcher */}
          <nav className="hidden md:flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
            <TabPill
              active={activeTab === "map"}
              onClick={() => setActiveTab("map")}
              icon={<Map className="w-4 h-4" />}
              label="Mappa & Edifici"
            />
            <TabPill
              active={activeTab === "free"}
              onClick={() => setActiveTab("free")}
              icon={<DoorOpen className="w-4 h-4" />}
              label={`Aule Libere (${totalFree})`}
            />
            <TabPill
              active={activeTab === "all"}
              onClick={() => setActiveTab("all")}
              icon={<Search className="w-4 h-4" />}
              label="Cerca & Orari"
            />
            <TabPill
              active={activeTab === "occupancy"}
              onClick={() => setActiveTab("occupancy")}
              icon={<BarChart3 className="w-4 h-4" />}
              label="Occupazione"
            />
          </nav>

          {/* Theme Toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Cambia tema"
            className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-6xl mx-auto px-4 pt-4 space-y-4">
        {/* Time-Travel & Instant Search Bar */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 shadow-sm space-y-3">
          <div className="flex flex-col md:flex-row md:items-center gap-2.5">
            {/* Search input */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (e.target.value.trim() && activeTab === "map") {
                    setActiveTab("all");
                  }
                }}
                placeholder="Cerca aula, corso o docente..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>

            {/* Date & Time Controls */}
            <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
              <div className="relative flex items-center flex-1 sm:flex-none">
                <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
                <input
                  type="date"
                  value={date}
                  onChange={(e) => handleDateChange(e.target.value)}
                  className="w-full sm:w-auto pl-8 pr-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>

              <div className="relative flex items-center flex-1 sm:flex-none">
                <Clock className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
                <input
                  type="time"
                  value={time}
                  onChange={(e) => handleTimeChange(e.target.value)}
                  className="w-full sm:w-auto pl-8 pr-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>

              <button
                type="button"
                onClick={resetToNow}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                  isCustomTime
                    ? "bg-indigo-600 text-white hover:bg-indigo-700"
                    : "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Adesso
              </button>
            </div>
          </div>

          {/* Live Summary Strip */}
          <div className="flex items-center justify-between flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-xs">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="font-bold text-slate-800 dark:text-slate-100">
                Complesso MSA: 3.982 stanze totali · 151 aule
              </span>
              <span className="text-slate-300 dark:text-slate-600">—</span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                {totalFree} libere
              </span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-rose-700 dark:text-rose-400">
                <span className="h-2 w-2 rounded-full bg-rose-500" />
                {totalOccupied} occupate
              </span>
              <span className="text-slate-500 dark:text-slate-400 hidden sm:inline">
                · {schedule.totalLessonsToday} lezioni oggi
              </span>
            </div>
            {loading && (
              <span className="text-indigo-600 dark:text-indigo-400 font-semibold animate-pulse">
                Aggiornamento...
              </span>
            )}
          </div>
        </section>

        {/* TAB 1: MAPPA & EDIFICI */}
        {activeTab === "map" && (
          <div className="space-y-4">
            {/* Building Quick Chips */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {schedule.buildings.map((b) => {
                const active = b.id === selectedBuildingId;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setSelectedBuildingId(b.id)}
                    className={`shrink-0 flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                      active
                        ? "bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white shadow-sm"
                        : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: b.color }}
                    />
                    <span>{b.shortName}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                        active
                          ? "bg-white/20 dark:bg-slate-900/15"
                          : "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                      }`}
                    >
                      {b.freeRooms}/{b.totalRooms}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Interactive Campus Map */}
            <CampusMap
              buildings={schedule.buildings}
              selectedBuildingId={selectedBuildingId}
              onSelectBuilding={handleSelectBuilding}
            />

            {/* Interactive SVG Floorplan for Selected Building */}
            {selectedBuildingConfig && (
              <BuildingFloorPlan
                building={selectedBuildingConfig}
                rooms={schedule.rooms.filter((r) => r.buildingId === selectedBuildingConfig.id)}
                selectedRoomId={selectedRoomId}
                onSelectRoom={(r) => setSelectedRoomId(r.id)}
              />
            )}
          </div>
        )}

        {/* TAB 2: AULE LIBERE */}
        {activeTab === "free" && (
          <div className="space-y-4">
            <BuildingFilterBar
              buildings={schedule.buildings}
              selected={buildingFilter}
              onChange={setBuildingFilter}
            />
            {sortedFreeRooms.length === 0 ? (
              <EmptyState text="Nessuna aula libera corrisponde ai filtri selezionati." />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {sortedFreeRooms.map((room) => (
                  <RoomCard
                    key={room.id}
                    room={room}
                    isFavorite={favorites.includes(room.id)}
                    onToggleFavorite={toggleFavorite}
                    onSelect={() => setSelectedRoomId(room.id)}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: CERCA & ORARI */}
        {activeTab === "all" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    ["all", "Tutte"],
                    ["occupied", "In corso"],
                    ["free", "Libere"],
                    ["favorites", `Preferite (${favorites.length})`],
                  ] as [StatusFilter, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setStatusFilter(key)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                      statusFilter === key
                        ? "bg-indigo-600 text-white shadow-sm"
                        : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <BuildingFilterBar
              buildings={schedule.buildings}
              selected={buildingFilter}
              onChange={setBuildingFilter}
            />

            {filteredRooms.length === 0 ? (
              <EmptyState text="Nessuna aula o lezione trovata per questa ricerca." />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredRooms.map((room) => (
                  <RoomCard
                    key={room.id}
                    room={room}
                    isFavorite={favorites.includes(room.id)}
                    onToggleFavorite={toggleFavorite}
                    onSelect={() => setSelectedRoomId(room.id)}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: OCCUPAZIONE AULE */}
        {activeTab === "occupancy" && (
          <OccupancyChart
            date={date}
            time={time}
            buildings={schedule.buildings}
            buildingsConfig={buildingsConfig}
            snapshot={snapshot}
            onSelectDate={handleDateChange}
            onJumpToMapAtTime={(targetTime, targetBuildingId) => {
              handleTimeChange(targetTime);
              if (targetBuildingId) setSelectedBuildingId(targetBuildingId);
              setActiveTab("map");
            }}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 px-2 py-2 flex items-center justify-around">
        <MobileNavBtn
          active={activeTab === "map"}
          onClick={() => setActiveTab("map")}
          icon={<Map className="w-5 h-5" />}
          label="Mappa"
        />
        <MobileNavBtn
          active={activeTab === "free"}
          onClick={() => setActiveTab("free")}
          icon={<DoorOpen className="w-5 h-5" />}
          label="Libere"
        />
        <MobileNavBtn
          active={activeTab === "all"}
          onClick={() => setActiveTab("all")}
          icon={<Search className="w-5 h-5" />}
          label="Cerca"
        />
        <MobileNavBtn
          active={activeTab === "occupancy"}
          onClick={() => setActiveTab("occupancy")}
          icon={<BarChart3 className="w-5 h-5" />}
          label="Occupazione"
        />
      </nav>

      {/* Room Detail Modal */}
      <RoomDetailModal
        room={selectedRoom}
        snapshot={snapshot}
        buildingsConfig={buildingsConfig}
        isFavorite={selectedRoom ? favorites.includes(selectedRoom.id) : false}
        onToggleFavorite={toggleFavorite}
        onClose={() => setSelectedRoomId(null)}
        selectedDate={schedule.date}
        selectedTime={schedule.time}
      />
    </div>
  );
}

function TabPill({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
        active
          ? "bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-xs"
          : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

function MobileNavBtn({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-col items-center gap-0.5 px-4 py-1 rounded-xl text-[11px] font-bold transition cursor-pointer ${
        active
          ? "text-indigo-600 dark:text-indigo-400"
          : "text-slate-500 dark:text-slate-400"
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

function BuildingFilterBar({
  buildings,
  selected,
  onChange,
}: {
  buildings: ScheduleResponse["buildings"];
  selected: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
      <button
        type="button"
        onClick={() => onChange("all")}
        className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
          selected === "all"
            ? "bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white"
            : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800"
        }`}
      >
        Tutti gli edifici
      </button>
      {buildings.map((b) => (
        <button
          key={b.id}
          type="button"
          onClick={() => onChange(b.id)}
          className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
            selected === b.id
              ? "bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white"
              : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800"
          }`}
        >
          {b.code} · {b.shortName}
        </button>
      ))}
    </div>
  );
}

function RoomCard({
  room,
  isFavorite,
  onToggleFavorite,
  onSelect,
}: {
  room: RoomStatus;
  isFavorite: boolean;
  onToggleFavorite: (id: string) => void;
  onSelect: () => void;
}) {
  const isOccupied = room.status === "occupied";
  return (
    <div
      onClick={onSelect}
      className="group rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 hover:border-indigo-400 dark:hover:border-indigo-500 hover:shadow-md transition cursor-pointer flex flex-col justify-between gap-3"
    >
      <div>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition">
                {room.name}
              </h3>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                  isOccupied
                    ? "bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300"
                    : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                }`}
              >
                {formatFreeBadge(room)}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-2">
              <span className="inline-flex items-center gap-1">
                <Building2 className="w-3.5 h-3.5" />
                {room.buildingCode}
              </span>
              <span>·</span>
              <span>{room.floor}</span>
              {room.capacity > 0 && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-0.5">
                    <Users className="w-3 h-3" />
                    {room.capacity}
                  </span>
                </>
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(room.id);
            }}
            aria-label="Preferito"
            className="p-1.5 rounded-lg text-slate-400 hover:text-amber-500 transition cursor-pointer"
          >
            <Star className={`w-4 h-4 ${isFavorite ? "fill-amber-400 text-amber-400" : ""}`} />
          </button>
        </div>

        {/* Lesson preview */}
        {isOccupied && room.currentLesson ? (
          <div className="mt-3 rounded-xl bg-rose-50/70 dark:bg-rose-950/25 border border-rose-200/70 dark:border-rose-900/50 p-2.5">
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100 line-clamp-2">
              {room.currentLesson.courseName}
            </p>
            <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400 flex-wrap">
              <span className="inline-flex items-center gap-1 font-semibold text-rose-700 dark:text-rose-300">
                <Clock className="w-3 h-3" />
                {room.currentLesson.startTime}–{room.currentLesson.endTime}
              </span>
              {room.currentLesson.teacher && (
                <span className="inline-flex items-center gap-1 truncate max-w-[160px]">
                  <User className="w-3 h-3" />
                  {room.currentLesson.teacher}
                </span>
              )}
            </div>
          </div>
        ) : room.nextLesson ? (
          <div className="mt-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60 p-2.5">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Prossima alle {room.nextLesson.startTime}
            </p>
            <p className="text-xs font-bold text-slate-800 dark:text-slate-200 line-clamp-1 mt-0.5">
              {room.nextLesson.courseName}
            </p>
          </div>
        ) : (
          <div className="mt-3 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-900/40 p-2.5 text-xs text-emerald-700 dark:text-emerald-300 font-medium">
            Nessun&apos;altra lezione prevista oggi
          </div>
        )}
      </div>

      <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800/80">
        <span className="inline-flex items-center gap-1">
          <BookOpen className="w-3 h-3" />
          {room.todayLessons.length} lezioni oggi
        </span>
        <span className="font-semibold text-indigo-600 dark:text-indigo-400 group-hover:underline">
          Dettagli →
        </span>
      </div>
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
      {text}
    </div>
  );
}
