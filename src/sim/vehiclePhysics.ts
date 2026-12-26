import { VEHICLE_ARCHETYPES } from './constants';
import type { Quat, Vec3, VehicleArchetypeId } from './types';
import type { PhysicsWorld } from './physicsWorld';

export interface VehicleDriveInput {
  throttle: number; // -1..1
  steer: number; // -1..1
  handbrake: boolean;
}

function rotateVecByQuat(v: Vec3, q: Quat): Vec3 {
  const tx = 2 * (q.y * v.z - q.z * v.y);
  const ty = 2 * (q.z * v.x - q.x * v.z);
  const tz = 2 * (q.x * v.y - q.y * v.x);
  return {
    x: v.x + q.w * tx + (q.y * tz - q.z * ty),
    y: v.y + q.w * ty + (q.z * tx - q.x * tz),
    z: v.z + q.w * tz + (q.x * ty - q.y * tx),
  };
}

export function applyArcadeVehicleControl(
  physics: PhysicsWorld,
  vehicleId: string,
  archetypeId: VehicleArchetypeId,
  input: VehicleDriveInput,
  dt: number,
): { speed: number; drifting: boolean } {
  const handle = physics.getVehicleHandle(vehicleId);
  if (!handle) return { speed: 0, drifting: false };

  const spec = VEHICLE_ARCHETYPES[archetypeId];
  const body = handle.body;
  const pos = body.translation();
  const rot = body.rotation();
  const vel = body.linvel();
  const up = rotateVecByQuat({ x: 0, y: 1, z: 0 }, rot);
  const speedSq = vel.x * vel.x + vel.y * vel.y + vel.z * vel.z;
  if (
    Math.abs(input.throttle) < 0.01 &&
    Math.abs(input.steer) < 0.01 &&
    !input.handbrake &&
    speedSq < 0.01 &&
    up.y >= 0.96
  ) {
    return { speed: 0, drifting: false };
  }
  const angVel = body.angvel();

  // Local basis vectors in world space (+Z forward, +X right, +Y up)
  const forward = rotateVecByQuat({ x: 0, y: 0, z: 1 }, rot);
  const right = rotateVecByQuat({ x: 1, y: 0, z: 0 }, rot);

  // Ground check raycast from chassis center
  const ray = physics.castRay(
    { x: pos.x, y: pos.y, z: pos.z },
    { x: 0, y: -1, z: 0 },
    1.15,
    handle.collider.handle,
  );
  const grounded = ray.hit;

  const forwardSpeed = vel.x * forward.x + vel.y * forward.y + vel.z * forward.z;
  const lateralSpeed = vel.x * right.x + vel.y * right.y + vel.z * right.z;

  let nextVx = vel.x;
  let nextVy = vel.y;
  let nextVz = vel.z;

  if (grounded) {
    // Forward acceleration / braking
    const throttle = Math.max(-1, Math.min(1, input.throttle));
    if (Math.abs(throttle) > 0.01) {
      const accelStep = throttle * spec.accel * dt;
      const targetSpeed = forwardSpeed + accelStep;
      if (Math.abs(targetSpeed) <= spec.maxSpeed || Math.sign(throttle) !== Math.sign(forwardSpeed)) {
        nextVx += forward.x * accelStep;
        nextVy += forward.y * accelStep;
        nextVz += forward.z * accelStep;
      }
    } else {
      // Gentle rolling drag
      const drag = Math.min(1, 1.8 * dt);
      nextVx -= forward.x * forwardSpeed * drag;
      nextVz -= forward.z * forwardSpeed * drag;
    }

    // Lateral grip (reduced when handbraking for arcade drifting)
    const grip = input.handbrake ? 2.2 : 9.0;
    const lateralDamp = Math.min(1, grip * dt);
    nextVx -= right.x * lateralSpeed * lateralDamp;
    nextVz -= right.z * lateralSpeed * lateralDamp;

    if (input.handbrake && Math.abs(forwardSpeed) > 1) {
      const brakeDamp = Math.min(1, 3.5 * dt);
      nextVx -= forward.x * forwardSpeed * brakeDamp;
      nextVz -= forward.z * forwardSpeed * brakeDamp;
    }

    body.setLinvel({ x: nextVx, y: nextVy, z: nextVz }, true);

    // Steering proportional to forward speed
    const steer = Math.max(-1, Math.min(1, input.steer));
    const speedFactor = Math.min(1, Math.abs(forwardSpeed) / 6);
    const reverseSign = forwardSpeed >= -0.5 ? 1 : -1;
    const targetYawRate = -steer * spec.turnRate * speedFactor * reverseSign;
    body.setAngvel({ x: angVel.x * 0.8, y: targetYawRate, z: angVel.z * 0.8 }, true);
  }

  // Upright stabilization torque (prevents permanent turtle flips)
  if (up.y < 0.96) {
    const tiltMag = Math.hypot(up.x, up.z);
    if (up.y < 0.25 && pos.y < 1.35) {
      // Lift slightly so the roof/corners don't jam against the ground while rolling upright
      body.setLinvel({ x: vel.x, y: Math.max(vel.y, 3.2), z: vel.z }, true);
    }
    if (up.y < 0.2 && tiltMag < 0.15) {
      body.setAngvel({ x: angVel.x, y: angVel.y, z: 7.0 }, true);
    } else {
      const strength = up.y < 0.2 ? 16.0 : 6.0;
      // Cross product (up x worldUp(0,1,0)) = (-up.z, 0, up.x)
      const corrX = -up.z * strength - angVel.x * 0.35;
      const corrZ = up.x * strength - angVel.z * 0.35;
      body.setAngvel(
        {
          x: angVel.x + corrX * dt * 10,
          y: angVel.y,
          z: angVel.z + corrZ * dt * 10,
        },
        true,
      );
    }
  }

  const speed = Math.hypot(nextVx, nextVz);
  const drifting = grounded && (input.handbrake || Math.abs(lateralSpeed) > 4.5) && speed > 5;
  return { speed, drifting };
}
