import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/three.module.min.js';
import { OutletRack } from '../outlet-rack.js';

test('six draws cross the same open throat and stop a ball diameter apart', async () => {
  const rack = new OutletRack(new THREE.MeshBasicMaterial(),new THREE.MeshBasicMaterial());
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(30,72,674);
  let previousSeat;
  for (let i=0; i<6; i++) {
    const pose = new THREE.Object3D();
    const ball = { n:i+1, x:17-i*4, y:-13, z:i*8, vx:70, vy:-100, vz:55 };
    const landing = rack.release(ball,i,pose,camera,false,new AbortController().signal);
    const trip = rack.trips.get(ball.n);
    const atMouth = trip.started + trip.approachTime*1000;
    rack.position(trip,pose,atMouth);
    assert.ok(pose.position.distanceTo(rack.entry) < .001);
    assert.ok(rack.pins.every(({pin,side}) => side*pin.position.x > 4.9));
    const last = pose.position.clone();
    for (let ms=5; ms<trip.impactTime*1000; ms+=5) {
      rack.position(trip,pose,atMouth+ms);
      assert.ok(pose.position.y <= last.y + .001, 'chute and rail descend continuously');
      assert.ok(pose.position.distanceTo(last) < 2, 'motion is continuous');
      if (previousSeat) assert.ok(pose.position.distanceTo(previousSeat) >= 32-.001);
      last.copy(pose.position);
    }
    rack.position(trip,pose,atMouth + (trip.impactTime+trip.reboundTime+.01)*1000);
    await landing;
    if (previousSeat) assert.ok(Math.abs(pose.position.distanceTo(previousSeat)-32) < .001);
    assert.ok(rack.pins.every(({pin,side}) => side*pin.position.x < -11.9));
    previousSeat = pose.position.clone();
  }
  rack.reset();
  assert.equal(rack.trips.size,0);
});
