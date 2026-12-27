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
  hordeMax: 14,        // most hordes at once (0 = none)
  hordeSize: 400,     // most infected in one horde
  wind: false,        // Santa Ana winds: fire spreads faster
  autoP0: true,
  seed: 7,
  quality: 'auto',
  volume: 0.8,
};

export const PHASES = [
  { name: 'Ordinary day', sub: 'No incidents reported', col: '#cfc7b6' },
  { name: 'Disturbance', sub: 'Reports of assaults. A patrol is on its way.', col: '#d3a650' },
  { name: 'Civil unrest', sub: 'Police think it is a riot. Shields and tear gas.', col: '#d9925a' },
  { name: 'Infection confirmed', sub: 'Officials admit it: the dead are getting up.', col: '#e07f62' },
  { name: 'Containment', sub: 'The National Guard seals downtown. Evacuation begins.', col: '#e0705a' },
  { name: 'Sanitize', sub: 'The military takes command. The west side is abandoned.', col: '#d95f4c' },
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
  cap: 60,             // drawn building heights level off towards this (render)
  capK: 0, capS: 60,   // heights below capK are drawn true; above it they ease towards cap over capS metres
  tilt: 1,             // 0 = straight down, 1 = fully angled
  cdx: 0, cdz: 1,      // which way the camera sits from the spot it looks at
  camH: 300,
};

// how tall something this high is drawn: real near the ground, squashed further up so towers never hide the streets
export function roofY(h) { return h <= W.capK ? h : W.capK + (W.cap - W.capK) * (1 - Math.exp(-(h - W.capK) / W.capS)); }

// walls on the camera's side of an opened building are kept low so you can see in over them
export const nearWall = (nx, nz) => W.tilt > 0.35 && nx * W.cdx + nz * W.cdz > 0.12;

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

// the clock runs faster once the first hours are over: what the clock said at simulation time t
let rates = [[0, 0, 12]];
export function resetRates() { rates = [[W.t, W.clock, W.clockRate]]; }
export function addRate() { rates.push([W.t, W.clock, W.clockRate]); if (rates.length > 600) rates.splice(1, 200); }
export function clockOf(t) { let k = rates.length - 1; while (k > 0 && rates[k][0] > t) k--; const [a, c, r] = rates[k]; return c + (t - a) * r; }
export const clockSince = (t) => W.clock - clockOf(t);

// how light it is: 1 in the day, 0 at night
export function daylight() { if (CFG.tod === 'midday') return 1; if (CFG.tod === 'night') return 0; const h = W.clock / 3600 % 24; return Math.max(0, Math.min(1, (h - 6.3) / 1.2, (17.6 - h) / 1.2)); }
