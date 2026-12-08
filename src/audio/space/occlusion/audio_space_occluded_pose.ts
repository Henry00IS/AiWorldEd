import type { AudioSpatialPlaybackPose } from '@/audio/spatial/audio_spatial_bus.js';
import { audioSpaceProbe, type AudioSpaceProbe } from '@/audio/space/audio_space_probe.js';

/**
 * Returns a playback pose that plays from where the sound is heard: the sound
 * itself when in sight, otherwise the opening it comes through, with its
 * dimming and muffling. Room character should still be sampled at the true
 * sound position. Poses on a 2D view are returned unchanged.
 *
 * @param pose Pose at the true sound position.
 * @param probe Room probe system (the shared one by default).
 * @returns Pose to hand to the spatial bus.
 */
export function occludeAudioSpatialPose(
  pose: AudioSpatialPlaybackPose,
  probe: AudioSpaceProbe = audioSpaceProbe,
): AudioSpatialPlaybackPose {
  if (pose.mode !== 'spatial3d' || !pose.camera) {
    return pose;
  }
  const occlusion = probe.resolveOcclusion(pose.sourcePosition);
  return {
    ...pose,
    sourcePosition: occlusion.apparentPosition.clone(),
    occlusion: { gain: occlusion.gain, cutoffHz: occlusion.cutoffHz },
  };
}
