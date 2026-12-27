// Vehicle, barrier and door meshes. All of them are modelled in Blender (tools/blender) and unpacked by meshes.js;
// this file only says how many of each the renderer keeps room for.
import { GB } from './gb.js';
import { meshGeo, hasModel } from './meshes.js';

const CAPS = { sedan: 700, taxi: 200, hatch: 420, suv: 420, pickup: 360, van: 260, police: 260, swat: 80, amb: 60, bus: 60, truck: 80, engine: 24, tank: 16, humvee: 40, heli: 26, cheli: 16, jet: 8, barrier: 80, plane: 2, planew1: 6, planew2: 6, boat: 24 };
export const VMODELS = {};
for (const k in CAPS) {
  const m = k === 'cheli' ? 'chinook' : k;
  VMODELS[k] = { P: meshGeo(m, 'P'), D: meshGeo(m, 'D'), cap: CAPS[k] };
  // a lighter version for when the camera is far off
  if (hasModel(k + '_lo', 'P')) { VMODELS[k].Pl = meshGeo(k + '_lo', 'P'); VMODELS[k].Dl = meshGeo(k + '_lo', 'D'); }
}
// burnt-out shells, swapped in for the painted model once a vehicle has burned
export const BURNT = Object.keys(CAPS).filter((k) => hasModel(k + '_s2', 'D'));
export const burntGeo = (k) => meshGeo(k + '_s2', 'D');
export const bigRotorGeo = () => meshGeo('bigrotor', 'D');
export const turretGeo = () => meshGeo('turret', 'D');
export const rotorGeo = () => meshGeo('rotor', 'D');
export const doorGeo = () => meshGeo('vdoor', 'D');
export const barrierGeo = (type) => meshGeo('b_' + type, 'D');
export function unitBox() { const g = new GB(); g.box(-0.5, 0, -0.5, 0.5, 1, 0.5, [1, 1, 1]); return g.geo(); }
