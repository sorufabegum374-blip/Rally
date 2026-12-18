import React, { useState } from 'react';
import { MapPin, Navigation, Compass, X } from 'lucide-react';
import { REGION_LIST, REGIONS } from '../game/regions';
import { RegionId } from '../game/types';

interface WorldMapModalProps {
  currentRegionId: RegionId;
  discoveredIds: string[];
  onSelectRegion: (id: RegionId) => void;
  onClose: () => void;
}

export const WorldMapModal: React.FC<WorldMapModalProps> = ({
  currentRegionId,
  discoveredIds,
  onSelectRegion,
  onClose,
}) => {
  const [hoveredId, setHoveredId] = useState<RegionId>(currentRegionId);
  const active = REGIONS[hoveredId];
  const totalLandmarks = REGION_LIST.reduce((acc, r) => acc + r.landmarks.length, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#06090e]/92 p-4 md:p-8">
      <div className="flex h-full max-h-[820px] w-full max-w-[1260px] flex-col overflow-hidden rounded-xl border border-white/12 bg-[#0b1017] shadow-2xl">
        {/* Top Bar */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-3">
            <Compass className="h-5 w-5 text-amber-400" />
            <h2 className="font-display text-xl font-semibold tracking-wide text-white">
              Earth Horizon Atlas
            </h2>
            <span className="text-sm text-slate-400">·</span>
            <span className="text-sm text-slate-300 tabular-nums">
              {discoveredIds.length} / {totalLandmarks} landmarks discovered
            </span>
          </div>
          <button
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/12 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
            aria-label="Close World Map"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body: Stylized World SVG Projection + Selected Region Detail */}
        <div className="grid flex-1 grid-cols-1 overflow-hidden lg:grid-cols-12">
          {/* Interactive World Map Canvas */}
          <div className="relative flex flex-col justify-between bg-[#080d14] p-4 lg:col-span-8">
            <svg viewBox="0 0 1000 500" className="h-full w-full select-none">
              {/* Subtle graticule latitude / longitude lines */}
              {[100, 200, 300, 400].map((y) => (
                <line key={y} x1="0" y1={y} x2="1000" y2={y} stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
              ))}
              {[200, 400, 600, 800].map((x) => (
                <line key={x} x1={x} y1="0" x2={x} y2="500" stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
              ))}

              {/* Simplified stylized continent silhouettes */}
              <g fill="#162230" stroke="#2a3d52" strokeWidth="1.2">
                {/* North America */}
                <path d="M90,90 L215,65 L285,95 L260,155 L220,190 L205,235 L165,215 L125,165 Z" />
                {/* South America */}
                <path d="M235,255 L305,265 L345,320 L315,410 L270,445 L252,380 L230,310 Z" />
                {/* Europe */}
                <path d="M465,80 L565,65 L605,115 L560,145 L495,148 L465,120 Z" />
                {/* Africa */}
                <path d="M465,155 L565,155 L615,215 L585,335 L535,385 L495,305 L458,235 Z" />
                {/* Asia (with prominent Bengal delta highlight area) */}
                <path d="M600,72 L875,85 L920,155 L860,210 L795,245 L750,215 L710,235 L655,210 L605,165 Z" />
                {/* Australia / Oceania */}
                <path d="M800,295 L895,285 L930,340 L890,390 L815,375 Z" />
                {/* Arctic / Greenland */}
                <path d="M365,32 L440,28 L452,68 L395,78 Z" />
              </g>

              {/* Dashed connecting exploration flight arc from Bangladesh to active region */}
              {hoveredId !== 'bangladesh' && (
                <path
                  d={`M ${REGIONS.bangladesh.mapPos.x} ${REGIONS.bangladesh.mapPos.y} Q ${(REGIONS.bangladesh.mapPos.x + active.mapPos.x) / 2} ${Math.min(REGIONS.bangladesh.mapPos.y, active.mapPos.y) - 65} ${active.mapPos.x} ${active.mapPos.y}`}
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth="1.5"
                  strokeDasharray="5 5"
                  opacity="0.7"
                />
              )}

              {/* Region Pins */}
              {REGION_LIST.map((r) => {
                const isCurrent = r.id === currentRegionId;
                const isHovered = r.id === hoveredId;
                const discCount = r.landmarks.filter((l) => discoveredIds.includes(l.id)).length;
                return (
                  <g
                    key={r.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(r.id)}
                    onClick={() => setHoveredId(r.id)}
                    onDoubleClick={() => {
                      onSelectRegion(r.id);
                      onClose();
                    }}
                  >
                    {isHovered && (
                      <circle cx={r.mapPos.x} cy={r.mapPos.y} r="18" fill="rgba(245,158,11,0.18)" stroke="#f59e0b" strokeWidth="1.4" />
                    )}
                    <circle
                      cx={r.mapPos.x}
                      cy={r.mapPos.y}
                      r={r.isBangladesh ? 8.5 : 6.5}
                      fill={isCurrent ? '#10b981' : isHovered ? '#f59e0b' : '#cbd5e1'}
                      stroke="#090d14"
                      strokeWidth="2"
                    />
                    <text
                      x={r.mapPos.x}
                      y={r.mapPos.y + (r.isBangladesh ? 24 : 21)}
                      textAnchor="middle"
                      fill={isHovered ? '#ffffff' : '#cbd5e1'}
                      fontSize={r.isBangladesh ? '13' : '11'}
                      fontWeight={isHovered || r.isBangladesh ? '700' : '500'}
                      fontFamily="Plus Jakarta Sans, system-ui, sans-serif"
                    >
                      {r.country}
                      {discCount > 0 ? ` (${discCount}/${r.landmarks.length})` : ''}
                    </text>
                  </g>
                );
              })}
            </svg>

            {/* Quick region pills along bottom of map */}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {REGION_LIST.map((r) => (
                <button
                  key={r.id}
                  onClick={() => setHoveredId(r.id)}
                  className={`rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    hoveredId === r.id
                      ? 'border-amber-400/70 bg-amber-500/20 text-amber-200'
                      : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {r.isBangladesh ? 'Bangladesh (Featured)' : r.country}
                </button>
              ))}
            </div>
          </div>

          {/* Right Panel: Selected Region Details & Fast Travel */}
          <div className="flex flex-col justify-between border-t border-white/10 p-6 lg:col-span-4 lg:border-t-0 lg:border-l">
            <div className="overflow-y-auto pr-1">
              <div className="flex items-center gap-2 text-xs font-medium text-amber-400">
                <span>{active.continent}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{active.coordinates.label}</span>
              </div>
              <h3 className="mt-1.5 font-display text-2xl font-bold text-white">{active.name}</h3>
              <p className="mt-1 text-sm text-slate-400">{active.tagline}</p>

              <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-300">
                <span>{active.biomeLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{active.trafficSide === 'left' ? 'Left-side traffic' : 'Right-side traffic'}</span>
              </div>

              {active.subZones && (
                <div className="mt-5 border-t border-white/10 pt-4">
                  <div className="text-xs font-semibold text-slate-400">Featured Bangladesh Sub-Zones</div>
                  <div className="mt-2.5 space-y-2">
                    {active.subZones.map((sz) => (
                      <div key={sz.name} className="flex items-center justify-between text-sm">
                        <span className="text-slate-200">{sz.name}</span>
                        <span className="text-xs text-slate-400">{sz.label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-5 border-t border-white/10 pt-4">
                <div className="text-xs font-semibold text-slate-400">
                  Discoverable Landmarks ({active.landmarks.filter((l) => discoveredIds.includes(l.id)).length}/{active.landmarks.length})
                </div>
                <div className="mt-2.5 space-y-2.5">
                  {active.landmarks.map((lm) => {
                    const done = discoveredIds.includes(lm.id);
                    return (
                      <div key={lm.id} className="flex items-start gap-2.5">
                        <MapPin className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${done ? 'text-emerald-400' : 'text-slate-500'}`} />
                        <div>
                          <div className="text-sm font-medium text-slate-100">{lm.name}</div>
                          <div className="text-xs text-slate-400 tabular-nums">
                            {lm.biome} · {lm.elevationM}m
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <button
              onClick={() => {
                onSelectRegion(active.id);
                onClose();
              }}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 px-5 py-3 font-display text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400"
            >
              <Navigation className="h-4 w-4" />
              {active.id === currentRegionId ? 'Resume Driving Here' : `Travel to ${active.country}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
