/**
 * SetTarget time constant for reverb send and dry gains when smoothing is
 * allowed.
 */
export const AUDIO_EFFECT_PARAM_SMOOTH_SECONDS = 0.04;

/**
 * Writes an AudioParam either instantly or with a short smooth approach. Zero
 * is always hard-set so a gated path cannot leak.
 *
 * @param context Context owning the parameter, or null before binding.
 * @param param Parameter to update.
 * @param value Target value.
 * @param instant When true, hard-set without smoothing.
 */
export function writeAudioEffectParam(
  context: BaseAudioContext | null,
  param: AudioParam,
  value: number,
  instant: boolean,
): void {
  if (instant || value <= 1e-6) {
    setAudioEffectParamImmediate(context, param, value);
    return;
  }
  setAudioEffectParamTarget(context, param, value);
}

/**
 * Hard-sets an AudioParam at the current time.
 *
 * @param context Context owning the parameter, or null.
 * @param param Parameter to update.
 * @param value Target value.
 */
function setAudioEffectParamImmediate(context: BaseAudioContext | null, param: AudioParam, value: number): void {
  if (!context) {
    param.value = value;
    return;
  }
  const now = context.currentTime;
  cancelAudioEffectParamAutomation(param, now);
  if (typeof param.setValueAtTime === 'function') {
    param.setValueAtTime(value, now);
    return;
  }
  param.value = value;
}

/**
 * Smoothly approaches an AudioParam target without stacking prior ramps.
 *
 * @param context Context owning the parameter, or null.
 * @param param Parameter to update.
 * @param value Target value.
 */
function setAudioEffectParamTarget(context: BaseAudioContext | null, param: AudioParam, value: number): void {
  if (!context || typeof param.setTargetAtTime !== 'function') {
    param.value = value;
    return;
  }
  const now = context.currentTime;
  cancelAudioEffectParamAutomation(param, now);
  param.setTargetAtTime(value, now, AUDIO_EFFECT_PARAM_SMOOTH_SECONDS);
}

/**
 * Clears scheduled automation and anchors the current value at now.
 *
 * @param param Parameter to reset.
 * @param now Context currentTime.
 */
function cancelAudioEffectParamAutomation(param: AudioParam, now: number): void {
  if (typeof param.cancelScheduledValues === 'function') {
    param.cancelScheduledValues(now);
  }
  if (typeof param.setValueAtTime === 'function') {
    param.setValueAtTime(param.value, now);
  }
}
