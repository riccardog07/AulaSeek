"use client";

import { useState, useEffect, useMemo, useCallback, useDeferredValue, useRef, memo, startTransition } from "react";
import dynamic from "next/dynamic";
import type { BuildingPolygon, FloorViewpoint, RoomStatus, ScheduleResponse } from "@/lib/types";
import {
  computeScheduleAt,
  searchUpcomingLessons,
  type StaticSnapshot,
  type UpcomingLessonMatch,
} from "@/lib/staticSchedule";
import CampusMap from "./CampusMap";
import BuildingFloorPlan from "./BuildingFloorPlan";
import type { StudioDetailTarget } from "./StudioDetailModal";

const RoomDetailModal = dynamic(() => import("./RoomDetailModal"), { ssr: false });
const StudioDetailModal = dynamic(() => import("./StudioDetailModal"), { ssr: false });
const MetroModal = dynamic(() => import("./MetroModal"), { ssr: false });
const OnboardingModal = dynamic(() => import("./OnboardingModal"), { ssr: false });
import {
  Map,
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
  HelpCircle,
} from "lucide-react";

interface AulaSeekAppProps {
  snapshot: StaticSnapshot;
  buildingsConfig: BuildingPolygon[];
  campusViewpoints?: FloorViewpoint[];
}

type TabKey = "map" | "all";
type StatusFilter = "all" | "free" | "occupied" | "favorites" | "studios";

