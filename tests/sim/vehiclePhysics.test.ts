import { describe, it, expect } from 'vitest';
import { generateCity } from '../../src/world/cityGenerator';
import { PhysicsWorld } from '../../src/sim/physicsWorld';
import { applyArcadeVehicleControl } from '../../src/sim/vehiclePhysics';

describe('PhysicsWorld & arcade vehicle physics', () => {
  it('accelerates a sedan forward and caps near maxSpeed', async () => {
    const city = generateCity(101);
    const physics = await PhysicsWorld.create(city);
    const spawn = city.vehicleSpawns[0];
    physics.addVehicle('v1', 'sedan', { x: spawn.x, y: 1.0, z: spawn.z }, spawn.yaw);

    let lastSpeed = 0;
    for (let i = 0; i < 90; i++) {
      const res = applyArcadeVehicleControl(
        physics,
        'v1',
        'sedan',
        { throttle: 1, steer: 0, handbrake: false },
        1 / 30,
      );
      physics.step(1 / 30);
      lastSpeed = res.speed;
    }
    expect(lastSpeed).toBeGreaterThan(15);
    expect(lastSpeed).toBeLessThanOrEqual(31);
  });

  it('self-rights an upside-down vehicle via upright stabilization torque', async () => {
    const city = generateCity(101);
    const physics = await PhysicsWorld.create(city);
    physics.addVehicle('v2', 'sedan', { x: 0, y: 2.0, z: 0 }, 0);
    physics.setVehicleRotation('v2', { x: 0, y: 0, z: 1, w: 0 });

    for (let i = 0; i < 120; i++) {
      applyArcadeVehicleControl(
        physics,
        'v2',
        'sedan',
        { throttle: 0, steer: 0, handbrake: false },
        1 / 30,
      );
      physics.step(1 / 30);
    }
    const tf = physics.getVehicleTransform('v2');
    const upY = 1 - 2 * (tf.rot.x * tf.rot.x + tf.rot.z * tf.rot.z);
    expect(upY).toBeGreaterThan(0.75);
  });
});
