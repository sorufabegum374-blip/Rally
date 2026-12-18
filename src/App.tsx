import { useCallback, useEffect, useRef, useState } from 'react';
import { Compass, Map, Play } from 'lucide-react';
import { EarthHorizonEngine } from './game/engine';
import {
  ActivityResultToast,
  CAR_PAINTS,
  CarId,
  CarPaintSwatch,
  DiscoveryToast,
  GraphicsPreset,
  HudSnapshot,
  RegionId,
  SteeringMode,
  TimePreset,
  WeatherType,
} from './game/types';
import { REGION_LIST, REGIONS } from './game/regions';
import { GameHud } from './components/GameHud';
import { WorldMapModal } from './components/WorldMapModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { RoadSample } from './game/terrain';

const STEER_MODE_KEY = 'earth_horizon_steer_mode_v1';

const INITIAL_HUD: HudSnapshot = {
  speedKmh: 0,
  rpm: 1100,
  gear: '1',
  nitro: 100,
  isNitroActive: false,
  isDrifting: false,
  isBraking: false,
  surface: 'ASPHALT',
  headingDeg: 0,
  elevationM: 12,
  distanceKm: 0,
  lat: REGIONS.bangladesh.coordinates.lat,
  lon: REGIONS.bangladesh.coordinates.lon,
  regionId: 'bangladesh',
  timeOfDay: REGIONS.bangladesh.defaultTimeOfDay,
  weather: REGIONS.bangladesh.defaultWeather,
  cameraMode: 'chase',
  nearestLandmark: null,
  playerX: 0,
  playerZ: 320,
  activeEvent: null,
  totalStars: 0,
  credits: 0,
  carId: 'gt_apex',
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<EarthHorizonEngine | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const activityTimerRef = useRef<number | null>(null);

  const [started, setStarted] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [muted, setMuted] = useState(false);
  const [regionId, setRegionId] = useState<RegionId>('bangladesh');
  const [selectedPaintId, setSelectedPaintId] = useState(CAR_PAINTS[0].id);
  const [graphicsPreset, setGraphicsPreset] = useState<GraphicsPreset>('high');
  const [discoveredIds, setDiscoveredIds] = useState<string[]>([]);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [roadSamples, setRoadSamples] = useState<RoadSample[]>([]);
  const [toast, setToast] = useState<DiscoveryToast | null>(null);
  const [activityToast, setActivityToast] = useState<ActivityResultToast | null>(null);
  const [steeringMode, setSteeringMode] = useState<SteeringMode>(() => {
    try {
      const saved = localStorage.getItem(STEER_MODE_KEY);
      if (saved === 'buttons' || saved === 'wheel' || saved === 'tilt') return saved;
    } catch {
      // ignore
    }
    return 'buttons';
  });
  const [glbStatus, setGlbStatus] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const showDiscoveryToast = useCallback((d: DiscoveryToast) => {
    setToast(d);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 5500);
  }, []);

  const showActivityToast = useCallback((t: ActivityResultToast) => {
    setActivityToast(t);
    if (activityTimerRef.current) window.clearTimeout(activityTimerRef.current);
    activityTimerRef.current = window.setTimeout(() => setActivityToast(null), 4600);
  }, []);

  useEffect(() => {
    if (!mountRef.current) return;
    const engine = new EarthHorizonEngine(mountRef.current, 'bangladesh', {
      onHudUpdate: (snap) => setHud(snap),
      onDiscovery: showDiscoveryToast,
      onDiscoveredIdsChange: (ids) => setDiscoveredIds(ids),
      onActivityResult: showActivityToast,
      onContextLost: () => setContextLost(true),
    });
    engineRef.current = engine;
    setRoadSamples([...engine.getTerrainSystem().samples]);

    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (activityTimerRef.current) window.clearTimeout(activityTimerRef.current);
      engine.dispose();
      engineRef.current = null;
    };
  }, [showDiscoveryToast, showActivityToast]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!started) {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          handleStart();
        }
        return;
      }
      if (e.code === 'KeyM') {
        setMapOpen((prev) => {
          const next = !prev;
          engineRef.current?.setPaused(next);
          return next;
        });
      } else if (e.code === 'Escape' && mapOpen) {
        setMapOpen(false);
        engineRef.current?.setPaused(false);
      } else if (e.code === 'KeyC') {
        engineRef.current?.cycleCameraMode();
      } else if (e.code === 'KeyR') {
        engineRef.current?.resetCarToRoad();
      } else if (e.code === 'KeyH') {
        setDockCollapsed((prev) => !prev);
      } else if (e.code === 'KeyN') {
        setMuted((prev) => {
          const next = !prev;
          engineRef.current?.setMuted(next);
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const handleStart = () => {
    setStarted(true);
    engineRef.current?.startDriving();
  };

  const handleSelectRegion = (id: RegionId) => {
    setRegionId(id);
    engineRef.current?.switchRegion(id);
    if (engineRef.current) {
      setRoadSamples([...engineRef.current.getTerrainSystem().samples]);
    }
    setMapOpen(false);
    engineRef.current?.setPaused(false);
  };

  const handleOpenMap = () => {
    setMapOpen(true);
    engineRef.current?.setPaused(true);
  };

  const handleCloseMap = () => {
    setMapOpen(false);
    engineRef.current?.setPaused(false);
  };

  const handleSelectPaint = (s: CarPaintSwatch) => {
    setSelectedPaintId(s.id);
    engineRef.current?.setPaint(s);
  };

  const handleSelectCar = (id: Exclude<CarId, 'custom_glb'>) => {
    setGlbStatus(null);
    engineRef.current?.switchCar(id);
  };

  const handleLoadGlbFile = async (file: File) => {
    setGlbStatus(`Loading ${file.name}...`);
    try {
      await engineRef.current?.loadGlbCar(file);
      setGlbStatus(`Loaded: ${file.name}`);
    } catch {
      setGlbStatus('Could not load 3D file (use .glb / .gltf)');
    }
  };

  const handleChangeSteeringMode = (mode: SteeringMode) => {
    setSteeringMode(mode);
    try {
      localStorage.setItem(STEER_MODE_KEY, mode);
    } catch {
      // ignore
    }
  };

  const handleTouchChange = useCallback(
    (partial: {
      forward?: boolean;
      backward?: boolean;
      left?: boolean;
      right?: boolean;
      handbrake?: boolean;
      nitro?: boolean;
      steer?: number;
    }) => {
      engineRef.current?.setTouchInput(partial);
    },
    []
  );

  const handleSelectWeather = (w: WeatherType) => {
    engineRef.current?.setWeather(w);
  };

  const handleSelectTime = (t: TimePreset) => {
    engineRef.current?.setTimePreset(t);
  };

  const handleSelectGraphics = (g: GraphicsPreset) => {
    setGraphicsPreset(g);
    engineRef.current?.setGraphicsPreset(g);
  };

  const handleToggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      engineRef.current?.setMuted(next);
      return next;
    });
  };

  const region = REGIONS[regionId];

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#090b0f]">
      {/* Isolated full-bleed WebGL Canvas Container */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* Graceful WebGL fallback */}
      {contextLost && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#090b0f] p-6 text-center">
          <Compass className="h-10 w-10 text-amber-400" />
          <h2 className="mt-4 font-display text-2xl font-bold text-white">Graphics Context Interrupted</h2>
          <p className="mt-2 max-w-md text-sm text-slate-400">
            Please reload the page to resume the Earth Horizon 3D engine.
          </p>
          <button
            onClick={() => window.location.reload()}
            className="mt-5 rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950"
          >
            Reload Engine
          </button>
        </div>
      )}

      {/* TITLE SCREEN OVER LIVE 3D WORLD CAMERA ORBIT */}
      {!started && (
        <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between bg-gradient-to-t from-[#06090f]/88 via-transparent to-[#06090f]/60 p-6 md:p-10">
          {/* Top-left bespoke SVG brand lockup over calm sky negative space */}
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium tracking-wider text-amber-300">
                <span>OPEN-WORLD DRIVING</span>
                <span aria-hidden="true">·</span>
                <span>{region.country.toUpperCase()}</span>
              </div>
              <svg viewBox="0 0 540 82" className="mt-2 h-14 w-auto md:h-20" aria-label="Earth Horizon">
                <text
                  x="0"
                  y="60"
                  fill="#ffffff"
                  fontFamily="Oxanium, sans-serif"
                  fontWeight="700"
                  fontSize="64"
                  letterSpacing="4"
                >
                  EARTH
                </text>
                <text
                  x="232"
                  y="60"
                  fill="#f59e0b"
                  fontFamily="Oxanium, sans-serif"
                  fontWeight="600"
                  fontSize="58"
                  letterSpacing="3"
                >
                  HORIZON
                </text>
                <rect x="2" y="72" width="526" height="2" fill="rgba(255,255,255,0.28)" />
              </svg>
              <p className="mt-2 max-w-lg text-sm text-slate-200 md:text-base">{region.tagline}</p>
            </div>
          </div>

          {/* Bottom actions + quick region switcher */}
          <div className="pointer-events-auto flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  onClick={handleStart}
                  className="flex items-center gap-2.5 rounded-lg bg-amber-500 px-8 py-3.5 font-display text-base font-bold tracking-wide text-slate-950 shadow-xl transition-transform hover:scale-[1.02] hover:bg-amber-400"
                >
                  <Play className="h-4 w-4 fill-slate-950" />
                  <span>Start Driving</span>
                </button>
                <button
                  onClick={handleOpenMap}
                  className="flex items-center gap-2 rounded-lg border border-white/25 bg-[#0a0f18]/80 px-5 py-3.5 font-display text-sm font-semibold text-white transition-colors hover:border-amber-400/70 hover:bg-[#141d2a]"
                >
                  <Map className="h-4 w-4 text-amber-400" />
                  <span>Global Atlas</span>
                </button>
                <PWAInstallButton />
              </div>
              <div className="hidden text-xs text-slate-300 lg:block">
                WASD / Arrows Drive · Space Handbrake · Shift Nitro · C Camera · M Map · R Reset · H HUD
              </div>
              <div className="text-xs text-slate-300 lg:hidden">
                Best played in Landscape · Touch Controls enabled while driving
              </div>
            </div>

            {/* Compact region quick-select strip */}
            <div className="flex max-w-xl flex-wrap gap-1.5">
              {REGION_LIST.map((r) => (
                <button
                  key={r.id}
                  onClick={() => handleSelectRegion(r.id)}
                  className={`rounded-md border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    regionId === r.id
                      ? 'border-amber-400 bg-amber-500/25 text-amber-100'
                      : 'border-white/15 bg-[#090d14]/75 text-slate-200 hover:bg-white/15'
                  }`}
                >
                  {r.isBangladesh ? 'Bangladesh' : r.country}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ACTIVE PLAYING HUD */}
      {started && !mapOpen && (
        <GameHud
          hud={hud}
          region={region}
          roadSamples={roadSamples}
          discoveredIds={discoveredIds}
          muted={muted}
          selectedPaintId={selectedPaintId}
          graphicsPreset={graphicsPreset}
          dockCollapsed={dockCollapsed}
          toast={toast}
          activityToast={activityToast}
          steeringMode={steeringMode}
          glbStatus={glbStatus}
          onToggleDock={() => setDockCollapsed((p) => !p)}
          onOpenMap={handleOpenMap}
          onToggleMute={handleToggleMute}
          onCycleCamera={() => engineRef.current?.cycleCameraMode()}
          onResetCar={() => engineRef.current?.resetCarToRoad()}
          onSelectPaint={handleSelectPaint}
          onSelectCar={handleSelectCar}
          onLoadGlbFile={(file) => void handleLoadGlbFile(file)}
          onStartSprint={() => engineRef.current?.startSprint()}
          onChangeSteeringMode={handleChangeSteeringMode}
          onSelectWeather={handleSelectWeather}
          onSelectTime={handleSelectTime}
          onSelectGraphics={handleSelectGraphics}
          onTouchChange={handleTouchChange}
        />
      )}

      {/* WORLD ATLAS FAST-TRAVEL MODAL */}
      {mapOpen && (
        <WorldMapModal
          currentRegionId={regionId}
          discoveredIds={discoveredIds}
          onSelectRegion={handleSelectRegion}
          onClose={handleCloseMap}
        />
      )}
    </div>
  );
}