interface StudioSearchMatch {
  spaceId: string;
  label: string;
  category: string;
  kind: string;
  officeHours?: string;
  email?: string;
  buildingId: string;
  buildingCode: string;
  buildingName: string;
  buildingColor: string;
  floorId: string;
  floorLabel: string;
  searchText: string;
  lowLabel: string;
  lowCategory: string;
}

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
  campusViewpoints = [],
}: AulaSeekAppProps) {
  const [date, setDate] = useState<string>("2026-12-09");
  const [time, setTime] = useState<string>("11:00");
  const [isCustomTime, setIsCustomTime] = useState<boolean>(false);
  const [showMobileTimeControls, setShowMobileTimeControls] = useState<boolean>(false);
  const loading = false;

  // Hydrate live Rome date & time on client mount and auto-refresh every minute when live
  useEffect(() => {
    const syncNow = () => {
      const now = getNowRome();
      setDate(now.date);
      setTime(now.time);
    };
    if (!isCustomTime) {
      syncNow();
    }
    const timer = window.setInterval(() => {
      if (!isCustomTime) syncNow();
    }, 60_000);
    const onVis = () => {
      if (!document.hidden && !isCustomTime) syncNow();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [isCustomTime]);

  const schedule: ScheduleResponse = useMemo(
    () => computeScheduleAt(snapshot, buildingsConfig, date, time),
    [snapshot, buildingsConfig, date, time]
  );

  const [activeTab, setActiveTab] = useState<TabKey>("map");
  const [selectedBuildingId, setSelectedBuildingId] = useState<string>(
    buildingsConfig[0]?.id ?? "ed2"
  );
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [selectedStudio, setSelectedStudio] = useState<StudioDetailTarget | null>(null);
  const [focusTarget, setFocusTarget] = useState<{
    floorId: string;
    spaceId: string;
    nonce: number;
  } | null>(null);
  const [showMetroModal, setShowMetroModal] = useState<boolean>(false);
  const [showOnboarding, setShowOnboarding] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [debouncedQuery, setDebouncedQuery] = useState<string>("");
  const deferredBuildingId = useDeferredValue(selectedBuildingId);
  const [buildingFilter, setBuildingFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [visibleRoomCount, setVisibleRoomCount] = useState<number>(18);
  const [visibleStudioCount, setVisibleStudioCount] = useState<number>(18);
  const [visibleLessonCount, setVisibleLessonCount] = useState<number>(12);
  const loadMoreRoomsRef = useRef<HTMLDivElement | null>(null);
  const loadMoreStudiosRef = useRef<HTMLDivElement | null>(null);
  const loadMoreLessonsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (searchQuery.trim() === "") {
      setDebouncedQuery("");
      return;
    }
    const timer = window.setTimeout(() => {
      startTransition(() => {
        setDebouncedQuery(searchQuery);
      });
    }, 130);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const [favorites, setFavorites] = useState<string[]>([]);
  const favoritesSet = useMemo(() => new Set(favorites), [favorites]);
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
      if (!localStorage.getItem("aulaseek_onboarding_seen_v1")) {
        setShowOnboarding(true);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const dismissOnboarding = useCallback(() => {
    setShowOnboarding(false);
    try {
      localStorage.setItem("aulaseek_onboarding_seen_v1", "1");
    } catch {
      // ignore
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

  const selectedRoom = useMemo(() => {
    if (selectedRoomId === "AULA_PI_GRECO") {
      const piLesson = {
        id: -314,
        roomId: "AULA_PI_GRECO",
        roomName: "Aula π",
        buildingId: "ed6",
        buildingName: "Fisica (Ed. 6)",
        date,
        dayOfWeek: 0,
        startTime: "03:14",
        endTime: "03:15",
        courseName: "[REDACTED]",
        degreeProgram: "",
        teacher: "[REDACTED]",
        department: "Fisica",
        lessonType: "Lezione",
      };
      const isCursedHour = time === "03:14";
      return {
        id: "AULA_PI_GRECO",
        name: "Aula π",
        buildingId: "ed6",
        buildingCode: "Ed. 6",
        buildingName: "Fisica (Ed. 6)",
        floor: "Piano -1",
        capacity: 314,
        roomType: "Aula",
        status: (isCursedHour ? "occupied" : "free") as "free" | "occupied",
        currentLesson: isCursedHour ? piLesson : null,
        nextLesson: !isCursedHour && time < "03:14" ? piLesson : null,
        freeUntil: !isCursedHour && time < "03:14" ? "03:14" : null,
        freeMinutes: null,
        todayLessons: [piLesson],
      };
    }
    return schedule.rooms.find((r) => r.id === selectedRoomId) ?? null;
  }, [schedule.rooms, selectedRoomId, date, time]);

  const selectedBuildingConfig = useMemo(
    () => buildingsConfig.find((b) => b.id === deferredBuildingId) ?? buildingsConfig[0],
    [buildingsConfig, deferredBuildingId]
  );

  const selectedBuildingRooms = useMemo(
    () =>
      selectedBuildingConfig
        ? schedule.rooms.filter((r) => r.buildingId === selectedBuildingConfig.id)
        : [],
    [schedule.rooms, selectedBuildingConfig]
  );

  const totalFree = useMemo(
    () => schedule.rooms.filter((r) => r.status === "free").length,
    [schedule.rooms]
  );
  const totalOccupied = schedule.rooms.length - totalFree;
  const totalPhotos = useMemo(() => {
    const floorPhotos = buildingsConfig.reduce(
      (sum, b) => sum + b.floors.reduce((fSum, fl) => fSum + (fl.viewpoints?.length ?? 0), 0),
      0
    );
    return floorPhotos + campusViewpoints.length;
  }, [buildingsConfig, campusViewpoints]);

  const allStudios = useMemo<StudioSearchMatch[]>(() => {
    const out: StudioSearchMatch[] = [];
    for (const b of buildingsConfig) {
      for (const fl of b.floors) {
        for (const sp of fl.spaces ?? []) {
          if (sp.kind === "wc") continue;
          const cat = (sp.category ?? "").trim();
          const lbl = (sp.label ?? "").trim();
          if (!lbl && !cat) continue;
          out.push({
            spaceId: sp.id,
            label: lbl,
            category: cat,
            kind: sp.kind,
            officeHours: sp.officeHours,
            email: sp.email,
            buildingId: b.id,
            buildingCode: b.shortName,
            buildingName: b.name,
            buildingColor: b.color,
            floorId: fl.id,
            floorLabel: fl.label,
            searchText: `${lbl} ${cat} ${sp.officeHours ?? ""} ${sp.email ?? ""} ${b.shortName} ${b.name} ${fl.label}`.toLowerCase(),
            lowLabel: lbl.toLowerCase(),
            lowCategory: cat.toLowerCase(),
          });
        }
      }
    }
    return out;
  }, [buildingsConfig]);

  const studioMatches = useMemo<StudioSearchMatch[]>(() => {
    const q = debouncedQuery.trim().toLowerCase();
    const isStudiosMode = statusFilter === "studios";
    if (!isStudiosMode && q.length < 2) return [];

    const tokens = q.split(/\s+/).filter(Boolean);
    const matches = allStudios.filter((s) => {
      if (buildingFilter !== "all" && s.buildingId !== buildingFilter) return false;
      if (isStudiosMode && tokens.length === 0) {
        if (s.officeHours) return true;
        if (s.kind !== "office") return false;
        if (
          s.lowLabel === "studi" ||
          s.lowCategory === "studi docenti" ||
          s.lowCategory === "studi professori"
        ) {
          return false;
        }
        return true;
      }
      return tokens.every((t) => s.searchText.includes(t));
    });
    if (isStudiosMode) {
      matches.sort((a, b) => Number(Boolean(b.officeHours)) - Number(Boolean(a.officeHours)));
    }
    return matches.slice(0, isStudiosMode ? 140 : 24);
  }, [allStudios, debouncedQuery, buildingFilter, statusFilter]);

  const handleJumpToStudio = useCallback((m: StudioSearchMatch) => {
    setSelectedBuildingId(m.buildingId);
    setFocusTarget({ floorId: m.floorId, spaceId: m.spaceId, nonce: Date.now() });
    setActiveTab("map");
  }, []);

  const upcomingLessonMatches = useMemo(() => {
    if (debouncedQuery.trim().length < 2) return [];
    return searchUpcomingLessons(
      snapshot,
      buildingsConfig,
      debouncedQuery,
      date,
      time,
      buildingFilter
    );
  }, [snapshot, buildingsConfig, debouncedQuery, date, time, buildingFilter]);

  const filteredRooms = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    return schedule.rooms.filter((room) => {
      if (buildingFilter !== "all" && room.buildingId !== buildingFilter) return false;
      if (activeTab === "all") {
        if (statusFilter === "free" && room.status !== "free") return false;
        if (statusFilter === "occupied" && room.status !== "occupied") return false;
        if (statusFilter === "favorites" && !favoritesSet.has(room.id)) return false;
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
  }, [schedule.rooms, buildingFilter, activeTab, statusFilter, favoritesSet, debouncedQuery]);

  // Reset progressive list slices when filters/query/tab change
  useEffect(() => {
    setVisibleRoomCount(18);
    setVisibleStudioCount(18);
    setVisibleLessonCount(12);
  }, [activeTab, statusFilter, buildingFilter, debouncedQuery]);

  useEffect(() => {
    if (activeTab !== "all" || visibleRoomCount >= filteredRooms.length) return;
    const node = loadMoreRoomsRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          startTransition(() => {
            setVisibleRoomCount((c) => Math.min(filteredRooms.length, c + 18));
          });
        }
      },
      { rootMargin: "400px" }
    );
    io.observe(node);
    return () => io.disconnect();
  }, [activeTab, visibleRoomCount, filteredRooms.length]);

  useEffect(() => {
    if (activeTab !== "all" || visibleStudioCount >= studioMatches.length) return;
    const node = loadMoreStudiosRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          startTransition(() => {
            setVisibleStudioCount((c) => Math.min(studioMatches.length, c + 18));
          });
        }
      },
      { rootMargin: "400px" }
    );
    io.observe(node);
    return () => io.disconnect();
  }, [activeTab, visibleStudioCount, studioMatches.length]);

  useEffect(() => {
    if (activeTab !== "all" || visibleLessonCount >= upcomingLessonMatches.length) return;
    const node = loadMoreLessonsRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          startTransition(() => {
            setVisibleLessonCount((c) => Math.min(upcomingLessonMatches.length, c + 24));
          });
        }
      },
      { rootMargin: "400px" }
    );
    io.observe(node);
    return () => io.disconnect();
  }, [activeTab, visibleLessonCount, upcomingLessonMatches.length]);

  const handleSelectBuilding = useCallback((id: string) => {
    setFocusTarget(null);
    setSelectedBuildingId(id);
  }, []);

  const handleSelectRoomById = useCallback((id: string) => {
    setSelectedRoomId(id);
  }, []);

  const handleSelectRoomObj = useCallback((r: RoomStatus) => {
    setSelectedRoomId(r.id);
  }, []);

  const handleSelectMetro = useCallback(() => {
    setShowMetroModal(true);
  }, []);

  const handleCloseRoomModal = useCallback(() => {
    setSelectedRoomId(null);
  }, []);

  const handleCloseStudioModal = useCallback(() => {
    setSelectedStudio(null);
  }, []);

  const handleJumpToStudioFromModal = useCallback((st: StudioDetailTarget) => {
    setSelectedStudio(null);
    setSelectedBuildingId(st.buildingId);
    setFocusTarget({ floorId: st.floorId, spaceId: st.spaceId, nonce: Date.now() });
    setActiveTab("map");
  }, []);

  const visibleRooms = useMemo(
    () => filteredRooms.slice(0, visibleRoomCount),
    [filteredRooms, visibleRoomCount]
  );

  const visibleStudios = useMemo(
    () => studioMatches.slice(0, visibleStudioCount),
    [studioMatches, visibleStudioCount]
  );

  const visibleLessons = useMemo(
    () => upcomingLessonMatches.slice(0, visibleLessonCount),
    [upcomingLessonMatches, visibleLessonCount]
  );

  return (
    <div className="relative min-h-screen pb-24 md:pb-10">
      {/* Static GPU-composited ambient backdrop */}
      <div
        aria-hidden="true"
        className="ambient-backdrop pointer-events-none fixed inset-0 -z-10"
      />

      {/* Alpha Version Banner */}
      <div className="bg-amber-500/15 dark:bg-amber-500/20 border-b border-amber-400/40 dark:border-amber-500/30 text-amber-950 dark:text-amber-200">
        <div className="max-w-6xl mx-auto px-4 py-1 flex items-center justify-center gap-2 text-center text-xs font-semibold">
          <span className="px-2 py-0.5 rounded-md bg-amber-500 text-white font-black text-[10px] tracking-wider uppercase shrink-0">
            VERSIONE ALPHA
          </span>
        </div>
      </div>

      {/* Top Navbar */}
      <header className="sticky top-0 z-30 glass-header">
        <div className="max-w-6xl mx-auto px-3 sm:px-4 py-2 md:py-3 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 md:h-9 md:w-9 rounded-xl bg-gradient-to-br from-indigo-600 to-blue-600 text-white flex items-center justify-center font-black text-sm md:text-base shadow-sm">
              A
            </div>
            <div>
              <h1 className="text-base md:text-lg font-extrabold tracking-tight text-slate-900 dark:text-white leading-none">
                AulaSeek
              </h1>
              <p className="text-[11px] md:text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                UNINA · Monte Sant&apos;Angelo
              </p>
            </div>
          </div>

          {/* Desktop Tab Switcher */}
          <nav className="hidden md:flex items-center gap-1 p-1 rounded-2xl glass-pill">
            <TabPill
              active={activeTab === "map"}
              onClick={() => setActiveTab("map")}
              icon={<Map className="w-4 h-4" />}
              label="Mappa & Edifici"
            />
            <TabPill
              active={activeTab === "all"}
              onClick={() => setActiveTab("all")}
              icon={<Search className="w-4 h-4" />}
              label="Cerca & Orari"
            />
          </nav>

          {/* Help & Theme Toggle */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowOnboarding(true)}
              aria-label="Guida rapida"
              title="Guida rapida"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full glass-pill text-slate-600 dark:text-slate-300 transition cursor-pointer"
            >
              <HelpCircle className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Cambia tema"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full glass-pill text-slate-700 dark:text-slate-200 transition cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-6xl mx-auto px-3 sm:px-4 pt-3 md:pt-4 space-y-3 md:space-y-4">
        {/* Time-Travel & Instant Search Bar */}
        <section className="rounded-3xl glass-panel p-2.5 sm:p-4 space-y-2.5 md:space-y-3">
          <div className="flex flex-col md:flex-row md:items-center gap-2">
            {/* Search input + Mobile compact time pill */}
            <div className="flex items-center gap-2 flex-1">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    if (e.target.value.trim() && activeTab === "map") {
                      setActiveTab("all");
                    }
                  }}
                  placeholder="Cerca aula, corso, prof..."
                  className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-2xl glass-input text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>

              {/* Mobile expandable Date/Time pill */}
              <button
                type="button"
                onClick={() => setShowMobileTimeControls((v) => !v)}
                className={`md:hidden shrink-0 min-h-[42px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                  isCustomTime
                    ? "bg-indigo-600 border-indigo-600 text-white"
                    : showMobileTimeControls
                    ? "bg-slate-900 dark:bg-white border-slate-900 dark:border-white text-white dark:text-slate-900"
                    : "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300"
                }`}
              >
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isCustomTime ? `${date.slice(8, 10)}/${date.slice(5, 7)} · ${time}` : `Oggi · ${time}`}
                </span>
              </button>
            </div>

            {/* Date & Time Controls (always visible on md+, expandable drawer on mobile) */}
            <div
              className={`${
                showMobileTimeControls ? "flex" : "hidden md:flex"
              } items-center gap-2 flex-wrap sm:flex-nowrap`}
            >
              <div className="relative flex items-center flex-1 sm:flex-none">
                <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
                <input
                  type="date"
                  value={date}
                  onChange={(e) => handleDateChange(e.target.value)}
                  className="w-full sm:w-auto min-h-[40px] pl-8 pr-2.5 py-2 rounded-2xl glass-input text-xs md:text-sm font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>

              <div className="relative flex items-center flex-1 sm:flex-none">
                <Clock className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
                <input
                  type="time"
                  value={time}
                  onChange={(e) => handleTimeChange(e.target.value)}
                  className="w-full sm:w-auto min-h-[40px] pl-8 pr-2.5 py-2 rounded-2xl glass-input text-xs md:text-sm font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  resetToNow();
                  setShowMobileTimeControls(false);
                }}
                className={`min-h-[40px] inline-flex items-center gap-1.5 px-3 md:px-3.5 py-2 rounded-xl text-xs md:text-sm font-bold transition cursor-pointer ${
                  isCustomTime
                    ? "bg-indigo-600 text-white hover:bg-indigo-700"
                    : "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5 md:w-4 md:h-4" />
                Adesso
              </button>
            </div>
          </div>

          {/* Live Summary Strip */}
          <div className="flex items-center justify-between flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-xs md:text-sm">
            <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
              <span className="hidden sm:inline font-bold text-slate-800 dark:text-slate-100">
                Complesso MSA: 3.982 stanze totali · 151 aule
              </span>
              <span className="sm:hidden font-bold text-slate-800 dark:text-slate-100">
                MSA · 151 aule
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
              {totalPhotos > 0 && (
                <span className="inline-flex items-center gap-1 font-semibold text-cyan-700 dark:text-cyan-400">
                  · 📷 {totalPhotos}
                </span>
              )}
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
          <div className="space-y-3 md:space-y-4">
            {/* Building Quick Chips */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-3 px-3 sm:mx-0 sm:px-0">
              {schedule.buildings.map((b) => {
                const active = b.id === selectedBuildingId;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => handleSelectBuilding(b.id)}
                    className={`shrink-0 min-h-[40px] flex items-center gap-2 px-3.5 py-2 rounded-2xl text-xs md:text-sm font-semibold transition cursor-pointer ${
                      active
                        ? "bg-slate-900 dark:bg-white text-white dark:text-slate-900 border border-slate-900 dark:border-white shadow-sm"
                        : "glass-pill text-slate-700 dark:text-slate-200"
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: b.color }}
                    />
                    <span>{b.shortName}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] md:text-xs font-bold ${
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
              onSelectMetro={handleSelectMetro}
              viewpoints={campusViewpoints}
            />

            {/* Interactive SVG Floorplan for Selected Building */}
            {selectedBuildingConfig && (
              <BuildingFloorPlan
                key={selectedBuildingConfig.id}
                building={selectedBuildingConfig}
                rooms={selectedBuildingRooms}
                selectedRoomId={selectedRoomId}
                onSelectRoom={handleSelectRoomObj}
                onSelectStudio={setSelectedStudio}
                focusTarget={focusTarget}
              />
            )}
          </div>
        )}

        {/* TAB 2: CERCA & ORARI */}
        {activeTab === "all" && (
          <div className="space-y-4">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-3 px-3 sm:mx-0 sm:px-0">
              {(
                [
                  ["all", "Tutte"],
                  ["occupied", "In corso"],
                  ["free", "Libere"],
                  ["favorites", `Preferite (${favorites.length})`],
                  ["studios", "Studi prof"],
                ] as [StatusFilter, string][]
              ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setStatusFilter(key)}
                    className={`shrink-0 min-h-[40px] px-3.5 py-2 rounded-2xl text-xs md:text-sm font-semibold transition cursor-pointer ${
                      statusFilter === key
                        ? "bg-indigo-600 text-white shadow-sm"
                        : "glass-pill text-slate-700 dark:text-slate-200"
                    }`}
                  >
                  {label}
                </button>
              ))}
            </div>

            <BuildingFilterBar
              buildings={schedule.buildings}
              selected={buildingFilter}
              onChange={setBuildingFilter}
            />

            {studioMatches.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Studi professori ({studioMatches.length})
                  </h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {visibleStudios.map((m) => (
                    <div
                      key={`${m.buildingId}-${m.floorId}-${m.spaceId}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        if (m.officeHours) {
                          setSelectedStudio({
                            spaceId: m.spaceId,
                            label: m.label,
                            category: m.category,
                            officeHours: m.officeHours,
                            email: m.email,
                            buildingId: m.buildingId,
                            buildingCode: m.buildingCode,
                            buildingName: m.buildingName,
                            buildingColor: m.buildingColor,
                            floorId: m.floorId,
                            floorLabel: m.floorLabel,
                          });
                        } else {
                          handleJumpToStudio(m);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          if (m.officeHours) {
                            setSelectedStudio({
                              spaceId: m.spaceId,
                              label: m.label,
                              category: m.category,
                              officeHours: m.officeHours,
                              email: m.email,
                              buildingId: m.buildingId,
                              buildingCode: m.buildingCode,
                              buildingName: m.buildingName,
                              buildingColor: m.buildingColor,
                              floorId: m.floorId,
                              floorLabel: m.floorLabel,
                            });
                          } else {
                            handleJumpToStudio(m);
                          }
                        }
                      }}
                      className="rounded-3xl glass-card perf-list-card p-4 cursor-pointer flex flex-col justify-between gap-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: m.buildingColor }}
                            />
                            <h3 className="font-extrabold text-slate-900 dark:text-white text-sm truncate">
                              {m.category || m.label}
                            </h3>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1.5 flex-wrap">
                            <Building2 className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {m.buildingCode} · {m.floorLabel}
                            </span>
                            <span>•</span>
                            <span className="font-semibold text-slate-700 dark:text-slate-300">
                              Studio {m.label}
                            </span>
                          </p>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 shrink-0">
                          {m.officeHours ? "Ricevimento" : "Studio"}
                        </span>
                      </div>

                      {m.officeHours && (
                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2 text-xs">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-600 dark:text-indigo-400 min-w-0">
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{m.officeHours}</span>
                          </span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                {visibleStudioCount < studioMatches.length && (
                  <div ref={loadMoreStudiosRef} className="h-1" aria-hidden="true" />
                )}
              </div>
            )}

            {statusFilter === "studios" ? (
              studioMatches.length === 0 ? (
                <EmptyState text="Nessuno studio trovato per questa ricerca." />
              ) : null
            ) : (
              <>
                {upcomingLessonMatches.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Prossime lezioni ({upcomingLessonMatches.length})
                      </h2>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {visibleLessons.map((m, idx) => (
                        <UpcomingLessonCard
                          key={`${m.roomId}-${m.courseName}-${idx}`}
                          match={m}
                          onSelectRoomId={handleSelectRoomById}
                        />
                      ))}
                    </div>
                    {visibleLessonCount < upcomingLessonMatches.length && (
                      <div ref={loadMoreLessonsRef} className="h-1" aria-hidden="true" />
                    )}
                  </div>
                )}

                {studioMatches.length === 0 &&
                upcomingLessonMatches.length === 0 &&
                filteredRooms.length === 0 ? (
                  <EmptyState text="Nessuna aula, lezione o studio trovato per questa ricerca." />
                ) : filteredRooms.length > 0 ? (
                  <div className="space-y-2.5">
                    {(upcomingLessonMatches.length > 0 || studioMatches.length > 0) && (
                      <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Aule ({filteredRooms.length})
                      </h2>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {visibleRooms.map((room) => (
                        <RoomCard
                          key={room.id}
                          room={room}
                          isFavorite={favoritesSet.has(room.id)}
                          onToggleFavorite={toggleFavorite}
                          onSelectRoomId={handleSelectRoomById}
                        />
                      ))}
                    </div>
                    {visibleRoomCount < filteredRooms.length && (
                      <div ref={loadMoreRoomsRef} className="h-1" aria-hidden="true" />
                    )}
                  </div>
                ) : null}
              </>
            )}
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 glass-bottom-nav px-3 pt-1.5 pb-[calc(0.5rem+env(safe-area-inset-bottom))] flex items-center justify-around gap-2">
        <MobileNavBtn
          active={activeTab === "map"}
          onClick={() => setActiveTab("map")}
          icon={<Map className="w-5 h-5" />}
          label="Mappa"
        />
        <MobileNavBtn
          active={activeTab === "all"}
          onClick={() => setActiveTab("all")}
          icon={<Search className="w-5 h-5" />}
          label="Cerca"
        />
      </nav>

      {/* Room Detail Modal */}
      {selectedRoom && (
        <RoomDetailModal
          room={selectedRoom}
          snapshot={snapshot}
          buildingsConfig={buildingsConfig}
          isFavorite={favoritesSet.has(selectedRoom.id)}
          onToggleFavorite={toggleFavorite}
          onClose={handleCloseRoomModal}
          selectedDate={schedule.date}
          selectedTime={schedule.time}
        />
      )}

      {/* Studio Office Hours Modal */}
      {selectedStudio && (
        <StudioDetailModal
          studio={selectedStudio}
          selectedDate={schedule.date}
          selectedTime={schedule.time}
          onClose={handleCloseStudioModal}
          onJumpToMap={handleJumpToStudioFromModal}
        />
      )}

      {/* Metro Linea 7 Next Train Modal */}
      {showMetroModal && (
        <MetroModal
          date={schedule.date}
          time={schedule.time}
          onClose={() => setShowMetroModal(false)}
        />
      )}

      {/* First-Visit Onboarding Tutorial */}
      {showOnboarding && <OnboardingModal onClose={dismissOnboarding} />}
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
      className={`inline-flex items-center gap-1.5 px-3.5 md:px-4 py-1.5 md:py-2 rounded-lg text-xs md:text-sm font-bold transition cursor-pointer ${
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
      className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-4 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
        active
          ? "text-indigo-600 dark:text-indigo-400 bg-indigo-50/70 dark:bg-indigo-950/40"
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
    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-3 px-3 sm:mx-0 sm:px-0">
      <button
        type="button"
        onClick={() => onChange("all")}
        className={`shrink-0 min-h-[40px] px-3.5 py-2 rounded-2xl text-xs md:text-sm font-semibold transition cursor-pointer ${
          selected === "all"
            ? "bg-slate-900 dark:bg-white text-white dark:text-slate-900 border border-slate-900 dark:border-white shadow-sm"
            : "glass-pill text-slate-600 dark:text-slate-200"
        }`}
      >
        Tutti gli edifici
      </button>
      {buildings.map((b) => (
        <button
          key={b.id}
          type="button"
          onClick={() => onChange(b.id)}
          className={`shrink-0 min-h-[40px] px-3.5 py-2 rounded-2xl text-xs md:text-sm font-semibold transition cursor-pointer ${
            selected === b.id
              ? "bg-slate-900 dark:bg-white text-white dark:text-slate-900 border border-slate-900 dark:border-white shadow-sm"
              : "glass-pill text-slate-600 dark:text-slate-200"
          }`}
        >
          {b.code} · {b.shortName}
        </button>
      ))}
    </div>
  );
}

const RoomCard = memo(function RoomCard({
  room,
  isFavorite,
  onToggleFavorite,
  onSelectRoomId,
}: {
  room: RoomStatus;
  isFavorite: boolean;
  onToggleFavorite: (id: string) => void;
  onSelectRoomId: (id: string) => void;
}) {
  const isOccupied = room.status === "occupied";
  return (
    <div
      onClick={() => onSelectRoomId(room.id)}
      className="group rounded-3xl glass-card perf-list-card p-4 cursor-pointer flex flex-col justify-between gap-3"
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
});

function EmptyState({ text }: { text: string }) {
  return (
    <div className="rounded-3xl glass-panel border-dashed p-10 text-center text-sm text-slate-500 dark:text-slate-400">
      {text}
    </div>
  );
}

const UpcomingLessonCard = memo(function UpcomingLessonCard({
  match,
  onSelectRoomId,
}: {
  match: UpcomingLessonMatch;
  onSelectRoomId: (roomId: string) => void;
}) {
  return (
    <div
      onClick={() => onSelectRoomId(match.roomId)}
      className="group rounded-3xl glass-card perf-list-card p-4 cursor-pointer flex flex-col justify-between gap-3"
    >
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition leading-snug line-clamp-2">
            {match.courseName}
          </h3>
          <span className="shrink-0 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-extrabold text-slate-800 dark:text-slate-100">
            {match.roomName}
          </span>
        </div>

        <div
          className={`rounded-xl px-3 py-2 text-xs font-bold ${
            match.isOngoing
              ? "bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300"
              : "bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-900/60 text-indigo-700 dark:text-indigo-300"
          }`}
        >
          {match.isOngoing ? (
            <span>
              In corso ora · {match.startTime}–{match.endTime}
            </span>
          ) : (
            <span>
              La prossima lezione è {match.nextDayLabel} alle {match.startTime}
              <span className="font-medium opacity-80"> ({match.startTime}–{match.endTime})</span>
            </span>
          )}
        </div>

        {(match.teacher || match.degreeProgram) && (
          <div className="flex items-center gap-2 flex-wrap text-xs text-slate-500 dark:text-slate-400">
            {match.teacher && (
              <span className="inline-flex items-center gap-1">
                <User className="w-3.5 h-3.5 shrink-0" />
                <span className="line-clamp-1">{match.teacher}</span>
              </span>
            )}
            {match.degreeProgram && (
              <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold">
                {match.degreeProgram}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800/80">
        <span className="inline-flex items-center gap-1">
          <Building2 className="w-3.5 h-3.5" />
          {match.buildingCode} · {match.floor}
        </span>
        <span className="font-semibold text-indigo-600 dark:text-indigo-400 group-hover:underline">
          Apri aula →
        </span>
      </div>
    </div>
  );
});
