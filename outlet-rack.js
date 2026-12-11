import * as THREE from './vendor/three/three.module.min.js';

const vec = (x, y, z) => new THREE.Vector3(x, y, z);
const forward = vec(.50, -.67, .55).normalize();
const entry = forward.clone().multiplyScalar(146);
const incline = .075;
const railDirection = vec(-1, -incline, 0).normalize();
const railStart = vec(67, -149, 160);
const bend = new THREE.CubicBezierCurve3(entry, entry.clone().addScaledVector(forward, 76),
  railStart.clone().addScaledVector(railDirection, -29), railStart);
const bendLength = bend.getLength();
const firstSeat = 182;
const radius = 16;
const bore = 18.8;
const railRadius = 1.8;
const contactDepth = Math.sqrt((radius + railRadius) ** 2 - 10 ** 2);
const smooth = t => THREE.MathUtils.smoothstep(t, 0, 1);
const point = (distance, target = vec()) => distance < bendLength
  ? bend.getPointAt(Math.max(0, distance / bendLength), target)
  : target.copy(railStart).addScaledVector(railDirection, distance - bendLength);
const direction = d => d < bendLength ? bend.getTangentAt(Math.max(0, d / bendLength)) : railDirection;
const rollAxis = vec(0,0,1);
const ballRoll = new THREE.Quaternion();
const bendRotations = [new THREE.Quaternion()];
for (let i = 1; i <= 64; i++) {
  const tangent = direction(bendLength * (i - .5) / 64);
  const axis = vec(tangent.z,0,-tangent.x).normalize();
  bendRotations.push(bendRotations[i-1].clone().premultiply(ballRoll.setFromAxisAngle(axis,bendLength/(64*radius))));
}

function rotationAt(d, target) {
  if (d >= bendLength) {
    return target.setFromAxisAngle(rollAxis,(d-bendLength)/radius).multiply(bendRotations[64]);
  }
  const sample = d / bendLength * 64, i = Math.floor(sample);
  return target.copy(bendRotations[i]).slerp(bendRotations[i+1], sample-i);
}

function railPoint(d, offset, depth) {
  const tangent = direction(d);
  const side = vec(tangent.z, 0, -tangent.x).normalize();
  const up = tangent.clone().cross(side);
  return point(d).addScaledVector(side, offset).addScaledVector(up, -depth);
}

function travelProfile(length, speed) {
  const times = [0], count = Math.ceil(length / 3), step = length / count;
  let previousY = entry.y;
  for (let i = 1; i <= count; i++) {
    const y = point(i * step).y;
    const next = Math.sqrt(Math.max(1, speed * speed + 2 * 355 * (previousY - y) - 2 * 11 * step));
    times.push(times[i - 1] + 2 * step / (speed + next));
    speed = next;
    previousY = y;
  }
  return { times, step, impactTime: times[count], impactSpeed: speed };
}

function distanceAt(trip, seconds) {
  const { times, step, impactTime, impactSpeed, length } = trip;
  if (seconds >= impactTime) {
    const t = Math.min(1, (seconds - impactTime) / trip.reboundTime);
    return length - impactSpeed * .095 * trip.reboundTime * t * (1 - t) ** 2;
  }
  let lo = 0, hi = times.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= seconds) lo = mid;
    else hi = mid;
  }
  return step * (lo + (seconds - times[lo]) / (times[hi] - times[lo]));
}

export class OutletRack {
  constructor(green, gold) {
    this.group = new THREE.Group();
    this.entry = entry;
    this.trips = new Map();
    const metal = new THREE.MeshPhongMaterial({color: 0x73948b, shininess: 80, specular: 0xe9fff5});
    const glass = new THREE.MeshPhongMaterial({color: 0xb9e3dc, transparent: true, opacity: .16, depthWrite: false, shininess: 100, side: THREE.DoubleSide});
    const add = (geometry, material, position, parent = this.group) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.copy(position);
      parent.add(mesh);
      return mesh;
    };
    const ring = (d, thickness, material) => {
      const lip = add(new THREE.TorusGeometry(bore + .9, thickness, 12, 64), material, point(d));
      lip.quaternion.setFromUnitVectors(vec(0,0,1), direction(d));
    };
    const makeTube = (points, size, material, sides) => {
      const curve = new THREE.CatmullRomCurve3(points);
      add(new THREE.TubeGeometry(curve, points.length * 2, size, sides, false), material, vec());
    };
    const sleeveEnd = bendLength * .68;
    makeTube(Array.from({length: 24}, (_, i) => point(i * sleeveEnd / 23)), bore, glass, 40);
    ring(0, 2.4, gold);
    ring(sleeveEnd, 1.3, metal);

