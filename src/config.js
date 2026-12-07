// -----------------------------------------------------------------------------
// Global configuration constants
// -----------------------------------------------------------------------------

export const CHUNK_SIZE = 16;
export const CHUNK_HEIGHT = 128;
export const CHUNK_VOLUME = CHUNK_SIZE * CHUNK_SIZE * CHUNK_HEIGHT;
export const WATER_LEVEL = 42;

export const DEFAULT_RENDER_DISTANCE = 5; // in chunks (radius)
export const MAX_RENDER_DISTANCE = 8;
export const MIN_RENDER_DISTANCE = 3;
export const UNLOAD_MARGIN = 2;

export const DAY_LENGTH = 480; // seconds for a full day/night cycle

export const PLAYER_WIDTH = 0.6;
export const PLAYER_HEIGHT = 1.8;
export const PLAYER_EYE = 1.62;
export const PLAYER_REACH = 6.0;
export const GRAVITY = 30;
export const JUMP_SPEED = 8.6;
export const WALK_SPEED = 4.4;
export const SPRINT_SPEED = 6.9;
export const SWIM_SPEED = 3.0;
export const FLY_SPEED = 11.0;

export const SAVE_KEY = 'voxelcraft.save.v1';
export const SETTINGS_KEY = 'voxelcraft.settings.v1';

export const MAX_STACK = 64;
export const APPLE_ID = 200;

export const BIOME = {
  PLAINS: 0,
  FOREST: 1,
  DESERT: 2,
  SNOW: 3,
};
