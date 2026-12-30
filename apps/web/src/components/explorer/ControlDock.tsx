import { memo, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import * as Tooltip from '@radix-ui/react-tooltip';
import {
  Box,
  ChevronsLeft,
  ChevronsRight,
  Compass,
  EyeOff,
  Frame,
  Gauge,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  PersonStanding,
  RotateCcw,
  Scan,
  Sparkles,
  SquareStack,
  SunMoon,
  Tag,
  Video,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { CameraViewMode } from '@gitcity/renderer-3d';
import { useShallow } from 'zustand/react/shallow';
import { useCityStore } from '../../stores/cityStore.js';
import { uiOverlayIsolationProps } from '../../utils/uiEvents.js';

export type SidePanel = 'motion' | 'daynight' | 'quality' | null;

const CAMERA_MODES: Array<{
  mode: CameraViewMode;
  label: string;
  aria: string;
  hint: string;
  icon: LucideIcon;
}> = [
  { mode: 'isometric', label: 'Isometric', aria: 'Isometric view', hint: 'Angled overview. Drag to orbit, scroll to zoom.', icon: Box },
  { mode: 'perspective', label: 'Perspective', aria: 'Perspective view', hint: 'Lower skyline angle with more depth.', icon: Compass },
  { mode: 'topdown', label: 'Top-down', aria: 'Top-down map view', hint: 'Straight down, like a street map.', icon: SquareStack },
  { mode: 'cinematic', label: 'Cinematic flyover', aria: 'Cinematic flyover mode', hint: 'A camera tour of the city. Pick a route under Animations.', icon: Video },
  { mode: 'first_person', label: 'First person', aria: 'First-person walk mode (WASD)', hint: 'Walk the streets with W A S D, drag to look.', icon: PersonStanding },
];

type DockIcon = (props: { className?: string }) => React.ReactNode;
const glyph = (text: string): DockIcon =>
  function Glyph() {
    return <span className="w-[1.05rem] text-center text-[13px] leading-none font-extrabold" aria-hidden>{text}</span>;
  };
const Glyph2D = glyph('2D');
const Glyph3D = glyph('3D');

export const GLIDE = { type: 'spring', stiffness: 420, damping: 34, mass: 0.9 } as const;

interface DockButtonProps {
  icon: LucideIcon | DockIcon;
  label: string;
  /** Accessible name when it should say more than the label. */
  aria?: string;
  hint: string;
  expanded: boolean;
  active?: boolean;
  /** An on/off setting, drawn lighter than the one camera mode in use. */
  toggle?: boolean;
  /** Spans both columns and always shows its label. */
  wide?: boolean;
  /** Buttons sharing a name share one highlight, which slides between them. */
  slide?: string;
  onClick: () => void;
}

function DockButton({ icon: Icon, label, aria, hint, expanded, active, toggle, wide, slide, onClick }: DockButtonProps) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <button
          type="button"
          onClick={onClick}
          aria-label={aria ?? label}
          aria-pressed={active}
          className={`group relative flex items-center gap-2 h-[2.1rem] rounded-xl text-[13px] font-semibold cursor-pointer w-full min-w-0 ${wide ? 'col-span-2' : ''} ${
            expanded ? 'px-2' : 'justify-center'
          } ${
            !active
              ? 'hover:bg-[var(--bg-hover)]'
              : toggle
                ? 'bg-[var(--bg-surface-elevated)] text-[var(--accent-primary)] inset-ring-2 inset-ring-[var(--accent-primary)]'
                : slide
                  ? 'text-[var(--on-accent)]'
                  : 'btn-primary'
          }`}
        >
          {active && slide && (
            <motion.span layoutId={slide} transition={GLIDE} className="absolute inset-0 rounded-xl bg-[var(--accent-primary)]" aria-hidden />
          )}
          <span className="dock-icon relative inline-flex">
            <Icon className="w-[1.05rem] h-[1.05rem] shrink-0" aria-hidden />
          </span>
          {(expanded || wide) && <span className="relative truncate">{wide && !expanded ? label.split(': ')[1]!.split(' ')[0] : label}</span>}
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side="left"
          sideOffset={12}
          className="z-50 max-w-56 px-3 py-2 rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs leading-snug shadow-lg pointer-events-none"
        >
          <span className="block font-bold">{label}</span>
          <span className="block opacity-85">{hint}</span>
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

function DockGroup({ title, expanded, children }: { title: string; expanded: boolean; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={title} className="py-1.5 first:pt-0 last:pb-0 border-b last:border-0 border-[var(--border-subtle)]">
      {expanded && <h3 className="px-2 pb-1 text-xs font-bold text-[var(--text-secondary)]">{title}</h3>}
      <div className="grid grid-cols-2 gap-0.5">{children}</div>
    </div>
  );
}

interface ControlDockProps {
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  panel: SidePanel;
  onPanelChange: (panel: SidePanel) => void;
  onToggleFullscreen: () => void;
}

export const ControlDock = memo(function ControlDock({
  expanded,
  onExpandedChange,
  panel,
  onPanelChange,
  onToggleFullscreen,
}: ControlDockProps) {
  const s = useCityStore(
    useShallow((state) => ({
      cameraMode: state.cameraMode,
      orthographic: state.orthographic,
      minimapOpen: state.minimapOpen,
      force2D: state.force2DFallback,
      showLabels: state.customization.showLabels,
      qualityPreset: state.qualityPreset,
    })),
  );
  const actions = useCityStore.getState();
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const sync = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);

  const togglePanel = (id: Exclude<SidePanel, null>) => onPanelChange(panel === id ? null : id);

  return (
    <Tooltip.Provider delayDuration={250} skipDelayDuration={400}>
      <div
        {...uiOverlayIsolationProps}
        role="toolbar"
        aria-orientation="vertical"
        aria-label="Camera and display controls"
        data-testid="control-dock"
        className="control-dock rounded-2xl glass-panel p-1.5"
      >
        <button
          type="button"
          onClick={() => onExpandedChange(!expanded)}
          aria-expanded={expanded}
          aria-label={expanded ? 'Collapse control labels' : 'Show control labels'}
          className={`w-full h-8 mb-1 flex items-center gap-2 rounded-xl text-[13px] font-bold cursor-pointer hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] ${
            expanded ? 'px-2' : 'justify-center'
          }`}
        >
          {expanded ? <ChevronsRight className="w-4 h-4" /> : <ChevronsLeft className="w-4 h-4" />}
          {expanded && 'Hide labels'}
        </button>

        <DockGroup title="Navigation" expanded={expanded}>
          <DockButton icon={ZoomIn} label="Zoom in" hint="Move closer. Scrolling does the same." expanded={expanded} onClick={() => actions.triggerZoomStep(1)} />
          <DockButton icon={ZoomOut} label="Zoom out" hint="Move further away." expanded={expanded} onClick={() => actions.triggerZoomStep(-1)} />
          <DockButton icon={Scan} label="Fit entire city" hint="Frame every district at once." expanded={expanded} onClick={actions.fitCityToViewport} />
          <DockButton icon={RotateCcw} label="Reset camera" hint="Return to the starting isometric view." expanded={expanded} onClick={actions.triggerCameraReset} />
        </DockGroup>

        <DockGroup title="Camera" expanded={expanded}>
          {CAMERA_MODES.map((m) => {
            const active = s.cameraMode === m.mode;
            const leavable = m.mode === 'cinematic' || m.mode === 'first_person';
            return (
              <DockButton
                key={m.mode}
                icon={m.icon}
                label={m.label}
                aria={m.aria}
                hint={active && leavable ? 'Click again to return to isometric.' : m.hint}
                expanded={expanded}
                active={active}
                slide="camera-mode"
                onClick={() => actions.setCameraMode(active && leavable ? 'isometric' : m.mode)}
              />
            );
          })}
          <DockButton
            icon={Frame}
            label="Flat projection"
            aria="Toggle orthographic projection"
            hint="Remove perspective, so distant buildings keep their size."
            expanded={expanded}
            active={s.orthographic} toggle
            onClick={() => actions.setOrthographic(!s.orthographic)}
          />
        </DockGroup>

        <DockGroup title="Display and exploration" expanded={expanded}>
          <DockButton icon={Sparkles} label="Animations" aria="Animation controls" hint="Traffic, people, tours and the calendar park." expanded={expanded} active={panel === 'motion'} toggle onClick={() => togglePanel('motion')} />
          <DockButton icon={SunMoon} label="Day and night" aria="Day and night controls" hint="Set the time of day or let it cycle." expanded={expanded} active={panel === 'daynight'} toggle onClick={() => togglePanel('daynight')} />
          <DockButton icon={Tag} label="City labels" aria="Toggle city labels" hint="Show or hide the name plates over the city." expanded={expanded} active={s.showLabels} toggle onClick={() => actions.updateCustomization({ showLabels: !s.showLabels })} />
          <DockButton icon={MapIcon} label="City map" aria="Toggle city mini-map" hint="A small plan of the districts. Click one to fly there." expanded={expanded} active={s.minimapOpen} toggle onClick={() => actions.setMinimapOpen(!s.minimapOpen)} />
          <DockButton
            icon={isFullscreen ? Minimize2 : Maximize2}
            label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            aria={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            hint="Use the whole screen. Esc leaves."
            expanded={expanded}
            active={isFullscreen} toggle
            onClick={onToggleFullscreen}
          />
          <DockButton icon={EyeOff} label="Hide interface" aria="Hide interface for screenshot mode" hint="Clear the screen for a screenshot." expanded={expanded} onClick={() => actions.setUiHidden(true)} />
          <DockButton
            icon={s.force2D ? Glyph3D : Glyph2D}
            label={s.force2D ? 'Switch to 3D' : 'Switch to 2D'}
            aria={s.force2D ? 'Switch to 3D renderer' : 'Switch to 2D renderer'}
            hint={s.force2D ? 'Go back to the full 3D city.' : 'A light drawing for slow devices.'}
            expanded={expanded}
            active={s.force2D} toggle
            onClick={() => actions.setForce2DFallback(!s.force2D)}
          />
        </DockGroup>

        <DockGroup title="Display quality" expanded={expanded}>
          <DockButton
            wide
            icon={Gauge}
            label={`Quality: ${QUALITY_LABELS[s.qualityPreset]}`}
            aria="Rendering quality"
            hint="Trade detail for smoothness and battery."
            expanded={expanded}
            active={panel === 'quality'} toggle
            onClick={() => togglePanel('quality')}
          />
        </DockGroup>
      </div>
    </Tooltip.Provider>
  );
});

export const QUALITY_LABELS = {
  battery: 'Battery saver',
  low: 'Low',
  balanced: 'Balanced',
  high: 'High',
  ultra: 'Ultra',
} as const;
