import { create } from 'zustand';
import type { CameraViewMode, CinematicTourType, QualityPreset } from '@gitcity/renderer-3d';
import {
  CityCustomizationSchema,
  type CalendarParkTile,
  type CityBuilding,
  type CityCustomization,
  type CityDistrict,
  type DayNightPhase,
} from '@gitcity/shared-types';
import { detectIntegratedGpu, initialQualityPreset } from '../utils/qualityPreset.js';

export type DockSection =
  | 'explore'
  | 'timeline'
  | 'districts'
  | 'achievements'
  | 'compare'
  | 'customize'
  | 'export';

export type UiThemeMode = 'light' | 'dark' | 'system';

export type ParkAnimationMode = 'construction' | 'wave' | 'chronological' | 'static';

export interface CameraCommand {
  type:
    | 'fit_city'
    | 'reset'
    | 'zoom_in'
    | 'zoom_out'
    | 'focus_point'
    | 'preset';
  mode?: CameraViewMode;
  target?: { x: number; y: number; z: number; height?: number; radius?: number };
  nonce: number;
}

export interface AnimationControlState {
  master: boolean;
  vehicles: boolean;
  pedestrians: boolean;
  environment: boolean;
  buildingLights: boolean;
  parkAnimation: boolean;
}

export const DEFAULT_CUSTOMIZATION: CityCustomization = CityCustomizationSchema.parse({});

interface CityExplorerState {
  activeDock: DockSection;
  selectedBuilding: CityBuilding | null;
  hoveredBuildingId: string | null;
  selectedDistrict: CityDistrict | null;
  selectedCalendarTile: CalendarParkTile | null;
  hoveredCalendarTile: CalendarParkTile | null;
  selectedYear: number | null;
  analyticsOpen: boolean;

  // Unified Camera & Rendering State
  cameraMode: CameraViewMode;
  orthographic: boolean;
  cameraCommand: CameraCommand | null;
  cameraResetNonce: number;
  zoomStepDelta: number;
  zoomNonce: number;
  cinematicTourType: CinematicTourType;
  cinematicPlaying: boolean;
  cinematicSpeed: 0.5 | 1 | 2;
  qualityPreset: QualityPreset;
  recommendedPreset: QualityPreset;
  measuredFps: number | null;
  force2DFallback: boolean;
  webglLost: boolean;
  animationsEnabled: boolean;

  // Animation Control Center
  animationPanelOpen: boolean;
  animationControls: AnimationControlState;
  animationSpeed: 0.5 | 1 | 2;

  // Contribution Park 2.0 Playback
  parkPanelOpen: boolean;
  parkAnimationMode: ParkAnimationMode;
  parkAnimationPlaying: boolean;
  parkAnimationSpeed: 0.5 | 1 | 2;

  // Dynamic Day/Night Cycle
  dayNightPhase: DayNightPhase;
  dayNightTimeHours: number; // 0..24
  dayNightAutoCycle: boolean;
  dayNightSpeed: 0.5 | 1 | 2;

  // Workspace Visibility & Mini-Map
  uiHidden: boolean;
  minimapOpen: boolean;
  profileCollapsed: boolean;

  // Timeline state
  timelineMonthIndex: number; // 0..11
  timelinePlaying: boolean;
  timelineSpeed: 0.5 | 1 | 2;

  // UI theme & accessibility
  uiThemeMode: UiThemeMode;
  highContrast: boolean;
  reducedMotion: boolean;

  // Customization + Undo/Redo
  customization: CityCustomization;
  undoStack: CityCustomization[];
  redoStack: CityCustomization[];

  // Actions
  setActiveDock: (dock: DockSection) => void;
  selectBuilding: (building: CityBuilding | null, options?: { focusCamera?: boolean }) => void;
  setHoveredBuildingId: (id: string | null) => void;
  selectDistrict: (district: CityDistrict | null, options?: { focusCamera?: boolean }) => void;
  selectCalendarTile: (tile: CalendarParkTile | null) => void;
  setHoveredCalendarTile: (tile: CalendarParkTile | null) => void;
  clearSelections: () => void;
  setSelectedYear: (year: number | null) => void;
  setAnalyticsOpen: (open: boolean) => void;

