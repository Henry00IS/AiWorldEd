import type * as THREE from 'three';
import type { PlayerGravityGear } from '@/player/gravity/player_gravity_gear.js';
import { PlayerCharacterBoots } from './player_character_boots.js';
import { PlayerCharacterGloves } from './player_character_gloves.js';
import type { PlayerCharacterRig } from './player_character_rig.js';

/**
 * The gear drawn on a character: metal boots with the gravity boots, steel
 * gloves with the wall climbing kit, nothing otherwise.
 */
export class PlayerCharacterGearWear {
  private readonly boots: PlayerCharacterBoots;
  private readonly gloves: PlayerCharacterGloves;

  /**
   * Fits the gear to a rig in its rest pose.
   *
   * @param rig Character rig, freshly built.
   * @param tag Flags the plates like the rest of the character.
   * @param gear Gear worn at first.
   */
  constructor(rig: PlayerCharacterRig, tag: (object: THREE.Object3D) => void, gear: PlayerGravityGear) {
    this.boots = new PlayerCharacterBoots(rig, tag);
    this.gloves = new PlayerCharacterGloves(rig, tag);
    this.wear(gear);
  }

  /**
   * Shows the gear worn.
   *
   * @param gear Gear worn.
   */
  wear(gear: PlayerGravityGear): void {
    this.boots.setVisible(gear === 'boots');
    this.gloves.setVisible(gear === 'climb');
  }

  /** Takes the gear off the rig and frees it. */
  dispose(): void {
    this.boots.dispose();
    this.gloves.dispose();
  }
}
