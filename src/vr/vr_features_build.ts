import * as THREE from 'three';
import { NotificationGlobal } from '@/audio/notification/notification_global.js';
import { VrNumpadFeature } from '@/vr/numpad/vr_numpad_feature.js';
import { VrTextpadFeature } from '@/vr/textpad/vr_textpad_feature.js';
import { vrPlaySpawnPlace } from '@/vr/edit/vr_play_spawn.js';
import { VrEditStickFeature } from './edit/vr_edit_stick_feature.js';
import { PlayerKeyboardSynth } from '@/player/keyboard/player_keyboard_synth.js';
import { VrComfortFeature } from '@/vr/comfort/vr_comfort_feature.js';
import { vrComfortSettings } from '@/vr/comfort/vr_comfort_settings.js';
import { VrGrappleFeature } from '@/vr/grapple/vr_grapple_feature.js';
import { VrLocomotionHandTurn } from '@/vr/locomotion/vr_locomotion_hand_turn.js';
import { VrLocomotionHandTeleport } from '@/vr/locomotion/vr_locomotion_hand_teleport.js';
import { VrKeyboardFeature } from '@/vr/keyboard/vr_keyboard_feature.js';
import { VrPointerFeature } from '@/vr/pointer/vr_pointer_feature.js';
import { vrPointerSurfaceViewport } from '@/vr/pointer/vr_pointer_surface_viewport.js';
import type { VrSessionRuntime } from '@/vr/session/vr_session_runtime.js';
import { VrToyFeature } from '@/vr/toys/vr_toy_feature.js';
import type { VrFeature } from '@/vr/vr_feature.js';
import type { VrSystemHost } from '@/vr/vr_system_host.js';
import { VrToolgunFeature } from '@/vr/workbench/vr_toolgun_feature.js';
import { VrLookFeature } from '@/vr/look/vr_look_feature.js';
import { VrContactShadowFeature, type VrContactPlate } from '@/vr/look/vr_contact_shadows.js';
import {
  VR_WORKBENCH_BUTTON_HEIGHT,
  VR_WORKBENCH_DEPTH,
  VR_WORKBENCH_TOP_HEIGHT,
  VR_WORKBENCH_WIDTH,
} from '@/vr/workbench/vr_workbench_layout.js';
import { VrToolgunLoad } from '@/vr/workbench/vr_toolgun_load.js';
import { vrToolgunAimText } from '@/vr/workbench/vr_toolgun_report.js';
import { vrBreadcrumbs } from '@/vr/session/vr_breadcrumbs.js';
import { VrWorkbenchFeature } from '@/vr/workbench/vr_workbench_feature.js';

/**
 * Prepares the keyboard's sample slots and choir once, outside the headset
 * frames.
 */
function vrKeyboardSoundsPreload(): void {
  const synth = new PlayerKeyboardSynth();
  synth.preload();
  synth.dispose();
}

/**
 * Builds every VR feature of a starting session, in update order (a feature
 * earlier in the list gets the first claim on a hand's select and grab).
 *
 * @param runtime Session runtime.
 * @param host Editor host.
 * @returns Features.
 */
