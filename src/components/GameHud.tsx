import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Car,
  ChevronDown,
  ChevronUp,
  CloudRain,
  CloudSnow,
  Compass,
  Flag,
  Map,
  Moon,
  RotateCcw,
  Star,
  Sun,
  Sunset,
  Upload,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import {
  ActivityResultToast,
  CAR_PAINTS,
  CAR_SPECS,
  CameraMode,
  CarId,
  CarPaintSwatch,
  DiscoveryToast,
  GRAPHICS_PRESETS,
  GraphicsPreset,
  HudSnapshot,
  RegionConfig,
  SteeringMode,
  TimePreset,
  WeatherType,
} from '../game/types';
import { RoadSample } from '../game/terrain';

interface TouchPartial {
  forward?: boolean;
  backward?: boolean;
  left?: boolean;
  right?: boolean;
  handbrake?: boolean;
  nitro?: boolean;
  steer?: number;
}

interface GameHudProps {
  hud: HudSnapshot;
  region: RegionConfig;
  roadSamples: RoadSample[];
  discoveredIds: string[];
  muted: boolean;
  selectedPaintId: string;
  graphicsPreset: GraphicsPreset;
  dockCollapsed: boolean;
  toast: DiscoveryToast | null;
  activityToast: ActivityResultToast | null;
  steeringMode: SteeringMode;
  glbStatus: string | null;
  onToggleDock: () => void;
  onOpenMap: () => void;
  onToggleMute: () => void;
  onCycleCamera: () => void;
  onResetCar: () => void;
  onSelectPaint: (s: CarPaintSwatch) => void;
  onSelectCar: (id: Exclude<CarId, 'custom_glb'>) => void;
  onLoadGlbFile: (file: File) => void;
  onStartSprint: () => void;
  onChangeSteeringMode: (mode: SteeringMode) => void;
  onSelectWeather: (w: WeatherType) => void;
  onSelectTime: (t: TimePreset) => void;
  onSelectGraphics: (g: GraphicsPreset) => void;
  onTouchChange: (partial: TouchPartial) => void;
}

const WEATHER_LABELS: Record<WeatherType, string> = {
  clear: 'Clear',
  mist: 'Mist',
  rain: 'Monsoon Rain',
  storm: 'Storm',
  dust: 'Dust Storm',
  snow: 'Snowfall',
};

const CAMERA_LABELS: Record<CameraMode, string> = {
  chase: 'Chase',
  far: 'Far Chase',
  hood: 'Hood',
  orbit: 'Orbit',
};

const STEER_MODE_LABELS: Record<SteeringMode, string> = {
  buttons: 'Btns',
  wheel: 'Wheel',
  tilt: 'Tilt',
};