  // Unified Camera Actions
  setCameraMode: (mode: CameraViewMode) => void;
  setOrthographic: (ortho: boolean) => void;
  fitCityToViewport: () => void;
  focusBuilding: (building: CityBuilding) => void;
  focusDistrict: (district: CityDistrict) => void;
  focusCalendarPark: (center: { x: number; z: number; width: number; depth: number }) => void;
  triggerCameraReset: () => void;
  triggerZoomStep: (delta: number) => void;
  setCinematicTourType: (tour: CinematicTourType) => void;
  setCinematicPlaying: (playing: boolean) => void;
  setCinematicSpeed: (speed: 0.5 | 1 | 2) => void;
  interruptCinematic: () => void;

  setQualityPreset: (preset: QualityPreset) => void;
  setMeasuredFps: (fps: number | null) => void;
  setForce2DFallback: (fallback: boolean) => void;
  setWebglLost: (lost: boolean) => void;
  setAnimationsEnabled: (enabled: boolean) => void;

  setAnimationPanelOpen: (open: boolean) => void;
  updateAnimationControls: (patch: Partial<AnimationControlState>) => void;
  setAnimationSpeed: (speed: 0.5 | 1 | 2) => void;

  setParkPanelOpen: (open: boolean) => void;
  setParkAnimationMode: (mode: ParkAnimationMode) => void;
  setParkAnimationPlaying: (playing: boolean) => void;
  setParkAnimationSpeed: (speed: 0.5 | 1 | 2) => void;

  setDayNightPhase: (phase: DayNightPhase) => void;
  setDayNightTimeHours: (hours: number) => void;
  setDayNightAutoCycle: (auto: boolean) => void;
  setDayNightSpeed: (speed: 0.5 | 1 | 2) => void;
  resetDayNight: () => void;

  setUiHidden: (hidden: boolean) => void;
  setMinimapOpen: (open: boolean) => void;
  setProfileCollapsed: (collapsed: boolean) => void;
  resetWorkspace: () => void;

  setTimelineMonthIndex: (index: number) => void;
  setTimelinePlaying: (playing: boolean) => void;
  setTimelineSpeed: (speed: 0.5 | 1 | 2) => void;

  setUiThemeMode: (mode: UiThemeMode) => void;
  setHighContrast: (enabled: boolean) => void;
  setReducedMotion: (enabled: boolean) => void;

  updateCustomization: (patch: Partial<CityCustomization>, recordHistory?: boolean) => void;
  replaceCustomization: (next: CityCustomization) => void;
  resetCustomization: () => void;
  undoCustomization: () => void;
  redoCustomization: () => void;
}

const isMobileViewport =
  typeof window !== 'undefined' ? window.matchMedia('(max-width: 768px)').matches : false;
const hwConcurrency =
  typeof navigator !== 'undefined' ? navigator.hardwareConcurrency ?? 4 : 4;
const initialPreset = initialQualityPreset(
  isMobileViewport,
  hwConcurrency,
  // Only the many-core case depends on it, so others skip the check.
  !isMobileViewport && hwConcurrency > 6 && detectIntegratedGpu(),
);
const initialReducedMotion =
  typeof window !== 'undefined'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;

let commandSeq = 1;
const nextNonce = () => {
  commandSeq += 1;
  return commandSeq;
};