    const gate = new THREE.Group();
    gate.position.copy(point(4));
    gate.quaternion.setFromUnitVectors(vec(0,0,1), direction(4));
    this.group.add(gate);
    this.pins = [-1, 1].map(side => {
      const casing = add(new THREE.BoxGeometry(15, 8, 8), green, vec(side*25,0,0), gate);
      const pin = add(new THREE.CylinderGeometry(2.5, 2.5, 19, 16), gold, vec(), casing);
      pin.rotation.z = Math.PI / 2;
      return { pin, side };
    });
    const end = bendLength + firstSeat + radius;
    for (const side of [-1, 1]) {
      makeTube(Array.from({length: 56}, (_, i) => railPoint(sleeveEnd + (end - sleeveEnd)*i/55, side*10, contactDepth)), railRadius, metal, 10);
    }
    const box = (length,height,depth,position,mat) => add(new THREE.BoxGeometry(length,height,depth), mat, position);
    const stop = box(5, 24, 30, point(end + 2.5).add(vec(0,-4,0)), green);
    stop.rotation.z = Math.atan(incline);
    const pad = add(new THREE.CylinderGeometry(8,8,2,32), gold, point(end + 1));
    pad.quaternion.setFromUnitVectors(vec(0,1,0), railDirection);
    for (const d of [5, firstSeat - 10]) {
      const rail = point(bendLength + d);
      box(8, 4, 26, rail.clone().add(vec(0,-contactDepth-3,0)), green).rotation.z = Math.atan(incline);
      const top = rail.y - contactDepth - 4;
      box(7, top + 191, 8, vec(rail.x,(top-191)/2,rail.z), green);
      box(20, 3, 29, vec(rail.x,-192.5,rail.z), green);
    }
    this.reset();
  }

  setGate(open) {
    for (const {pin,side} of this.pins) pin.position.x = side * (-12 + 17 * open);
  }

  reset() {
    this.trips.clear();
    this.latest = null;
    this.setGate(0);
  }

  release(ball, index, pose, camera, reduced, signal) {
    const start = vec(ball.x,-ball.y,ball.z);
    const control = start.clone().addScaledVector(vec(ball.vx,-ball.vy,ball.vz), .08).clampLength(0,127);
    const approach = new THREE.CubicBezierCurve3(start, control, entry.clone().addScaledVector(forward,-43), entry);
    const intakeSpeed = 150;
    const approachTime = approach.getLength() / intakeSpeed;
    const length = bendLength + firstSeat - 2 * radius * index;
    const facing = new THREE.Object3D();
    facing.position.copy(point(length));
    facing.lookAt(camera.position);
    facing.rotateZ(.1 * Math.sin(ball.n * 5));
    const rollStart = rotationAt(length,new THREE.Quaternion()).invert().multiply(facing.quaternion);
    const intakeRotation = pose.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(vec(1,0,0),-1.9*approachTime));
    return new Promise((resolve, reject) => {
      const cancel = () => reject(new DOMException('Aborted','AbortError'));
      if (signal.aborted) { cancel(); return; }
      signal.addEventListener('abort', cancel, { once: true });
      this.latest = { ...travelProfile(length,intakeSpeed), length, approach, approachTime,
        started: performance.now(), reduced, reboundTime: .19, rollStart, intakeRotation,
        initial: pose.quaternion.clone(), center: vec(),
        finish: () => {signal.removeEventListener('abort',cancel); resolve();} };
      this.trips.set(ball.n, this.latest);
    });
  }

  chamberContact(now) {
    const trip = this.latest;
    if (!trip?.finish || trip.reduced) return null;
    const elapsed = (now-trip.started)/1000;
    if (elapsed > trip.approachTime + .12) return null;
    if (elapsed < trip.approachTime) return trip.approach.getPointAt(Math.max(0,elapsed/trip.approachTime),trip.center);
    return point(distanceAt(trip,elapsed-trip.approachTime),trip.center);
  }

  position(trip, pose, now) {
    if (!trip.finish) return;
    const seconds = trip.reduced ? Infinity : Math.max(0,(now-trip.started)/1000);
    const inTube = seconds - trip.approachTime;
    const distance = inTube < 0 ? 0 : distanceAt(trip,inTube);
    if (trip === this.latest) {
      const opening = smooth((inTube + .33) / .14);
      this.setGate(opening * (1-smooth((distance-25)/22)));
    }
    if (inTube < 0) {
      trip.approach.getPointAt(seconds/trip.approachTime, pose.position);
      pose.quaternion.copy(trip.initial);
      pose.rotateX(-1.9*seconds);
      return;
    }
    point(distance,pose.position);
    pose.quaternion.copy(trip.intakeRotation).slerp(trip.rollStart,smooth(distance/bendLength))
      .premultiply(rotationAt(distance,ballRoll));
    if (inTube >= trip.impactTime + trip.reboundTime && trip.finish) {
      trip.finish();
      trip.finish = null;
    }
  }
}