function formatClock(hours: number): string {
  const h = Math.floor(hours) % 24;
  const m = Math.floor((hours - Math.floor(hours)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  region,
  roadSamples,
  discoveredIds,
  muted,
  selectedPaintId,
  graphicsPreset,
  dockCollapsed,
  toast,
  activityToast,
  steeringMode,
  glbStatus,
  onToggleDock,
  onOpenMap,
  onToggleMute,
  onCycleCamera,
  onResetCar,
  onSelectPaint,
  onSelectCar,
  onLoadGlbFile,
  onStartSprint,
  onChangeSteeringMode,
  onSelectWeather,
  onSelectTime,
  onSelectGraphics,
  onTouchChange,
}) => {
  const [dockTab, setDockTab] = useState<'env' | 'car' | 'gfx'>('env');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [wheelAngleDeg, setWheelAngleDeg] = useState(0);
  const [tiltReadout, setTiltReadout] = useState(0);
  const [tiltError, setTiltError] = useState<string | null>(null);

  const gasHeldRef = useRef(false);
  const nosHeldRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const wheelDraggingRef = useRef(false);
  const wheelOriginXRef = useRef(0);

  // Gyroscope tilt steering listener (works automatically on Android Chrome; iOS asks permission on mode button tap)
  useEffect(() => {
    if (steeringMode !== 'tilt') {
      onTouchChange({ steer: undefined });
      setTiltReadout(0);
      return;
    }

    const handleOrientation = (e: DeviceOrientationEvent) => {
      const orient =
        typeof window.screen?.orientation?.angle === 'number'
          ? window.screen.orientation.angle
          : (window as unknown as { orientation?: number }).orientation ?? 0;

      let rawDeg = 0;
      if (orient === 90) {
        rawDeg = e.beta ?? 0;
      } else if (orient === -90 || orient === 270) {
        rawDeg = -(e.beta ?? 0);
      } else {
        rawDeg = e.gamma ?? 0;
      }

      // Dead-zone +-3 deg, full lock at +-26 deg.
      // Invert sign so tilting LEFT yields +1 (physics left) and RIGHT yields -1 (physics right)
      const abs = Math.abs(rawDeg);
      let steer = 0;
      if (abs > 3) {
        steer = -Math.sign(rawDeg) * Math.min(1, (abs - 3) / 23);
      }
      setTiltReadout(steer);
      onTouchChange({ steer, left: false, right: false });
    };

    window.addEventListener('deviceorientation', handleOrientation);
    return () => {
      window.removeEventListener('deviceorientation', handleOrientation);
      onTouchChange({ steer: undefined });
    };
  }, [steeringMode, onTouchChange]);

  const handleSelectSteerMode = async (mode: SteeringMode) => {
    setTiltError(null);
    if (mode === 'tilt') {
      const DOE = window.DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (typeof DOE?.requestPermission === 'function') {
        try {
          const perm = await DOE.requestPermission();
          if (perm !== 'granted') {
            setTiltError('Tilt permission denied');
            return;
          }
        } catch {
          setTiltError('Tilt unavailable');
          return;
        }
      }
    }
    onTouchChange({ steer: undefined, left: false, right: false });
    setWheelAngleDeg(0);
    onChangeSteeringMode(mode);
  };

  const handleWheelPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    wheelDraggingRef.current = true;
    wheelOriginXRef.current = e.clientX;
    onTouchChange({ left: false, right: false });
  };

  const handleWheelPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!wheelDraggingRef.current) return;
    const dx = e.clientX - wheelOriginXRef.current;
    // Dragging left (dx < 0) => steer +1 (left); dragging right (dx > 0) => steer -1 (right)
    const norm = Math.max(-1, Math.min(1, dx / 54));
    setWheelAngleDeg(norm * 105);
    onTouchChange({ steer: -norm, left: false, right: false });
  };

  const handleWheelRelease = () => {
    wheelDraggingRef.current = false;
    setWheelAngleDeg(0);
    onTouchChange({ steer: undefined, left: false, right: false });
  };

  const triggerGlbPicker = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onLoadGlbFile(file);
    }
    e.target.value = '';
  };

  // Circular SVG RPM arc calculation
  const rpmRatio = Math.min(1, Math.max(0, hud.rpm / 8500));
  const arcLength = 251.2;
  const dashOffset = arcLength * (1 - rpmRatio * 0.76);

  // Minimap SVG path from real spline samples
  const roadPath = useMemo(() => {
    if (!roadSamples.length) return '';
    return (
      roadSamples
        .filter((_, i) => i % 3 === 0)
        .map((s, idx) => `${idx === 0 ? 'M' : 'L'} ${s.x.toFixed(1)} ${s.z.toFixed(1)}`)
        .join(' ') + ' Z'
    );
  }, [roadSamples]);

  const discoveredInRegion = region.landmarks.filter((l) => discoveredIds.includes(l.id)).length;
  const cardinal = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(hud.headingDeg / 45) % 8];

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4">
      {/* Shared hidden GLB/GLTF file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".glb,.gltf"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* TOP ROW: Location/GPS Cluster + Active Event / Toast + Quick Actions */}
      <div className="flex items-start justify-between gap-3">
        {/* Top-Left Location, Heading, Stars & Credits */}
        <div className="pointer-events-auto rounded-lg border border-white/12 bg-[#090d14]/84 px-3 py-2 shadow-lg">
          <div className="flex items-center gap-2 text-[11px] text-amber-400">
            <Compass className="h-3.5 w-3.5" />
            <span className="font-medium">{region.country}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums text-slate-300">
              {cardinal} {String(hud.headingDeg).padStart(3, '0')}°
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums text-slate-300">{formatClock(hud.timeOfDay)}</span>
          </div>
          <div className="mt-0.5 flex items-baseline justify-between gap-3">
            <span className="font-display text-sm font-semibold text-white sm:text-base">{region.name}</span>
            <span className="flex items-center gap-1 text-[11px] font-semibold text-amber-300 tabular-nums">
              <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
              {hud.totalStars}
              <span className="text-slate-500">·</span>
              <span className="text-emerald-300">{hud.credits.toLocaleString()} CR</span>
            </span>
          </div>
          <div className="mt-0.5 hidden items-center gap-2 text-[11px] text-slate-400 tabular-nums sm:flex">
            <span>
              {Math.abs(hud.lat).toFixed(2)}°{hud.lat >= 0 ? 'N' : 'S'}, {Math.abs(hud.lon).toFixed(2)}°
              {hud.lon >= 0 ? 'E' : 'W'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{hud.elevationM} m</span>
            <span aria-hidden="true">·</span>
            <span>
              {discoveredInRegion}/{region.landmarks.length} Sites
            </span>
          </div>
          {hud.nearestLandmark && (
            <div className="mt-1 hidden border-t border-white/10 pt-1 text-[11px] text-slate-300 tabular-nums sm:block">
              {hud.nearestLandmark.discovered ? 'Visited: ' : 'Next: '}
              <span className="font-medium text-white">{hud.nearestLandmark.name}</span> ·{' '}
              {hud.nearestLandmark.distanceM} m
            </div>
          )}
        </div>

        {/* Center Banner: Live Event OR Result Toast OR Landmark Discovery Toast */}
        <div className="mx-auto flex flex-col items-center gap-2">
          {hud.activeEvent && (
            <div className="min-w-[210px] rounded-xl border border-teal-400/60 bg-[#090d14]/88 px-4 py-2 text-center shadow-2xl">
              <div className="text-[10px] font-bold tracking-wider text-teal-300">{hud.activeEvent.label}</div>
              <div className="font-display text-2xl font-bold text-white tabular-nums">
                {hud.activeEvent.valueLabel}
              </div>
              <div className="text-[11px] text-slate-300">{hud.activeEvent.subLabel}</div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                <div
                  className={`h-full transition-[width] duration-75 ${
                    hud.activeEvent.kind === 'drift' ? 'bg-orange-400' : 'bg-teal-400'
                  }`}
                  style={{ width: `${Math.round(hud.activeEvent.progress * 100)}%` }}
                />
              </div>
            </div>
          )}

          {activityToast && (
            <div className="max-w-sm rounded-xl border border-amber-400/70 bg-[#0b1018]/94 px-5 py-3 text-center shadow-2xl">
              <div className="flex items-center justify-center gap-2 text-[10px] font-bold tracking-wider text-amber-400">
                <span>
                  {activityToast.kind === 'speed_trap'
                    ? 'SPEED TRAP'
                    : activityToast.kind === 'drift_zone'
                    ? 'DRIFT ZONE'
                    : 'SPRINT COMPLETE'}
                </span>
                {activityToast.isNewBest && (
                  <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[9px] text-slate-950">NEW BEST</span>
                )}
              </div>
              <div className="mt-0.5 font-display text-lg font-bold text-white">{activityToast.name}</div>
              <div className="font-display text-2xl font-bold text-amber-300 tabular-nums">
                {activityToast.valueText}
              </div>
              <div className="mt-1 flex items-center justify-center gap-1">
                {[1, 2, 3].map((n) => (
                  <Star
                    key={n}
                    className={`h-4 w-4 ${
                      n <= activityToast.stars ? 'fill-amber-400 text-amber-400' : 'text-slate-600'
                    }`}
                  />
                ))}
                <span className="ml-2 text-xs font-semibold text-emerald-300 tabular-nums">
                  +{activityToast.creditsEarned.toLocaleString()} CR
                </span>
              </div>
            </div>
          )}

          {!activityToast && toast && (
            <div className="max-w-md rounded-xl border border-amber-400/50 bg-[#0b1018]/92 px-5 py-3 text-center shadow-2xl">
              <div className="text-[11px] font-semibold tracking-wider text-amber-400">
                LANDMARK DISCOVERED
              </div>
              <div className="mt-0.5 font-display text-lg font-bold text-white sm:text-xl">{toast.name}</div>
              <div className="mt-0.5 text-xs text-slate-300">
                {toast.subName} · {toast.biome} · {toast.elevationM}m
              </div>
              <p className="mt-1 hidden text-xs text-slate-400 sm:block">{toast.description}</p>
            </div>
          )}
        </div>

        {/* Top-Right Quick Actions */}
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="flex items-center gap-1.5 rounded-lg border border-amber-400/45 bg-[#090d14]/86 px-2.5 py-2 text-xs font-semibold text-amber-200 transition-colors hover:bg-[#141c28] lg:hidden"
            aria-label="Open Garage and Settings"
          >
            <Car className="h-3.5 w-3.5 text-amber-400" />
            <span>Garage</span>
          </button>
          <button
            type="button"
            onClick={onOpenMap}
            className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#090d14]/84 px-2.5 py-2 text-xs font-semibold text-white transition-colors hover:border-amber-400/70 hover:bg-[#141c28] sm:px-3.5"
          >
            <Map className="h-3.5 w-3.5 text-amber-400" />
            <span className="hidden whitespace-nowrap sm:inline">World Map (M)</span>
            <span className="sm:hidden">Map</span>
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-[#090d14]/84 text-slate-200 transition-colors hover:bg-[#141c28]"
            aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
          >
            {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* MOBILE GARAGE / EVENTS / STEERING / WEATHER DRAWER */}
      {mobileMenuOpen && (
        <div className="pointer-events-auto fixed inset-x-3 top-16 z-40 max-h-[68vh] overflow-y-auto rounded-2xl border border-white/20 bg-[#090d14]/95 p-3.5 shadow-2xl lg:hidden">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <span className="font-display text-sm font-bold text-white">Garage · Events · Controls</span>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-lg bg-white/10 p-1 text-slate-200"
              aria-label="Close Garage"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 space-y-3 text-xs">
            {/* Cars */}
            <div>
              <div className="mb-1.5 text-[10px] font-semibold tracking-wider text-slate-400">VEHICLES</div>
              <div className="grid grid-cols-3 gap-1.5">
                {CAR_SPECS.map((car) => (
                  <button
                    key={car.id}
                    type="button"
                    onClick={() => onSelectCar(car.id as Exclude<CarId, 'custom_glb'>)}
                    className={`rounded-lg border px-2 py-2 text-left transition-colors ${
                      hud.carId === car.id
                        ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                        : 'border-white/12 bg-white/5 text-slate-200'
                    }`}
                  >
                    <div className="truncate font-semibold">{car.name.split(' ')[0]}</div>
                    <div className="truncate text-[10px] text-slate-400">{car.category.split(' ')[0]}</div>
                  </button>
                ))}
              </div>
              <div className="mt-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={triggerGlbPicker}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-sky-400/50 bg-sky-500/15 px-3 py-2 font-semibold text-sky-200"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Load .GLB Car</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onStartSprint();
                    setMobileMenuOpen(false);
                  }}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-teal-400/50 bg-teal-500/20 px-3 py-2 font-semibold text-teal-200"
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span>Start Sprint</span>
                </button>
              </div>
              {glbStatus && <div className="mt-1 text-[11px] text-sky-300">{glbStatus}</div>}
            </div>

            {/* Paint */}
            <div>
              <div className="mb-1.5 text-[10px] font-semibold tracking-wider text-slate-400">PAINT</div>
              <div className="flex items-center gap-2">
                {CAR_PAINTS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelectPaint(p)}
                    className={`h-6 w-6 rounded-full border ${
                      selectedPaintId === p.id ? 'border-white ring-2 ring-amber-400' : 'border-white/30'
                    }`}
                    style={{ backgroundColor: p.hex }}
                    aria-label={`Paint ${p.name}`}
                  />
                ))}
              </div>
            </div>

            {/* Mobile Steering Mode */}
            <div>
              <div className="mb-1.5 text-[10px] font-semibold tracking-wider text-slate-400">STEERING MODE</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['buttons', 'wheel', 'tilt'] as SteeringMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => void handleSelectSteerMode(m)}
                    className={`rounded-lg border py-1.5 font-semibold ${
                      steeringMode === m
                        ? 'border-amber-400 bg-amber-500/25 text-amber-100'
                        : 'border-white/12 bg-white/5 text-slate-300'
                    }`}
                  >
                    {STEER_MODE_LABELS[m]}
                  </button>
                ))}
              </div>
              {tiltError && <div className="mt-1 text-[11px] text-red-300">{tiltError}</div>}
            </div>

            {/* Weather & Time */}
            <div>
              <div className="mb-1.5 text-[10px] font-semibold tracking-wider text-slate-400">
                WEATHER &amp; TIME
              </div>
              <div className="flex flex-wrap gap-1.5">
                {region.allowedWeathers.map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => onSelectWeather(w)}
                    className={`rounded-md border px-2.5 py-1 text-[11px] ${
                      hud.weather === w
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'border-white/12 bg-white/5 text-slate-300'
                    }`}
                  >
                    {WEATHER_LABELS[w]}
                  </button>
                ))}
                {(['dawn', 'noon', 'golden', 'night'] as TimePreset[]).map((tp) => (
                  <button
                    key={tp}
                    type="button"
                    onClick={() => onSelectTime(tp)}
                    className="rounded-md border border-white/12 bg-white/5 px-2.5 py-1 text-[11px] capitalize text-slate-200"
                  >
                    {tp}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* BOTTOM ROW: Minimap (Left) · Collapsible Desktop Control Dock (Center) · Speedometer (Right) */}
      <div className="flex items-end justify-between gap-4">
        {/* Bottom-Left Road Radar Minimap */}
        <div
          onClick={onOpenMap}
          className="pointer-events-auto hidden h-[136px] w-[136px] cursor-pointer overflow-hidden rounded-xl border border-white/15 bg-[#090d14]/84 p-1.5 shadow-lg transition-colors hover:border-amber-400/60 sm:block"
          title="Open World Atlas (M)"
        >
          <svg viewBox="-560 -520 1120 1040" className="h-full w-full">
            <path d={roadPath} fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="26" strokeLinejoin="round" />
            {region.landmarks.map((lm) => {
              const s = roadSamples[Math.floor(lm.t * roadSamples.length) % roadSamples.length];
              if (!s) return null;
              const isDone = discoveredIds.includes(lm.id);
              return (
                <circle
                  key={lm.id}
                  cx={s.x}
                  cy={s.z}
                  r="34"
                  fill={isDone ? '#10b981' : '#f59e0b'}
                  stroke="#090d14"
                  strokeWidth="14"
                />
              );
            })}
            <g transform={`translate(${hud.playerX}, ${hud.playerZ}) rotate(${hud.headingDeg})`}>
              <polygon points="0,-54 34,36 0,16 -34,36" fill="#38bdf8" stroke="#090d14" strokeWidth="10" />
            </g>
          </svg>
        </div>

        {/* Bottom-Center Collapsible Control Dock (Desktop) */}
        <div className="pointer-events-auto mx-auto hidden flex-col items-center lg:flex">
          <button
            onClick={onToggleDock}
            className="flex items-center gap-1.5 rounded-t-lg border border-b-0 border-white/14 bg-[#090d14]/86 px-3 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:text-white"
          >
            {dockCollapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            <span>{dockCollapsed ? 'Controls (H)' : 'Hide Controls (H)'}</span>
          </button>

          {!dockCollapsed && (
            <div className="flex flex-wrap items-center justify-center gap-2.5 rounded-xl border border-white/14 bg-[#090d14]/88 px-3.5 py-2 shadow-2xl">
              <div className="flex items-center gap-1 rounded-lg bg-white/6 p-0.5">
                {(['env', 'car', 'gfx'] as const).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setDockTab(tab)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                      dockTab === tab ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {tab === 'env' ? 'World' : tab === 'car' ? 'Vehicle' : 'Graphics'}
                  </button>
                ))}
              </div>

              <div className="h-5 w-px bg-white/12" />

              {dockTab === 'env' && (
                <div className="flex items-center gap-2">
                  {(
                    [
                      { id: 'dawn', Icon: SunriseIcon, label: 'Dawn' },
                      { id: 'noon', Icon: Sun, label: 'Noon' },
                      { id: 'golden', Icon: Sunset, label: 'Golden' },
                      { id: 'night', Icon: Moon, label: 'Night' },
                    ] as const
                  ).map((tp) => (
                    <button
                      key={tp.id}
                      onClick={() => onSelectTime(tp.id)}
                      className="flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-slate-200 transition-colors hover:bg-white/12"
                      title={`Time: ${tp.label}`}
                    >
                      <tp.Icon className="h-3 w-3 text-amber-300" />
                      <span>{tp.label}</span>
                    </button>
                  ))}

                  <div className="h-4 w-px bg-white/12" />

                  {region.allowedWeathers.map((w) => (
                    <button
                      key={w}
                      onClick={() => onSelectWeather(w)}
                      className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] whitespace-nowrap transition-colors ${
                        hud.weather === w
                          ? 'border-amber-400/70 bg-amber-500/20 text-amber-200'
                          : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/12'
                      }`}
                    >
                      {w === 'rain' || w === 'storm' ? (
                        <CloudRain className="h-3 w-3" />
                      ) : w === 'snow' ? (
                        <CloudSnow className="h-3 w-3" />
                      ) : w === 'dust' || w === 'mist' ? (
                        <Wind className="h-3 w-3" />
                      ) : (
                        <Sun className="h-3 w-3" />
                      )}
                      <span>{WEATHER_LABELS[w]}</span>
                    </button>
                  ))}

                  <div className="h-4 w-px bg-white/12" />

                  <button
                    onClick={onStartSprint}
                    className="flex items-center gap-1 rounded-md border border-teal-400/60 bg-teal-500/20 px-2.5 py-1 text-[11px] font-semibold text-teal-200 hover:bg-teal-500/30"
                  >
                    <Flag className="h-3 w-3" />
                    <span>Start Sprint</span>
                  </button>
                </div>
              )}

              {dockTab === 'car' && (
                <div className="flex items-center gap-2">
                  {/* Garage Cars */}
                  {CAR_SPECS.map((car) => (
                    <button
                      key={car.id}
                      onClick={() => onSelectCar(car.id as Exclude<CarId, 'custom_glb'>)}
                      className={`rounded-md border px-2 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                        hud.carId === car.id
                          ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                          : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/12'
                      }`}
                      title={car.category}
                    >
                      {car.name.split(' ')[0]}
                    </button>
                  ))}

                  <button
                    onClick={triggerGlbPicker}
                    className="flex items-center gap-1 rounded-md border border-sky-400/55 bg-sky-500/15 px-2 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/25"
                    title="Import local .GLB or .GLTF 3D car model"
                  >
                    <Upload className="h-3 w-3" />
                    <span>.GLB</span>
                  </button>

                  <div className="h-4 w-px bg-white/12" />

                  <div className="flex items-center gap-1.5">
                    {CAR_PAINTS.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => onSelectPaint(p)}
                        className={`h-5 w-5 rounded-full border transition-transform hover:scale-110 ${
                          selectedPaintId === p.id ? 'border-white ring-2 ring-amber-400' : 'border-white/30'
                        }`}
                        style={{ backgroundColor: p.hex }}
                        title={p.name}
                        aria-label={`Paint ${p.name}`}
                      />
                    ))}
                  </div>

                  <div className="h-4 w-px bg-white/12" />

                  <button
                    onClick={onCycleCamera}
                    className="flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-slate-200 hover:bg-white/12"
                  >
                    <Camera className="h-3 w-3 text-amber-300" />
                    <span>{CAMERA_LABELS[hud.cameraMode]}</span>
                  </button>
                  <button
                    onClick={onResetCar}
                    className="flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-slate-200 hover:bg-white/12"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Reset</span>
                  </button>
                </div>
              )}

              {dockTab === 'gfx' && (
                <div className="flex items-center gap-1.5">
                  <span className="mr-1 text-[11px] text-slate-400">Quality:</span>
                  {(['low', 'medium', 'high', 'ultra'] as GraphicsPreset[]).map((preset) => (
                    <button
                      key={preset}
                      onClick={() => onSelectGraphics(preset)}
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        graphicsPreset === preset
                          ? 'border-amber-400/70 bg-amber-500/20 text-amber-200'
                          : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/12'
                      }`}
                    >
                      {GRAPHICS_PRESETS[preset].label}
                    </button>
                  ))}
                  <div className="mx-1 h-4 w-px bg-white/12" />
                  <span className="text-[11px] text-slate-400 tabular-nums">{hud.distanceKm.toFixed(1)} km driven</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Bottom-Right Forza Circular Tachometer & Speedometer */}
        <div className="pointer-events-auto relative hidden h-[132px] w-[132px] flex-col items-center justify-center rounded-full border border-white/14 bg-[#090d14]/84 shadow-2xl sm:flex">
          <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-[225deg]">
            <circle
              cx="50"
              cy="50"
              r="40"
              fill="none"
              stroke="rgba(255,255,255,0.12)"
              strokeWidth="6"
              strokeDasharray="188.4 251.2"
              strokeLinecap="round"
            />
            <circle
              cx="50"
              cy="50"
              r="40"
              fill="none"
              stroke={hud.rpm > 7200 ? '#ef4444' : hud.isNitroActive ? '#38bdf8' : '#f59e0b'}
              strokeWidth="6"
              strokeDasharray={arcLength}
              strokeDashoffset={dashOffset}
              strokeLinecap="round"
            />
          </svg>
          <div className="text-[10px] font-semibold tracking-wider text-slate-400">
            {hud.isDrifting ? 'DRIFT' : hud.surface}
          </div>
          <div className="font-display text-4xl leading-none font-bold text-white tabular-nums">
            {hud.speedKmh}
          </div>
          <div className="mt-0.5 flex items-center gap-2 text-[11px] font-semibold">
            <span className="text-slate-400">KM/H</span>
            <span className="rounded bg-white/12 px-1.5 py-0.5 font-display text-xs text-amber-300 tabular-nums">
              {hud.gear}
            </span>
          </div>
          <div className="mt-1 h-1 w-14 overflow-hidden rounded-full bg-white/15">
            <div className="h-full bg-sky-400 transition-[width] duration-75" style={{ width: `${hud.nitro}%` }} />
          </div>
        </div>
      </div>

      {/* Mobile Phone / Touch Controls (Independent Multi-Touch Landscape Layout) */}
      <div className="pointer-events-none fixed inset-x-3 bottom-3 z-30 flex items-end justify-between sm:inset-x-5 sm:bottom-36 lg:hidden">
        {/* Left Thumb: Steering Mode Switcher + Active Steering Input */}
        <div className="pointer-events-auto flex flex-col items-start gap-2 select-none">
          <div className="flex items-center gap-1 rounded-lg border border-white/15 bg-[#090d14]/84 p-0.5">
            {(['buttons', 'wheel', 'tilt'] as SteeringMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => void handleSelectSteerMode(m)}
                className={`rounded-md px-2 py-0.5 text-[10px] font-bold tracking-wide transition-colors ${
                  steeringMode === m ? 'bg-amber-500 text-slate-950' : 'text-slate-300'
                }`}
              >
                {STEER_MODE_LABELS[m]}
              </button>
            ))}
          </div>

          {steeringMode === 'buttons' && (
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                  onTouchChange({ left: true, right: false });
                }}
                onPointerUp={() => onTouchChange({ left: false })}
                onPointerCancel={() => onTouchChange({ left: false })}
                onLostPointerCapture={() => onTouchChange({ left: false })}
                className="flex h-16 w-16 touch-none items-center justify-center rounded-2xl border border-white/25 bg-[#090d14]/84 text-xl font-bold text-white shadow-xl active:scale-95 active:border-amber-400 active:bg-amber-500/40"
                aria-label="Steer Left"
              >
                ◀
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                  onTouchChange({ right: true, left: false });
                }}
                onPointerUp={() => onTouchChange({ right: false })}
                onPointerCancel={() => onTouchChange({ right: false })}
                onLostPointerCapture={() => onTouchChange({ right: false })}
                className="flex h-16 w-16 touch-none items-center justify-center rounded-2xl border border-white/25 bg-[#090d14]/84 text-xl font-bold text-white shadow-xl active:scale-95 active:border-amber-400 active:bg-amber-500/40"
                aria-label="Steer Right"
              >
                ▶
              </button>
            </div>
          )}

          {steeringMode === 'wheel' && (
            <div
              onPointerDown={handleWheelPointerDown}
              onPointerMove={handleWheelPointerMove}
              onPointerUp={handleWheelRelease}
              onPointerCancel={handleWheelRelease}
              onLostPointerCapture={handleWheelRelease}
              className="flex h-24 w-24 touch-none items-center justify-center rounded-full border-2 border-white/25 bg-[#090d14]/82 shadow-2xl"
              aria-label="Drag Steering Wheel"
            >
              <svg
                viewBox="0 0 100 100"
                className="h-20 w-20 transition-transform duration-75"
                style={{ transform: `rotate(${wheelAngleDeg}deg)` }}
              >
                <circle cx="50" cy="50" r="40" fill="none" stroke="#e2e8f0" strokeWidth="9" />
                <path d="M 46 10 L 54 10 L 54 19 L 46 19 Z" fill="#f59e0b" />
                <line x1="12" y1="50" x2="88" y2="50" stroke="#94a3b8" strokeWidth="7" />
                <line x1="50" y1="50" x2="50" y2="88" stroke="#94a3b8" strokeWidth="7" />
                <circle cx="50" cy="50" r="11" fill="#1e293b" stroke="#f59e0b" strokeWidth="3" />
              </svg>
            </div>
          )}

          {steeringMode === 'tilt' && (
            <div className="flex w-36 flex-col gap-1 rounded-xl border border-amber-400/45 bg-[#090d14]/84 px-3 py-2 text-[10px] font-semibold text-amber-200">
              <div className="flex items-center justify-between">
                <span>TILT STEER</span>
                <span className="tabular-nums">{Math.round(-tiltReadout * 100)}%</span>
              </div>
              <div className="relative h-2 w-full overflow-hidden rounded-full bg-white/15">
                <div className="absolute inset-y-0 left-1/2 w-0.5 bg-white/40" />
                <div
                  className="absolute inset-y-0 w-3 -translate-x-1/2 rounded-full bg-amber-400"
                  style={{ left: `${50 - tiltReadout * 45}%` }}
                />
              </div>
              {tiltError && <span className="text-[10px] text-red-300">{tiltError}</span>}
            </div>
          )}
        </div>

        {/* Center Compact Mobile Speedometer */}
        <div className="pointer-events-none mb-1 flex flex-col items-center rounded-xl border border-white/15 bg-[#090d14]/82 px-3 py-1 sm:hidden">
          <div className="flex items-baseline gap-1.5">
            <span className="font-display text-2xl leading-none font-bold text-white tabular-nums">
              {hud.speedKmh}
            </span>
            <span className="rounded bg-white/12 px-1 py-0.5 font-display text-[10px] font-bold text-amber-300">
              {hud.gear}
            </span>
          </div>
          <div className="text-[9px] font-semibold tracking-wider text-slate-400">
            {hud.isDrifting ? 'DRIFT' : hud.surface}
          </div>
        </div>

        {/* Right Thumb: Reset + Cam + Drift + Nitro + Brake + Gas */}
        <div className="pointer-events-auto flex flex-col items-end gap-2 select-none">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onResetCar}
              className="flex h-10 w-10 touch-none items-center justify-center rounded-xl border border-white/20 bg-[#090d14]/80 text-slate-200 active:scale-95"
              aria-label="Reset Car to Road"
              title="Reset to Road"
            >
              <RotateCcw className="h-4 w-4 text-slate-200" />
            </button>
            <button
              type="button"
              onClick={onCycleCamera}
              className="flex h-10 w-10 touch-none items-center justify-center rounded-xl border border-white/20 bg-[#090d14]/80 text-slate-200 active:scale-95"
              aria-label="Switch Camera"
            >
              <Camera className="h-4 w-4 text-amber-300" />
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // ignore
                }
                onTouchChange({ handbrake: true });
              }}
              onPointerUp={() => onTouchChange({ handbrake: false })}
              onPointerCancel={() => onTouchChange({ handbrake: false })}
              onLostPointerCapture={() => onTouchChange({ handbrake: false })}
              className="flex h-10 touch-none items-center justify-center rounded-xl border border-orange-400/45 bg-[#090d14]/82 px-3 text-[11px] font-bold tracking-wider text-orange-300 active:scale-95 active:bg-orange-500/35"
            >
              DRIFT
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // ignore
                }
                nosHeldRef.current = true;
                onTouchChange({ nitro: true, forward: true });
              }}
              onPointerUp={() => {
                nosHeldRef.current = false;
                onTouchChange({ nitro: false, forward: gasHeldRef.current });
              }}
              onPointerCancel={() => {
                nosHeldRef.current = false;
                onTouchChange({ nitro: false, forward: gasHeldRef.current });
              }}
              onLostPointerCapture={() => {
                nosHeldRef.current = false;
                onTouchChange({ nitro: false, forward: gasHeldRef.current });
              }}
              className="flex h-10 touch-none items-center justify-center rounded-xl border border-sky-400/60 bg-sky-500/25 px-3.5 text-[11px] font-bold tracking-wider text-sky-200 active:scale-95 active:bg-sky-400/50"
            >
              NOS
            </button>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // ignore
                }
                onTouchChange({ backward: true });
              }}
              onPointerUp={() => onTouchChange({ backward: false })}
              onPointerCancel={() => onTouchChange({ backward: false })}
              onLostPointerCapture={() => onTouchChange({ backward: false })}
              className="flex h-16 w-16 touch-none items-center justify-center rounded-2xl border border-red-400/45 bg-[#090d14]/84 text-xs font-bold tracking-wider text-red-300 shadow-xl active:scale-95 active:bg-red-500/35"
            >
              BRK
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // ignore
                }
                gasHeldRef.current = true;
                onTouchChange({ forward: true });
              }}
              onPointerUp={() => {
                gasHeldRef.current = false;
                onTouchChange({ forward: nosHeldRef.current });
              }}
              onPointerCancel={() => {
                gasHeldRef.current = false;
                onTouchChange({ forward: nosHeldRef.current });
              }}
              onLostPointerCapture={() => {
                gasHeldRef.current = false;
                onTouchChange({ forward: nosHeldRef.current });
              }}
              className="flex h-16 w-20 touch-none items-center justify-center rounded-2xl border border-amber-300/75 bg-amber-500/90 text-sm font-extrabold tracking-wider text-slate-950 shadow-xl active:scale-95 active:bg-amber-400"
            >
              GAS
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

function SunriseIcon({ className }: { className?: string }) {
  return <Sun className={className} />;
}