export const useCityStore = create<CityExplorerState>((set) => ({
  activeDock: 'explore',
  selectedBuilding: null,
  hoveredBuildingId: null,
  selectedDistrict: null,
  selectedCalendarTile: null,
  hoveredCalendarTile: null,
  selectedYear: null,
  analyticsOpen: false,

  cameraMode: 'isometric',
  orthographic: false,
  cameraCommand: null,
  cameraResetNonce: 0,
  zoomStepDelta: 0,
  zoomNonce: 0,
  cinematicTourType: 'overview',
  cinematicPlaying: true,
  cinematicSpeed: 1,
  qualityPreset: initialPreset,
  recommendedPreset: initialPreset,
  measuredFps: null,
  force2DFallback: false,
  webglLost: false,
  animationsEnabled: !initialReducedMotion,

  animationPanelOpen: false,
  animationControls: {
    master: !initialReducedMotion,
    vehicles: true,
    pedestrians: true,
    environment: true,
    buildingLights: true,
    parkAnimation: true,
  },
  animationSpeed: 1,

  parkPanelOpen: false,
  parkAnimationMode: 'wave',
  parkAnimationPlaying: true,
  parkAnimationSpeed: 1,

  dayNightPhase: 'auto',
  dayNightTimeHours: 12,
  dayNightAutoCycle: false,
  dayNightSpeed: 1,

  uiHidden: false,
  minimapOpen: !isMobileViewport,
  profileCollapsed: false,

  timelineMonthIndex: 11,
  timelinePlaying: false,
  timelineSpeed: 1,

  uiThemeMode: 'light',
  highContrast: false,
  reducedMotion: initialReducedMotion,

  customization: DEFAULT_CUSTOMIZATION,
  undoStack: [],
  redoStack: [],

  setActiveDock: (activeDock) =>
    set({
      activeDock,
      analyticsOpen: activeDock === 'explore' ? false : false,
    }),

  selectBuilding: (selectedBuilding, options) =>
    set((s) => ({
      selectedBuilding,
      selectedDistrict: null,
      selectedCalendarTile: null,
      cameraCommand:
        selectedBuilding && options?.focusCamera
          ? {
              type: 'focus_point',
              target: {
                x: selectedBuilding.position.x,
                y: selectedBuilding.height,
                z: selectedBuilding.position.z,
                height: selectedBuilding.height,
                radius: Math.max(
                  selectedBuilding.footprint.width,
                  selectedBuilding.footprint.depth,
                ) * 0.7,
              },
              nonce: nextNonce(),
            }
          : s.cameraCommand,
    })),

  setHoveredBuildingId: (hoveredBuildingId) => set({ hoveredBuildingId }),

  selectDistrict: (selectedDistrict, options) =>
    set((s) => ({
      selectedDistrict,
      selectedBuilding: null,
      selectedCalendarTile: null,
      cameraCommand:
        selectedDistrict && options?.focusCamera
          ? {
              type: 'focus_point',
              target: {
                x: selectedDistrict.center.x,
                y: 8,
                z: selectedDistrict.center.z,
                height: 10,
                radius: Math.max(
                  selectedDistrict.bounds.maxX - selectedDistrict.bounds.minX,
                  selectedDistrict.bounds.maxZ - selectedDistrict.bounds.minZ,
                ) * 0.45,
              },
              nonce: nextNonce(),
            }
          : s.cameraCommand,
    })),

  selectCalendarTile: (selectedCalendarTile) =>
    set({
      selectedCalendarTile,
      selectedBuilding: null,
      selectedDistrict: null,
    }),

  setHoveredCalendarTile: (hoveredCalendarTile) => set({ hoveredCalendarTile }),

  clearSelections: () =>
    set({
      selectedBuilding: null,
      selectedDistrict: null,
      selectedCalendarTile: null,
    }),

  setSelectedYear: (selectedYear) => set({ selectedYear }),
  setAnalyticsOpen: (analyticsOpen) =>
    set((s) => ({
      analyticsOpen,
      activeDock: analyticsOpen ? 'explore' : s.activeDock,
    })),

  setCameraMode: (cameraMode) =>
    set({
      cameraMode,
      orthographic: cameraMode === 'topdown',
      cinematicPlaying: cameraMode === 'cinematic',
      cameraCommand: {
        type: 'preset',
        mode: cameraMode,
        nonce: nextNonce(),
      },
    }),

  setOrthographic: (orthographic) => set({ orthographic }),

  fitCityToViewport: () =>
    set((s) => ({
      cameraMode: s.cameraMode === 'cinematic' || s.cameraMode === 'first_person' ? 'isometric' : s.cameraMode,
      cinematicPlaying: false,
      cameraCommand: {
        type: 'fit_city',
        nonce: nextNonce(),
      },
    })),

  focusBuilding: (building) =>
    set((s) => ({
      selectedBuilding: building,
      selectedDistrict: null,
      selectedCalendarTile: null,
      cameraMode: s.cameraMode === 'cinematic' || s.cameraMode === 'first_person' ? 'isometric' : s.cameraMode,
      cinematicPlaying: false,
      cameraCommand: {
        type: 'focus_point',
        target: {
          x: building.position.x,
          y: building.height,
          z: building.position.z,
          height: building.height,
          radius: Math.max(building.footprint.width, building.footprint.depth) * 0.7,
        },
        nonce: nextNonce(),
      },
    })),

  focusDistrict: (district) =>
    set((s) => ({
      selectedDistrict: district,
      selectedBuilding: null,
      selectedCalendarTile: null,
      cameraMode: s.cameraMode === 'cinematic' || s.cameraMode === 'first_person' ? 'isometric' : s.cameraMode,
      cinematicPlaying: false,
      cameraCommand: {
        type: 'focus_point',
        target: {
          x: district.center.x,
          y: 8,
          z: district.center.z,
          height: 10,
          radius: Math.max(
            district.bounds.maxX - district.bounds.minX,
            district.bounds.maxZ - district.bounds.minZ,
          ) * 0.45,
        },
        nonce: nextNonce(),
      },
    })),

  focusCalendarPark: (parkBox) =>
    set({
      cameraMode: 'isometric',
      orthographic: false,
      cinematicPlaying: false,
      cameraCommand: {
        type: 'focus_point',
        target: {
          x: parkBox.x + parkBox.width / 2,
          y: 3,
          z: parkBox.z + parkBox.depth / 2,
          height: 4,
          radius: Math.max(parkBox.width, parkBox.depth) * 0.42,
        },
        nonce: nextNonce(),
      },
    }),

  triggerCameraReset: () =>
    set((s) => ({
      cameraResetNonce: s.cameraResetNonce + 1,
      cameraMode: 'isometric',
      orthographic: false,
      cinematicPlaying: false,
      cameraCommand: {
        type: 'reset',
        mode: 'isometric',
        nonce: nextNonce(),
      },
    })),

  triggerZoomStep: (delta) =>
    set((s) => ({
      zoomStepDelta: delta,
      zoomNonce: s.zoomNonce + 1,
      cinematicPlaying: false,
      cameraCommand: {
        type: delta > 0 ? 'zoom_in' : 'zoom_out',
        nonce: nextNonce(),
      },
    })),

  setCinematicTourType: (cinematicTourType) =>
    set({
      cinematicTourType,
      cameraMode: 'cinematic',
      orthographic: false,
      cinematicPlaying: true,
    }),

  setCinematicPlaying: (cinematicPlaying) => set({ cinematicPlaying }),
  setCinematicSpeed: (cinematicSpeed) => set({ cinematicSpeed }),

  interruptCinematic: () =>
    set((s) =>
      s.cameraMode === 'cinematic'
        ? { cameraMode: 'isometric', cinematicPlaying: false }
        : s.cinematicPlaying
          ? { cinematicPlaying: false }
          : s,
    ),

  setQualityPreset: (qualityPreset) => set({ qualityPreset }),
  setMeasuredFps: (measuredFps) =>
    set(() => {
      if (measuredFps === null) return { measuredFps: null };
      const recommendedPreset: QualityPreset =
        measuredFps < 24
          ? 'battery'
          : measuredFps < 36
            ? 'low'
            : measuredFps < 50
              ? 'balanced'
              : 'high';
      return { measuredFps, recommendedPreset: isMobileViewport && recommendedPreset === 'high' ? 'balanced' : recommendedPreset };
    }),
  setForce2DFallback: (force2DFallback) => set({ force2DFallback }),
  setWebglLost: (webglLost) => set({ webglLost }),
  setAnimationsEnabled: (animationsEnabled) =>
    set((s) => ({
      animationsEnabled,
      animationControls: { ...s.animationControls, master: animationsEnabled },
    })),

  setAnimationPanelOpen: (animationPanelOpen) => set({ animationPanelOpen }),
  updateAnimationControls: (patch) =>
    set((s) => {
      const next = { ...s.animationControls, ...patch };
      return {
        animationControls: next,
        animationsEnabled: next.master,
      };
    }),
  setAnimationSpeed: (animationSpeed) => set({ animationSpeed }),

  setParkPanelOpen: (parkPanelOpen) => set({ parkPanelOpen }),
  setParkAnimationMode: (parkAnimationMode) => set({ parkAnimationMode }),
  setParkAnimationPlaying: (parkAnimationPlaying) => set({ parkAnimationPlaying }),
  setParkAnimationSpeed: (parkAnimationSpeed) => set({ parkAnimationSpeed }),

  setDayNightPhase: (dayNightPhase) => set({ dayNightPhase, dayNightAutoCycle: false }),
  setDayNightTimeHours: (dayNightTimeHours) =>
    set({ dayNightTimeHours: ((dayNightTimeHours % 24) + 24) % 24, dayNightPhase: 'auto' }),
  setDayNightAutoCycle: (dayNightAutoCycle) => set({ dayNightAutoCycle, dayNightPhase: 'auto' }),
  setDayNightSpeed: (dayNightSpeed) => set({ dayNightSpeed }),
  resetDayNight: () =>
    set((s) => ({
      dayNightPhase: 'auto',
      dayNightTimeHours: 12,
      dayNightAutoCycle: false,
      customization: { ...s.customization, timeOfDay: 'auto' },
    })),

  setUiHidden: (uiHidden) => set({ uiHidden }),
  setMinimapOpen: (minimapOpen) => set({ minimapOpen }),
  setProfileCollapsed: (profileCollapsed) => set({ profileCollapsed }),

  resetWorkspace: () =>
    set((s) => ({
      activeDock: 'explore',
      analyticsOpen: false,
      animationPanelOpen: false,
      parkPanelOpen: false,
      uiHidden: false,
      selectedBuilding: null,
      selectedDistrict: null,
      selectedCalendarTile: null,
      cameraMode: 'isometric',
      orthographic: false,
      cinematicPlaying: false,
      cameraResetNonce: s.cameraResetNonce + 1,
      cameraCommand: { type: 'reset', mode: 'isometric', nonce: nextNonce() },
    })),

  setTimelineMonthIndex: (timelineMonthIndex) =>
    set({ timelineMonthIndex: Math.max(0, Math.min(11, timelineMonthIndex)) }),
  setTimelinePlaying: (timelinePlaying) => set({ timelinePlaying }),
  setTimelineSpeed: (timelineSpeed) => set({ timelineSpeed }),

  setUiThemeMode: (uiThemeMode) => set({ uiThemeMode }),
  setHighContrast: (highContrast) => set({ highContrast }),
  setReducedMotion: (reducedMotion) =>
    set((s) => ({
      reducedMotion,
      animationsEnabled: !reducedMotion,
      animationControls: { ...s.animationControls, master: !reducedMotion },
    })),

  updateCustomization: (patch, recordHistory = true) =>
    set((s) => {
      const next = CityCustomizationSchema.parse({ ...s.customization, ...patch });
      return {
        customization: next,
        undoStack: recordHistory ? [...s.undoStack.slice(-24), s.customization] : s.undoStack,
        redoStack: recordHistory ? [] : s.redoStack,
      };
    }),
  replaceCustomization: (next) =>
    set((s) => ({
      customization: CityCustomizationSchema.parse(next),
      undoStack: [...s.undoStack.slice(-24), s.customization],
      redoStack: [],
    })),
  resetCustomization: () =>
    set((s) => ({
      customization: DEFAULT_CUSTOMIZATION,
      undoStack: [...s.undoStack.slice(-24), s.customization],
      redoStack: [],
    })),
  undoCustomization: () =>
    set((s) => {
      if (s.undoStack.length === 0) return s;
      const previous = s.undoStack[s.undoStack.length - 1]!;
      return {
        customization: previous,
        undoStack: s.undoStack.slice(0, -1),
        redoStack: [s.customization, ...s.redoStack.slice(0, 24)],
      };
    }),
  redoCustomization: () =>
    set((s) => {
      if (s.redoStack.length === 0) return s;
      const next = s.redoStack[0]!;
      return {
        customization: next,
        undoStack: [...s.undoStack.slice(-24), s.customization],
        redoStack: s.redoStack.slice(1),
      };
    }),
}));
