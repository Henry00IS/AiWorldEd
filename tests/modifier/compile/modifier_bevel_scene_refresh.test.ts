import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CommandModifierVolumeCreate } from '@/modifier/stack/command_modifier_volume_create.js';
import { modifierStackStatusRead } from '@/modifier/stack/evaluate/modifier_stack_status.js';
import { modifierVolumeTemplateCreate } from '@/modifier/stack/modifier_volume_templates.js';
import { createSolidModelStartupDefault } from '@/solid/model/solid_model_startup_default.js';

describe('modifierBevelRefreshScene', () => {
  it('writes zero-touch status for a Bevel Volume added away from the starting cube instead of leaving it Not evaluated yet', () => {
    const world = new THREE.Group();
    const model = createSolidModelStartupDefault();
    world.add(model.root);

    const bevel = modifierVolumeTemplateCreate('bevel');
    bevel.position.set(1.0001, 1.0001, 1.0001);
    new CommandModifierVolumeCreate(bevel, world).execute();

    const status = modifierStackStatusRead(bevel);
    expect(status).not.toBeNull();
    expect(status?.captured).toBe(0);
    expect(status?.derived).toBe(0);
  });
});
