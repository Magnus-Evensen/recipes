/** @typedef {{rotation: [number, number], zoom: number}} GlobeCamera */

/** Shared limits for manual movement and selection-driven centering.
 * @param {number[]} rotation
 * @param {number} zoom
 * @returns {GlobeCamera}
 */
export function globeTarget(rotation, zoom) {
  return {
    rotation: [((rotation[0]+180)%360+360)%360-180, Math.max(-45,Math.min(45,rotation[1]))],
    zoom: Math.max(1,Math.min(3,zoom)),
  };
}

/** Rotate toward a geographic center, retaining the user's current zoom.
 * @param {number[]} location Longitude and latitude in degrees.
 * @param {GlobeCamera} current
 * @returns {GlobeCamera}
 */
export function globeCameraForLocation(location, current) {
  const [longitude,latitude]=location;
  if(!Number.isFinite(longitude)||!Number.isFinite(latitude))return current;
  return globeTarget([-longitude,-latitude],current.zoom);
}

/** Two complete revolutions, then the remaining angle to the destination.
 * Keep longitude unwrapped until projection so the extra turns aren't lost.
 * @param {GlobeCamera} from
 * @param {GlobeCamera} target
 * @param {number} progress
 * @returns {GlobeCamera}
 */
export function spinGlobeCamera(from, target, progress) {
  const t=Math.max(0,Math.min(1,progress));
  if(t===0)return from;
  if(t===1)return target;
  // Zero velocity and acceleration at both ends: a gentle start and landing.
  const ease=t*t*t*(t*(t*6-15)+10);
  const travel=720+((target.rotation[0]-from.rotation[0])%360+360)%360;
  return globeTarget([
    from.rotation[0]+travel*ease,
    from.rotation[1]+(target.rotation[1]-from.rotation[1])*ease,
  ],from.zoom+(target.zoom-from.zoom)*ease);
}

/**
 * Frame-rate independent damping: follows a drag, with no unbounded fling.
 * @param {GlobeCamera} current
 * @param {GlobeCamera} target
 * @param {number} elapsedMs
 * @returns {GlobeCamera}
 */
export function easeGlobeCamera(current, target, elapsedMs) {
  const longitude = ((target.rotation[0] - current.rotation[0] + 540) % 360) - 180;
  const latitude = target.rotation[1] - current.rotation[1];
  const zoom = target.zoom - current.zoom;
  if (Math.abs(longitude) < .01 && Math.abs(latitude) < .01 && Math.abs(zoom) < .001) return target;
  const amount = 1 - Math.exp(-Math.max(0, elapsedMs) / 75);
  return {
    rotation: [((current.rotation[0] + longitude * amount + 540) % 360) - 180, current.rotation[1] + latitude * amount],
    zoom: current.zoom + zoom * amount,
  };
}
