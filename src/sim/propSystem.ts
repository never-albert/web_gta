import type { CityData } from '../world/cityGenerator';
import { collectWorldProps, vehicleOverlapsProp, type WorldPropDef } from '../world/props';
import type { PhysicsWorld } from './physicsWorld';
import type { SimVehicle } from './simEntities';
import type { SimEvent } from './types';

const KNOCK_SPEED_PENALTY: Record<string, number> = {
  palm: 0.78,
  umbrella: 0.92,
  lamp: 0.86,
  traffic_light: 0.86,
};

export class PropSystem {
  private readonly knockable: WorldPropDef[];
  private readonly knocked = new Set<string>();

  constructor(city: CityData) {
    this.knockable = collectWorldProps(city).filter((p) => !p.solid);
  }

  getKnockedIds(): string[] {
    return Array.from(this.knocked);
  }

  tick(
    vehicles: Map<string, SimVehicle>,
    physics: PhysicsWorld,
    emit: (ev: SimEvent) => void,
  ): void {
    for (const v of vehicles.values()) {
      if (v.burned || v.speed < 0.5) continue;
      const tf = physics.getVehicleTransform(v.id);
      for (const prop of this.knockable) {
        if (this.knocked.has(prop.id)) continue;
        if (!vehicleOverlapsProp(tf.pos, tf.rot, prop)) continue;
        this.knocked.add(prop.id);
        physics.markPropKnocked(prop.id);
        const factor = KNOCK_SPEED_PENALTY[prop.kind] ?? 0.86;
        physics.dampVehicleVelocity(v.id, factor);
        v.speed *= factor;
        emit({
          type: 'prop_break',
          propId: prop.id,
          kind: prop.kind,
          pos: { x: prop.x, y: 1, z: prop.z },
        });
      }
    }
  }
}
