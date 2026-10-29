import type { ItemStack, SerializedEffect, SerializedEntity, SerializedBrew, SerializedFurnace, SerializedSlot } from './types';
import type { Object3D } from 'three';
import type { GameDebugSurface } from './types';

type ChestSerializer = () => Record<string, SerializedSlot[]>;
type FurnaceSerializer = () => Record<string, SerializedFurnace>;
type BrewSerializer = () => Record<string, SerializedBrew>;
type MobSerializer = () => SerializedEntity[];
type EffectsSerializer = () => SerializedEffect[];
type FrameSerializer = () => Record<string, number>;
type AchvSerializer = () => string[];
type MapMarkerSerializer = () => Array<{ x: number; z: number; name?: string }> | undefined;
type MapMarkerRestorer = (value: unknown) => void;
type ContainerCursorSerializer = () => ItemStack | null;
type TouchDebugSurface = {
  state: () => Record<string, unknown>;
  pause: () => void;
  refresh: () => void;
};

declare global {
  interface Window {
    __syncCamFar?: () => void;
    __sky?: Object3D;
    GAME?: GameDebugSurface;
    webkitAudioContext?: typeof AudioContext;
    __chestSerializer?: ChestSerializer;
    __chestRestorer?: (value: unknown) => void;
    __furnaceSerializer?: FurnaceSerializer;
    __furnaceRestorer?: (value: unknown) => void;
    __brewSerializer?: BrewSerializer;
    __brewRestorer?: (value: unknown) => void;
    __mobSerializer?: MobSerializer;
    __mobRestorer?: (value: unknown) => void;
    __effectsSerializer?: EffectsSerializer;
    __effectsRestorer?: (value: unknown) => void;
    __frameSerializer?: FrameSerializer;
    __frameRestorer?: (value: unknown) => void;
    __mapMarkerSerializer?: MapMarkerSerializer;
    __mapMarkerRestorer?: MapMarkerRestorer;
    __statsSerializer?: () => Record<string, number>;
    __statsRestorer?: (value: unknown) => void;
    __tradeXpSerializer?: () => Array<[number, number]> | undefined;
    __tradeXpRestorer?: (value: unknown) => void;
    __achvSerializer?: AchvSerializer;
    __achvRestorer?: (value: unknown) => void;
    __containerCursorSerializers?: ContainerCursorSerializer[];
    __furnaceOpen?: boolean;
    __brewOpen?: boolean;
    __wasmCheck?: { len: number; sum: number };
    __wasmErr?: string;
    __rendererState?: 'initializing' | 'ready' | 'failed';
    __mcMeshPool?: { acq: number; hit: number; rel: number; drop: number };
    __mcMeshFallback?: { wasmFail: number; jsFallback: number; warned: boolean };
    __mcRedstone?: { updates: number; changes: number; passes: number; overflow: number; oscillations: number };
    __MCC_TOUCH__?: TouchDebugSurface;
  }

  var __chestSerializer: ChestSerializer | undefined;
  var __chestRestorer: ((value: unknown) => void) | undefined;
  var __furnaceSerializer: FurnaceSerializer | undefined;
  var __furnaceRestorer: ((value: unknown) => void) | undefined;
  var __brewSerializer: BrewSerializer | undefined;
  var __brewRestorer: ((value: unknown) => void) | undefined;
  var __mobSerializer: MobSerializer | undefined;
  var __mobRestorer: ((value: unknown) => void) | undefined;
  var __effectsSerializer: EffectsSerializer | undefined;
  var __effectsRestorer: ((value: unknown) => void) | undefined;
  var __frameSerializer: FrameSerializer | undefined;
  var __frameRestorer: ((value: unknown) => void) | undefined;
  var __mapMarkerSerializer: MapMarkerSerializer | undefined;
  var __mapMarkerRestorer: MapMarkerRestorer | undefined;
  var __statsSerializer: (() => Record<string, number>) | undefined;
  var __statsRestorer: ((value: unknown) => void) | undefined;
  var __tradeXpSerializer: (() => Array<[number, number]> | undefined) | undefined;
  var __tradeXpRestorer: ((value: unknown) => void) | undefined;
  var __achvSerializer: AchvSerializer | undefined;
  var __achvRestorer: ((value: unknown) => void) | undefined;
  var __containerCursorSerializers: ContainerCursorSerializer[] | undefined;
  var __furnaceOpen: boolean | undefined;
  var __brewOpen: boolean | undefined;
  var __wasmCheck: { len: number; sum: number } | undefined;
  var __wasmErr: string | undefined;
  var __rendererState: 'initializing' | 'ready' | 'failed' | undefined;
  var __mcMeshPool: { acq: number; hit: number; rel: number; drop: number } | undefined;
  var __mcMeshFallback: { wasmFail: number; jsFallback: number; warned: boolean } | undefined;
  var __mcRedstone: { updates: number; changes: number; passes: number; overflow: number; oscillations: number } | undefined;
  var __PARITY_RESULT: unknown;
}

export {};
