import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  type HarnessCollaborationEditor,
  harnessCollaborationRelayUp,
  harnessCollaborationUntil,
} from './harness_collaboration_editor.js';
import {
  HARNESS_RELAY_REQUIRED,
  harnessRelayClient,
  harnessRelayClose,
  harnessRelayJoin,
} from './harness_collaboration_relay.js';
import { ModifierVolume } from '@/modifier/stack/modifier_volume.js';
import { modifierGeneratorNodeCreate } from '@/modifier/stack/modifier_generator_node.js';
import { MODIFIER_STACK_SOLID_SCRIPT_KIND } from '@/modifier/stack/kinds/generator/solid_script/modifier_stack_solid_script_keys.js';
import { modifierStackParametersCommit } from '@/modifier/stack/modifier_stack_parameters_commit.js';
import { solidScriptDocumentCreate } from '@/solid_script/document/solid_script_document.js';
import { solidScriptPresencePublish } from '@/solid_script/ui/solid_script_presence_registry.js';

let relayUp = false;
beforeAll(async () => {
  relayUp = await harnessCollaborationRelayUp();
  if (!relayUp && HARNESS_RELAY_REQUIRED) throw new Error('collaboration relay is not reachable');
});
afterEach(harnessRelayClose);

/**
 * Adds a SolidScript generator named Script with two lines.
 *
 * @param client Room owner.
 */
function sceneBuild(client: HarnessCollaborationEditor): void {
  const node = modifierGeneratorNodeCreate(MODIFIER_STACK_SOLID_SCRIPT_KIND);
  node.name = 'Script';
  client.world.add(node);
  const stepId = ModifierVolume.read(node).modifiers[0]?.id ?? '';
  modifierStackParametersCommit(
    node,
    stepId,
    { script: solidScriptDocumentCreate([{ command: 'cube' }, { command: 'sphere' }]) },
    null,
  );
}

describe('SolidScript presence over relay', { timeout: 30000 }, () => {
  it('relays viewer and owner script presence including editing line and outliner marker', async ({ skip }) => {
    if (!relayUp) skip();
    const owner = harnessRelayClient('Script presence owner');
    sceneBuild(owner);
    await owner.runtime.create('script presence', false, '');
    const room = owner.runtime.room?.id ?? '';
    const viewer = await harnessRelayJoin(room, 'Viewer');
    await harnessCollaborationUntil(() => viewer.find('Script') !== undefined, 5000, 'scene synced');
    const ownerNode = owner.object('Script');
    const viewerNode = viewer.object('Script');
    const stepId = ModifierVolume.read(ownerNode).modifiers[0]?.id ?? '';

    const ownerSession = owner.runtime.session;
    const viewerSession = viewer.runtime.session;
    expect(ownerSession && viewerSession).toBeTruthy();

    viewerSession?.scriptPresence.publish({
      node: viewerNode,
      step: stepId,
      caret: 'line-2',
      lines: ['line-1', 'line-2'],
      editing: 'line-2',
    });
    await harnessCollaborationUntil(
      () => ownerSession?.scriptPresence.peersFor(ownerNode, stepId).length === 1,
      4000,
      'viewer script presence relayed',
    );
    expect(ownerSession?.scriptPresence.peersFor(ownerNode, stepId)[0]).toMatchObject({
      caret: 'line-2',
      lines: ['line-1', 'line-2'],
      editing: 'line-2',
    });
    await harnessCollaborationUntil(
      () => owner.remoteHolderOf('Script')?.scripting === true,
      2000,
      'outliner scripting holder',
    );
    expect(owner.remoteHolderOf('Script')).toMatchObject({ scripting: true, editing: false });
    solidScriptPresencePublish(null);
  });
});
