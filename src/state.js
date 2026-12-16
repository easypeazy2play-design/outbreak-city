// Global config + world state shared across modules.
export const CFG = {
  pop: 2600,          // civilians on the street at start
  cars: 340,          // civilian cars on surface streets
  zspeed: 'runners',    // shamblers | mixed | runners
  bite: 0.85,         // chance a successful hit infects
  brutal: 1.7,        // zombie strength: 1 = old balance, 2 = hopeless
  incubMin: 60, incubMax: 170, // seconds (sim) from bite to turning
  hidden: 0.55,       // chance a bitten civilian hides it
  resp: 1.0,          // response delay multiplier (higher = slower)
  roe: 'auto',        // auto | hold | lethal
  tod: 'dynamic',
  weather: 'random',
  darkness: 'real',   // real | dim | bright: how dark the night gets
  crowdFire: true,    // soldiers may open fire on a crowd that breaks a checkpoint  // random | clear | rain | fog | heat     // dynamic | midday | night
  gas: 0.35,          // chance a crash causes a gas leak
  airstrikes: true,
  bridges: true,
  hordeMax: 6,        // most hordes at once (0 = none)
  hordeSize: 150,     // most infected in one horde
  wind: false,        // Santa Ana winds: fire spreads faster
  autoP0: true,
  seed: 7,
  quality: 'auto',
  volume: 0.8,
};

export const PHASES = [
  { name: 'NORMAL', sub: 'No incidents reported', col: '#9fb3c8' },
  { name: 'DISTURBANCE', sub: 'Assault reports — patrol responding', col: '#ffb347' },
  { name: 'CIVIL UNREST', sub: 'Tactical alert — riot response', col: '#ff7a3d' },
  { name: 'INFECTION CONFIRMED', sub: 'Officials confirm the dead are rising', col: '#ff3b3b' },
  { name: 'CONTAINMENT', sub: 'National Guard cordon — evacuation', col: '#ff2a2a' },
  { name: 'SANITIZE', sub: 'Military command — west sector abandoned', col: '#d40000' },
];

export const W = {
  t: 0,               // sim seconds
  clock: 13.25 * 3600, // seconds of day
  clockRate: 12,
  speed: 1,
  paused: false,
  phase: 0,
  phaseT: [null, null, null, null, null, null], // clock time each phase began
  phaseSimT: [0, 0, 0, 0, 0, 0],
  outbreakT: -1,      // sim time patient zero turned
  outbreakClock: 0,
  lethal: false,
  headDoc: false,
  witnessed: false,
  night: 0,           // 0..1
  sun: 1,
  power: 1,
  calls: 0,
  stats: {
    killed: 0, turned: 0, escaped: 0, evacuated: 0, detained: 0, collateral: 0,
    copsDown: 0, copsBitten: 0, soldiersDown: 0, headshots: 0, explosions: 0,
    zombiesKilled: 0, crashes: 0, airstrikes: 0, bridgesDown: 0, buildingsLost: 0,
  },
  events: [],          // {x,z,w,t} interesting things for the director cam
  noises: [],          // {x,z,r,ttl}
  history: [],         // [{t, alive, zombies}]
  timeline: [],        // [{clock, text}]
  ended: null,
  tool: null,
  director: false,
  cap: 60,             // building height compression cap (render)
  camH: 300,
};

export function addEvent(x, z, w) {
  W.events.push({ x, z, w, t: W.t });
  if (W.events.length > 60) W.events.shift();
}
// kind: 1 = frightening (gunfire, screams, blasts), 0 = attention only (sirens, alarms, rotors)
let noiseHook = null;
export function setNoiseHook(f) { noiseHook = f; }
export function addNoise(x, z, r, ttl = 1.5, scary = 1) {
  W.noises.push({ x, z, r, ttl, scary });
  if (noiseHook) noiseHook(x, z, r, ttl);
  if (W.noises.length > 120) W.noises.shift();
}
