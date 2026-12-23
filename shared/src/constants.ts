export const GAME_NAME = 'Cinderfront';
export const PROTOCOL_VERSION = 1;

/** Every input command advances the simulation by exactly this much, on client and server alike. */
export const STEP = 1 / 60;
export const SERVER_TICK_HZ = 30;
export const INTERP_DELAY_MS = 100;
/** Furthest back in time the server will rewind other players when validating a shot. */
export const MAX_REWIND_MS = 300;

export const PLAYER = {
  radius: 0.34,
  standHeight: 1.8,
  crouchHeight: 1.22,
  standEye: 1.64,
  crouchEye: 1.04,
  runSpeed: 4.9,
  sprintSpeed: 6.7,
  adsSpeed: 2.7,
  crouchSpeed: 2.3,
  backFactor: 0.82,
  jumpVelocity: 4.9,
  gravity: 14.5,
  groundAccel: 11,
  groundFriction: 9,
  airAccel: 1.6,
  maxFall: 40,
  stepHeight: 0.42,
  maxHealth: 100,
  fallDamageSpeed: 11,
} as const;

export const ROOM_LIMITS = {
  minPlayers: 2, maxPlayers: 32,
  minMinutes: 3, maxMinutes: 45,
  nameLength: 28, nickLength: 18, chatLength: 140,
  reconnectMs: 45_000,
} as const;

export const PHASE_SECONDS = { countdown: 6, roundEnd: 6, results: 14 } as const;
