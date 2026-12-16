// Offline: retarget Quaternius Universal Animation Library clips (CC0, UE-style rig) onto the game's
// Mixamo-rig mannequin. Each source bone's world rotation change relative to its T-pose is applied to the
// matching target bone's T-pose world rotation, then converted back to local rotations.
// Output: src/ual_data.js — clips in the same format as char_data.js clips.
import fs from 'fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import CD from '../src/char_data.js';

const MAP = {
  Hips: 'pelvis', Spine: 'spine_01', Spine1: 'spine_02', Spine2: 'spine_03', Neck: 'neck_01', Head: 'Head',
  LeftShoulder: 'clavicle_l', LeftArm: 'upperarm_l', LeftForeArm: 'lowerarm_l', LeftHand: 'hand_l',
  RightShoulder: 'clavicle_r', RightArm: 'upperarm_r', RightForeArm: 'lowerarm_r', RightHand: 'hand_r',
  LeftUpLeg: 'thigh_l', LeftLeg: 'calf_l', LeftFoot: 'foot_l', LeftToeBase: 'ball_l',
  RightUpLeg: 'thigh_r', RightLeg: 'calf_r', RightFoot: 'foot_r', RightToeBase: 'ball_r',
};
// clip name in game -> [file, source clip, options]
const WANT = {
  u_idle: ['UAL1', 'Idle_Loop'], u_walk: ['UAL1', 'Walk_Loop'], u_jog: ['UAL1', 'Jog_Fwd_Loop'], u_sprint: ['UAL1', 'Sprint_Loop'],
  u_talk: ['UAL1', 'Idle_Talking_Loop'], u_phone: ['UAL2', 'Idle_TalkingPhone_Loop'], u_crouch: ['UAL1', 'Crouch_Idle_Loop'],
  u_death: ['UAL1', 'Death01'], u_hitChest: ['UAL1', 'Hit_Chest'], u_hitHead: ['UAL1', 'Hit_Head'], u_knock: ['UAL2', 'Hit_Knockback'],
  u_layToIdle: ['UAL2', 'LayToIdle'], u_roll: ['UAL1', 'Roll'], u_push: ['UAL1', 'Push_Loop'],
  u_punchJab: ['UAL1', 'Punch_Jab'], u_punchCross: ['UAL1', 'Punch_Cross'],
  u_pAim: ['UAL1', 'Pistol_Aim_Neutral'], u_pIdle: ['UAL1', 'Pistol_Idle_Loop'], u_pReload: ['UAL1', 'Pistol_Reload'], u_pShoot: ['UAL1', 'Pistol_Shoot'],
  u_shieldIdle: ['UAL2', 'Idle_Shield_Loop'], u_shieldBreak: ['UAL2', 'Idle_Shield_Break'], u_shieldDash: ['UAL2', 'Shield_Dash'], u_shieldOne: ['UAL2', 'Shield_OneShot'],
  u_zIdle: ['UAL2', 'Zombie_Idle_Loop'], u_zScratch: ['UAL2', 'Zombie_Scratch'], u_zWalk: ['UAL2', 'Zombie_Walk_Fwd_Loop'],
  u_jumpStart: ['UAL1', 'Jump_Start'], u_jumpLand: ['UAL1', 'Jump_Land'], u_ninjaStart: ['UAL2', 'NinjaJump_Start'],
  u_slideStart: ['UAL2', 'Slide_Start'], u_knockFall: ['UAL2', 'Hit_Knockback'], u_foldArms: ['UAL2', 'Idle_FoldArms_Loop'], u_no: ['UAL2', 'Idle_No_Loop'],
  u_kneelFix: ['UAL1', 'Fixing_Kneeling'], u_climb: ['UAL2', 'ClimbUp_1m'], u_carry: ['UAL2', 'Walk_Carry_Loop'], u_pickup: ['UAL1', 'PickUp_Table'],
  u_interact: ['UAL1', 'Interact'], u_rail: ['UAL2', 'Idle_Rail_Loop'], u_railCall: ['UAL2', 'Idle_Rail_Call'], u_hook: ['UAL2', 'Melee_Hook'], u_swordBlock: ['UAL2', 'Sword_Block'],
  u_chest: ['UAL2', 'Chest_Open'], u_sitIdle: ['UAL1', 'Sitting_Idle_Loop'], u_crouchFwd: ['UAL1', 'Crouch_Fwd_Loop'], u_throw: ['UAL2', 'OverhandThrow'],
  u_sitEnter: ['UAL1', 'Sitting_Enter'], u_sitExit: ['UAL1', 'Sitting_Exit'], u_spell: ['UAL1', 'Spell_Simple_Shoot'], u_drive: ['UAL1', 'Driving_Loop'], u_consume: ['UAL2', 'Consume'],
};