export function vrFeaturesBuild(runtime: VrSessionRuntime, host: VrSystemHost): readonly VrFeature[] {
  const defer = (run: () => void): void => runtime.pump.afterFrame(run);
  const balls = runtime.player.getBallSystem();
  const world = runtime.player.getCollisionWorld();
  const pointer = new VrPointerFeature(
    {
      surface: vrPointerSurfaceViewport(runtime.lease, defer),
      claimCamera: () => {
        runtime.isCameraPlacedByFeature = true;
      },
      isTeleportAiming: () => runtime.locomotion.getIsTeleportAiming(),
      widgetAt: host.widgetAt ?? null,
      snapStepListen: (listener) => NotificationGlobal.snapStepListen(listener),
    },
    runtime.layer,
  );
  const keyboard = new VrKeyboardFeature(balls, runtime.locomotion, vrKeyboardSoundsPreload);
  const load = new VrToolgunLoad();
  const benchAnchor = { root: new THREE.Group(), isVisible: () => bench.isVisible() };
  const numpad = new VrNumpadFeature({
    layer: runtime.layer,
    bench: () => benchAnchor,
    typing: () => bench.getPressHandedness(),
    defer,
  });
  const textpad = new VrTextpadFeature({
    layer: runtime.layer,
    bench: () => benchAnchor,
    typing: () => bench.getPressHandedness(),
    defer,
  });
  const bench = new VrWorkbenchFeature({
    editor: () => host.editorWindow(),
    toolbarClick: (title) => host.toolbarClick(title),
    shortcutRun: (action) => host.shortcutRun?.(action) ?? false,
    brushAdd: (shape) => host.brushAdd?.(shape),
    generatorAdd: (kind) => host.generatorAdd?.(kind),
    textures: () => host.textures?.() ?? [],
    textureApply: (id) => host.textureApply?.(id),
    textureCurrent: () => host.textureCurrent?.() ?? '',
    colorApply: (colorHex) => host.colorApply?.(colorHex),
    colorCurrent: () => host.colorCurrent?.() ?? null,
    brushOrderSet: (end) => host.brushOrderSet?.(end),
    generatorBake: () => host.generatorBake?.(),
    invertedWorldIsOn: () => host.invertedWorldIsOn?.() ?? false,
    invertedWorldSet: (inverted) => host.invertedWorldSet?.(inverted),
    transformApply: (action) => host.transformApply?.(action),
    modifierEdit: (edit) => host.modifierEdit?.(edit),
    modifierStack: () => host.modifierStack?.() ?? null,
    modifierCard: { id: null },
    transformFieldRead: (field) => host.transformFieldRead?.(field) ?? null,
    transformFieldSet: (field, value) => host.transformFieldSet?.(field, value),
    snapSteps: () => host.snapSteps?.() ?? { move: 0.25, rotate: 15, scale: 0.25 },
    numpadOpen: (field) => numpad.open(field),
    numpadFieldKey: () => numpad.getFieldKey(),
    objectNameRead: () => host.objectNameRead?.() ?? null,
    objectRename: (name) => host.objectRename?.(name),
    textpadOpen: (field) => textpad.open(field),
    textpadFieldKey: () => textpad.getFieldKey(),
    overlayToggle: (overlay) => host.overlayToggle?.(overlay),
    overlayIsOn: (overlay) => host.overlayIsOn?.(overlay) ?? false,
    toolbarIsOn: (title) => host.toolbarIsOn?.(title) ?? false,
    editModeEnter: () => host.editModeEnter?.(),
    componentModeSet: (mode) => host.componentModeSet?.(mode),
    brushOperationSet: (operation) => host.brushOperationSet?.(operation),
    modifiers: pointer.modifiers,
    keyboardToggle: () => keyboard.toggleRequest(),
    toySelect: (kind) => balls.setHeld(kind),
    toyHeld: () => balls.getHeld(),
    keyboardIsOut: () => balls.getKeyboards().getLocal() !== null,
    comfort: vrComfortSettings,
    playSpawnHere: () =>
      vrPlaySpawnPlace(runtime.player, runtime.locomotion.body.getFeetPosition(), runtime.rig.camera),
    playSpawnClear: () => runtime.player.spawnClear(),
    playSpawnIsSet: () => runtime.player.hasSpawn(),
    layer: runtime.layer,
    load,
    showStatusMessage: (message) => host.showStatusMessage(message),
    defer,
  });
  benchAnchor.root = bench.model.root;
  pointer.panels = [numpad, textpad, bench];
  const toolgun = new VrToolgunFeature(
    bench,
    pointer,
    load,
    runtime.layer,
    (message) => host.showStatusMessage(message),
    defer,
    () => host.editorWindow()?.isToolBusy ?? false,
    () => host.isEditorWorking?.() ?? false,
    () => host.selectionDescribe?.() ?? 'selection unknown',
  );
  pointer.clickListener = (hit, onPanel) =>
    vrBreadcrumbs.add(
      `laser click ${vrToolgunAimText(hit, onPanel)}: ${host.selectionDescribe?.() ?? 'selection unknown'}`,
    );
  return [
    new VrLookFeature(),
    new VrLocomotionHandTeleport(runtime.locomotion, runtime.layer),
    new VrLocomotionHandTurn(runtime.locomotion),
    keyboard,
    bench,
    numpad,
    textpad,
    toolgun,
    pointer,
    new VrGrappleFeature(world, runtime.locomotion.body, runtime.layer, balls),
    new VrToyFeature(balls, runtime.layer),
    new VrContactShadowFeature({
      layer: runtime.layer,
      plates: () => vrContactPlates(bench, numpad, textpad),
      toolgun: () => toolgun.getRoot(),
      toys: () => balls.getMeshes().values(),
    }),
    new VrComfortFeature(runtime.locomotion, runtime.layer, vrComfortSettings, runtime.rig.camera),
    new VrEditStickFeature({ shortcutRun: (action) => host.shortcutRun?.(action) ?? false }),
  ];
}

/**
 * Lists the plates shown this frame: the bench's key tops and any open pad.
 *
 * @param bench Bench.
 * @param pads Number pad and text keyboard.
 * @returns Plates.
 */
function vrContactPlates(
  bench: VrWorkbenchFeature,
  ...pads: readonly { contactPlate(): VrContactPlate | null }[]
): VrContactPlate[] {
  const plates = pads.map((pad) => pad.contactPlate()).filter((plate) => plate !== null);
  if (!bench.isVisible()) return plates;
  const top = VR_WORKBENCH_TOP_HEIGHT + VR_WORKBENCH_BUTTON_HEIGHT;
  return [...plates, { root: bench.model.root, width: VR_WORKBENCH_WIDTH, depth: VR_WORKBENCH_DEPTH, top }];
}