const load = (f) => new Promise((res, rej) => {
  const buf = fs.readFileSync(f); const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  new GLTFLoader().parse(ab, '', res, rej);
});

// ---- target (Xbot) T-pose world rotations from char_data rest ----
const NB = CD.bones.length;
const rootM = new THREE.Matrix4().fromArray(CD.rootMatrix);
const rootQ = new THREE.Quaternion(); rootM.decompose(new THREE.Vector3(), rootQ, new THREE.Vector3());
const tW = []; // world quats of target bones in rest
for (let i = 0; i < NB; i++) {
  const q = new THREE.Quaternion().fromArray(CD.rest[i].q);
  const p = CD.parent[i];
  tW[i] = (p < 0 ? rootQ.clone() : tW[p].clone()).multiply(q);
}
const restHipY = CD.rest[0].t[1];

const src = { UAL1: await load('/home/claude/assets/ual/UAL1_Standard.glb'), UAL2: await load('/home/claude/assets/ual/UAL2_Standard.glb') };
const out = {};
for (const key of ['UAL1', 'UAL2']) {
  const g = src[key];
  const scene = g.scene;
  const byName = {}; scene.traverse((o) => { if (o.isBone) byName[o.name] = o; });
  const sb = CD.bones.map((b) => byName[MAP[b]]);
  if (sb.some((b) => !b)) throw new Error('missing src bone in ' + key);
  const mixer = new THREE.AnimationMixer(scene);
  const pose = (clipName, t) => {
    mixer.stopAllAction();
    const a = mixer.clipAction(g.animations.find((c) => c.name === clipName)); a.reset().play(); mixer.setTime(t);
    scene.updateMatrixWorld(true);
  };
  const wq = (b) => b.getWorldQuaternion(new THREE.Quaternion());
  const wp = (b) => b.getWorldPosition(new THREE.Vector3());
  // reference T-pose
  pose('A_TPose', 0);
  const sRef = sb.map(wq);
  const pelvisRefY = wp(sb[0]).y;
  // facing check: toe direction
  const fwd = wp(byName.ball_l).sub(wp(byName.foot_l)); fwd.y = 0; fwd.normalize();
  const armDir = wp(byName.lowerarm_l).sub(wp(byName.upperarm_l)).normalize();
  console.log(key, 'forward', fwd.toArray().map((x) => x.toFixed(2)), 'left arm', armDir.toArray().map((x) => x.toFixed(2)), 'pelvisY', pelvisRefY.toFixed(3));
  // yaw correction to target forward +Z
  const yaw = Math.atan2(fwd.x, fwd.z);
  const Ry = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -yaw), Ryi = Ry.clone().invert();
  for (const [name, [file, clipName]] of Object.entries(WANT)) {
    if (file !== key) continue;
    const clip = g.animations.find((c) => c.name === clipName);
    if (!clip) { console.log('missing', clipName); continue; }
    const fps = 30, nf = Math.max(1, Math.round(clip.duration * fps));
    const q = new Float32Array(nf * NB * 4), hp = new Float32Array(nf * 3);
    const dW = [];
    for (let f = 0; f < nf; f++) {
      pose(clipName, Math.min(f / fps, clip.duration - 1e-4));
      for (let i = 0; i < NB; i++) {
        const d = wq(sb[i]).multiply(sRef[i].clone().invert()); // world delta
        const dd = Ry.clone().multiply(d).multiply(Ryi);
        dW[i] = dd.multiply(tW[i]);
      }
      for (let i = 0; i < NB; i++) {
        const p = CD.parent[i];
        const pw = p < 0 ? rootQ : dW[p];
        const l = pw.clone().invert().multiply(dW[i]);
        q.set(l.toArray(), (f * NB + i) * 4);
      }
      const py = wp(sb[0]).y / pelvisRefY;
      hp.set([CD.rest[0].t[0], restHipY * py, CD.rest[0].t[2]], f * 3);
    }
    out[name] = { fps, nf, q: Array.from(q, (x) => +x.toFixed(4)), hp: Array.from(hp, (x) => +x.toFixed(2)) };
    console.log(name, clipName, nf, 'frames');
  }
}
fs.writeFileSync('/home/claude/sim/src/ual_data.js', '// Generated by tools/retarget_ual.mjs from Quaternius Universal Animation Library 1 & 2 (CC0, quaternius.com)\nexport default ' + JSON.stringify(out) + ';\n');
console.log('wrote', (fs.statSync('/home/claude/sim/src/ual_data.js').size / 1024).toFixed(0), 'KB');
