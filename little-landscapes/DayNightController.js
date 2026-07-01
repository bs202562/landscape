import * as THREE from 'three';
import { setBillboardLighting } from './BillboardLighting.js';
import {
	setHeightFogEnvironment,
	getHeightFogColor,
	getHeightFogDensityAt,
	getDistanceFogColor,
	getDistanceFogStrength,
	getDistanceFogNear,
	getDistanceFogFar,
	getDistanceFogFarForNightWeight,
	getDistanceFogIntensityForNightWeight,
	getHeightFogStrengthForTimeOfDay
} from './HeightFog.js';
import { setTileDepthFadeEnvironment } from './TileDepthFade.js';
import { CELESTIAL_RADIUS } from './CelestialSettings.js';
import { setNightRimEnvironment } from './NightRimLight.js';

export const DEFAULT_TIME_OF_DAY = 0.5;

const APP_START_TIME_MS = performance.now();
const DAY_NIGHT_STORAGE_STEP = 1000;
const DAY_NIGHT_ANIMATION_START = 13 / 24;
const DAY_NIGHT_ANIMATION_END = 1 / 24;
const DAY_NIGHT_ANIMATION_SPAN = DAY_NIGHT_ANIMATION_END + 1 - DAY_NIGHT_ANIMATION_START;
const DAY_NIGHT_ANIMATION_DURATION_SECONDS = 4;
const DAY_NIGHT_ANIMATION_SPEED = DAY_NIGHT_ANIMATION_SPAN / DAY_NIGHT_ANIMATION_DURATION_SECONDS;
const SCENE_LIGHT_RADIUS = 42;
const SUNRISE_AZIMUTH = THREE.MathUtils.degToRad(222);
const SUNSET_AZIMUTH = THREE.MathUtils.degToRad(128);
const MOON_AZIMUTH = THREE.MathUtils.degToRad(180);
const MIN_DRIVE_ELEVATION = THREE.MathUtils.degToRad(16);
const MAX_SUN_ELEVATION = THREE.MathUtils.degToRad(62);
const MAX_MOON_ELEVATION = THREE.MathUtils.degToRad(11);
const MOON_BELOW_ELEVATION = THREE.MathUtils.degToRad(-30);
const SUN_VISIBLE_MIN_ELEVATION = THREE.MathUtils.degToRad(-10);
const GODRAY_VISIBLE_MIN_ELEVATION = THREE.MathUtils.degToRad(5);
const GODRAY_VISIBLE_FULL_ELEVATION = THREE.MathUtils.degToRad(15);
const SUN_VISIBLE_ELEVATION_RATIO = Math.sin(SUN_VISIBLE_MIN_ELEVATION) / Math.sin(MAX_SUN_ELEVATION);
const SUN_EVENING_HIDDEN_TIME = 0.25 + (Math.PI - Math.asin(SUN_VISIBLE_ELEVATION_RATIO)) / (Math.PI * 2);
// Moon keyframes: parked below the scene through the day, eases up only after the sun has set
// (using the time remaining until the stars finish), holds at night, eases back down before sunrise.
const MOON_RISE_START_TIME = 0.75; // sun reaches the horizon (sunset)
const MOON_RISE_END_TIME = 0.80;   // night fully settled / stars fully faded in
const MOON_SET_START_TIME = 0.20;  // night begins giving way to dawn
const MOON_SET_END_TIME = 0.25;    // sun reaches the horizon (sunrise)
const MOON_EFFECTIVE_SPEED_THRESHOLD_METERS_PER_SECOND = 0.7;
const SKY_STOPS = [
	{ time: 0.00, color: 0x0b2c38 },
	{ time: 0.20, color: 0x143d52 },
	{ time: 0.25, color: 0xe18b67 },
	{ time: 0.50, color: 0x8ec9e6 },
	{ time: 0.75, color: 0xe49375 },
	{ time: 0.80, color: 0x163f56 },
	{ time: 1.00, color: 0x0b2c38 }
];
const SUN_COLOR_STOPS = [
	{ time: 0.00, color: 0x6f86b8 },
	{ time: 0.25, color: 0xffb36f },
	{ time: 0.50, color: 0xfff2e0 },
	{ time: 0.75, color: 0xffa15d },
	{ time: 1.00, color: 0x6f86b8 }
];
const AMBIENT_COLOR_STOPS = [
	{ time: 0.00, color: 0x5f8dad },
	{ time: 0.25, color: 0xffc49a },
	{ time: 0.50, color: 0xffffff },
	{ time: 0.75, color: 0xffb28b },
	{ time: 1.00, color: 0x5f8dad }
];

const skyColor = new THREE.Color();
const fogColor = new THREE.Color();
const directionalColor = new THREE.Color();
const ambientColor = new THREE.Color();
const cloudNightTint = new THREE.Color();
const godrayTint = new THREE.Color();
const sunDir = new THREE.Vector3();
const moonDir = new THREE.Vector3();
const activeLightDirection = new THREE.Vector3();
const lightUpAxis = new THREE.Vector3(0, 1, 0);
const sunQuaternion = new THREE.Quaternion();
const moonQuaternion = new THREE.Quaternion();
const scratchColorA = new THREE.Color();
const scratchColorB = new THREE.Color();
const scratchColorC = new THREE.Color();
const scratchColorD = new THREE.Color();
const sunSpritePosition = new THREE.Vector3();

export function createDayNightController(dependencies) {
	const {
		scene,
		sun,
		ambient,
		renderer,
		godrayController,
		cloudLayer,
		cellVisuals,
		celestialSky,
		shadowController,
		center,
		baseExposurePercent
	} = dependencies;
	let timeOfDay = DEFAULT_TIME_OF_DAY;
	let exposurePercent = baseExposurePercent;
	let targetTransitionEnabled = false;
	let targetTimeOfDay = DEFAULT_TIME_OF_DAY;
	let transitionLogsEnabled = false;
	let previousTransitionLogState = null;
	let starTransitionState = null;
	let moonTransitionState = null;
	let previousSunCastShadow = null;
	const previousMoonLogDirection = new THREE.Vector3();
	let previousMoonLogTimestampMilliseconds = 0;
	let hasPreviousMoonLogSample = false;

	function applyTimeOfDay(value, options = {}) {
		if (!options.preserveStarTransition) {
			starTransitionState = null;
			moonTransitionState = null;
		}
		timeOfDay = normalizeTimeOfDay(value);
		const dayWeight = computeDayWeight(timeOfDay);
		const nightWeight = 1 - dayWeight;
		const moonTransition = computeMoonTransition(timeOfDay);
		const moonUp = moonTransition.progress;
		const moonMoving = moonTransition.moving;
		const starTransitionProgress = computeStarTransitionProgress(timeOfDay);
		const starsMoving = Boolean(starTransitionState) || isStarMoving(starTransitionProgress);
		computeSunDirection(timeOfDay, sunDir);
		const sunHorizonFade = computeSunHorizonFade(sunDir);
		const godrayHorizonFade = computeGodrayHorizonFade(sunDir);
		computeMoonDirection(moonUp, moonDir);
		if (transitionLogsEnabled) {
			updateTransitionLogs({
				sunVisible: sunDir.y > Math.sin(SUN_VISIBLE_MIN_ELEVATION),
				moonMoving,
				moonEffectiveMoving: computeMoonEffectiveMoving(),
				starsMoving
			});
		}
		// Smoothly hand the directional light from the moon (night) to the sun (day) instead of
		// snapping at the day/night boundary; clamp so it never lights the scene from below.
		sunQuaternion.setFromUnitVectors(lightUpAxis, sunDir);
		moonQuaternion.setFromUnitVectors(lightUpAxis, moonDir);
		moonQuaternion.slerp(sunQuaternion, dayWeight);
		activeLightDirection.copy(lightUpAxis).applyQuaternion(moonQuaternion);
		clampDirectionAboveHorizon(activeLightDirection, MIN_DRIVE_ELEVATION);

		sun.position.copy(center).addScaledVector(activeLightDirection, SCENE_LIGHT_RADIUS);
		sun.target.position.copy(center);
		if (!sun.target.parent) scene.add(sun.target);
		sun.target.updateMatrixWorld();
		sun.color.copy(sampleColor(SUN_COLOR_STOPS, timeOfDay, directionalColor));
		sun.intensity = THREE.MathUtils.lerp(0.42, 2.0, dayWeight);
		const sunShadowVisible = shadowController.getEnabled() && dayWeight > 0.08;
		if (transitionLogsEnabled && previousSunCastShadow !== null && previousSunCastShadow !== sunShadowVisible) {
			logTransitionChange('Sun shadow visibility', previousSunCastShadow, sunShadowVisible, timeOfDay);
		}
		previousSunCastShadow = sunShadowVisible;
		sun.castShadow = shadowController.getEnabled();
		if (sun.shadow && Object.hasOwn(sun.shadow, 'intensity')) {
			sun.shadow.intensity = sunShadowVisible ? 1 : 0;
		}

		ambient.color.copy(sampleColor(AMBIENT_COLOR_STOPS, timeOfDay, ambientColor));
		ambient.intensity = THREE.MathUtils.lerp(0.34, 0.65, dayWeight);
		setBillboardLighting({
			lightDirection: activeLightDirection,
			ambientColor: scratchColorC.copy(ambient.color).multiplyScalar(THREE.MathUtils.lerp(0.28, 0.62, dayWeight)),
			directionalColor: scratchColorD.copy(sun.color).multiplyScalar(THREE.MathUtils.lerp(0.12, 0.43, dayWeight))
		});

		const sampledSkyColor = sampleColor(SKY_STOPS, timeOfDay, skyColor);
		scene.background = sampledSkyColor.clone();
		if (scene.fog) scene.fog.color.copy(sampleColor(SKY_STOPS, timeOfDay, fogColor));
		// Set the height fog before the skirt so the skirt can sample the fog colour/density and
		// blend its grass top toward it, making the terrain-edge -> skirt transition seamless.
		cloudNightTint.set(0x7caec0);
		setHeightFogEnvironment({
			color: scratchColorC.copy(sampledSkyColor).lerp(cloudNightTint, 0.5),
			strength: getHeightFogStrengthForTimeOfDay(timeOfDay),
			distanceColor: sampledSkyColor,
			distanceStrength: getDistanceFogIntensityForNightWeight(nightWeight),
			distanceFar: getDistanceFogFarForNightWeight(nightWeight)
		});
		setNightRimEnvironment({
			weight: THREE.MathUtils.smoothstep(nightWeight, 0.18, 0.72),
			color: scratchColorD.set(0xd8e6ff).lerp(ambient.color, 0.18)
		});
		setTileDepthFadeEnvironment({ color: sampledSkyColor });
		cellVisuals.setTerrainSkirtEnvironment({
			skyColor: sampledSkyColor,
			wallLightColor: scratchColorA.copy(ambient.color).lerp(sun.color, THREE.MathUtils.lerp(0.18, 0.42, dayWeight)).multiplyScalar(THREE.MathUtils.lerp(0.42, 1.0, dayWeight)),
			grassLightColor: scratchColorB.copy(sun.color).multiplyScalar(THREE.MathUtils.lerp(0.38, 1.0, dayWeight)),
			lightDirection: activeLightDirection,
			fogColor: getHeightFogColor(),
			fogAmount: getHeightFogDensityAt(0),
			distanceFogColor: getDistanceFogColor(),
			distanceFogStrength: getDistanceFogStrength(),
			distanceFogNear: getDistanceFogNear(),
			distanceFogFar: getDistanceFogFar()
		});
		renderer.toneMappingExposure = exposurePercent / 100 * THREE.MathUtils.lerp(0.58, 1.0, dayWeight);
		celestialSky.applyTimeOfDay(timeOfDay, nightWeight, starTransitionProgress, sunDir, moonDir);

		cloudLayer.setNightTint(scratchColorA.set(0xffffff).lerp(cloudNightTint, nightWeight * 0.62));
		cloudLayer.setLightDirection(activeLightDirection);
		cloudLayer.setLightColor(sun.color);
		godrayTint.set(0x8ab6ff);
		godrayController.setEnvironment({
			beamOpacityMultiplier: godrayHorizonFade,
			groundOpacityMultiplier: godrayHorizonFade,
			color: scratchColorB.set(0xffffff).lerp(godrayTint, nightWeight * 0.72)
		});
		godrayController.setSunSourcePosition(sunSpritePosition.copy(center).addScaledVector(sunDir, CELESTIAL_RADIUS));
		godrayController.setSunDirection(sunDir);
		godrayController.syncFromSun();
		shadowController.updateShadowCamera();
		updateDayNightTargetButtonDom(timeOfDay);
		return timeOfDay;
	}

	function setBaseExposurePercent(percent) {
		exposurePercent = percent;
		applyTimeOfDay(timeOfDay, { preserveStarTransition: true });
	}

	function update(dt) {
		if (!targetTransitionEnabled) return;
		const remainingDistance = forwardTimeDistance(timeOfDay, targetTimeOfDay);
		const step = dt * DAY_NIGHT_ANIMATION_SPEED;
		if (step >= remainingDistance) {
			applyTimeOfDay(targetTimeOfDay, { preserveStarTransition: true });
			targetTransitionEnabled = false;
		} else {
			applyTimeOfDay(timeOfDay + step, { preserveStarTransition: true });
		}
		updateDayNightSliderDom(timeOfDay);
	}

	function setAnimationEnabled(enabled) {
		targetTransitionEnabled = Boolean(enabled);
		if (targetTransitionEnabled) {
			targetTimeOfDay = computeNextTargetTime(timeOfDay);
			startStarTransition(targetTimeOfDay);
			startMoonTransition(targetTimeOfDay);
			applyTimeOfDay(timeOfDay, { preserveStarTransition: true });
		} else {
			starTransitionState = null;
			moonTransitionState = null;
		}
		return targetTransitionEnabled;
	}

	function setTransitionLogsEnabled(enabled) {
		transitionLogsEnabled = Boolean(enabled);
		previousTransitionLogState = null;
		previousSunCastShadow = null;
		hasPreviousMoonLogSample = false;
	}

	function updateTransitionLogs(currentState) {
		if (!transitionLogsEnabled) return;
		if (!previousTransitionLogState) {
			previousTransitionLogState = { ...currentState };
			return;
		}
		logTransitionChange('Sun', previousTransitionLogState.sunVisible, currentState.sunVisible, timeOfDay);
		logTransitionChange('Moon moving', previousTransitionLogState.moonMoving, currentState.moonMoving, timeOfDay);
		logTransitionChange('Moon effective', previousTransitionLogState.moonEffectiveMoving, currentState.moonEffectiveMoving, timeOfDay);
		logTransitionChange('Stars', previousTransitionLogState.starsMoving, currentState.starsMoving, timeOfDay);
		previousTransitionLogState = { ...currentState };
	}

	function computeMoonEffectiveMoving() {
		const timestampMilliseconds = performance.now();
		if (!hasPreviousMoonLogSample) {
			previousMoonLogDirection.copy(moonDir);
			previousMoonLogTimestampMilliseconds = timestampMilliseconds;
			hasPreviousMoonLogSample = true;
			return false;
		}
		const elapsedSeconds = (timestampMilliseconds - previousMoonLogTimestampMilliseconds) / 1000;
		const movedMeters = previousMoonLogDirection.distanceTo(moonDir) * CELESTIAL_RADIUS;
		previousMoonLogDirection.copy(moonDir);
		previousMoonLogTimestampMilliseconds = timestampMilliseconds;
		return elapsedSeconds > 0 && movedMeters / elapsedSeconds >= MOON_EFFECTIVE_SPEED_THRESHOLD_METERS_PER_SECOND;
	}

	function triggerDayNightTarget() {
		targetTimeOfDay = computeNextTargetTime(timeOfDay);
		targetTransitionEnabled = true;
		startStarTransition(targetTimeOfDay);
		startMoonTransition(targetTimeOfDay);
		applyTimeOfDay(timeOfDay, { preserveStarTransition: true });
		return targetTimeOfDay;
	}

	function computeMoonTransition(value) {
		if (moonTransitionState) {
			const duration = forwardTimeDistance(moonTransitionState.startTimeOfDay, moonTransitionState.endTimeOfDay);
			if (duration <= 0) {
				const endProgress = moonTransitionState.endProgress;
				moonTransitionState = null;
				return { progress: endProgress, moving: false };
			}
			const elapsed = forwardTimeDistance(moonTransitionState.startTimeOfDay, value);
			const t = THREE.MathUtils.clamp(elapsed / duration, 0, 1);
			const progress = THREE.MathUtils.lerp(moonTransitionState.startProgress, moonTransitionState.endProgress, moonTransitionState.ease(t));
			if (t >= 1) {
				moonTransitionState = null;
				return { progress, moving: false };
			}
			return { progress, moving: true };
		}
		const progress = computeMoonUp(value);
		return { progress, moving: isMoonMoving(progress) };
	}

	function computeStarTransitionProgress(value) {
		if (starTransitionState) {
			const duration = forwardTimeDistance(starTransitionState.startTimeOfDay, starTransitionState.endTimeOfDay);
			if (duration <= 0) {
				const endProgress = starTransitionState.endProgress;
				starTransitionState = null;
				return endProgress;
			}
			const elapsed = forwardTimeDistance(starTransitionState.startTimeOfDay, value);
			const t = THREE.MathUtils.clamp(elapsed / duration, 0, 1);
			const progress = THREE.MathUtils.lerp(starTransitionState.startProgress, starTransitionState.endProgress, starTransitionState.ease(t));
			if (t >= 1) starTransitionState = null;
			return progress;
		}
		return computeStarPreviewProgress(value);
	}

	function startStarTransition(target) {
		const targetIsNight = target === DAY_NIGHT_ANIMATION_END;
		starTransitionState = {
			startTimeOfDay: timeOfDay,
			endTimeOfDay: targetIsNight ? target : MOON_SET_END_TIME,
			startProgress: computeStarPreviewProgress(timeOfDay),
			endProgress: targetIsNight ? 1 : 0,
			ease: targetIsNight ? easeOutSine : easeSmooth
		};
	}

	function startMoonTransition(target) {
		const targetIsNight = target === DAY_NIGHT_ANIMATION_END;
		moonTransitionState = {
			startTimeOfDay: timeOfDay,
			endTimeOfDay: targetIsNight ? target : MOON_SET_END_TIME,
			startProgress: computeMoonUp(timeOfDay),
			endProgress: targetIsNight ? 1 : 0,
			ease: targetIsNight ? easeOutSine : easeSmooth
		};
	}

	return {
		applyTimeOfDay,
		getTimeOfDay: () => timeOfDay,
		setBaseExposurePercent,
		update,
		setAnimationEnabled,
		setTransitionLogsEnabled,
		triggerDayNightTarget,
		getAnimationEnabled: () => targetTransitionEnabled
	};
}

function logTransitionChange(label, previousEnabled, currentEnabled, timeOfDay) {
	if (previousEnabled === currentEnabled) return;
	const action = currentEnabled ? 'started' : 'stopped';
	const worldTime = formatTimeOfDay(timeOfDay);
	const secondsSinceStart = ((performance.now() - APP_START_TIME_MS) / 1000).toFixed(2);
	console.log(`[DAY_NIGHT ${worldTime} ${secondsSinceStart}s] ${label} ${action}`);
}

export function formatTimeOfDay(value) {
	const normalized = normalizeTimeOfDay(value);
	const totalMinutes = Math.round(normalized * 24 * 60) % (24 * 60);
	const hours = Math.floor(totalMinutes / 60).toString().padStart(2, '0');
	const minutes = (totalMinutes % 60).toString().padStart(2, '0');
	return `${hours}:${minutes}`;
}

export function timeOfDayToSliderValue(value) {
	return Math.round(normalizeTimeOfDay(value) * DAY_NIGHT_STORAGE_STEP);
}

export function sliderValueToTimeOfDay(value) {
	return THREE.MathUtils.clamp(Number(value) / DAY_NIGHT_STORAGE_STEP, 0, 1);
}

function updateDayNightSliderDom(value) {
	const slider = document.getElementById('dayNightTimeSlider');
	const output = document.getElementById('dayNightTimeValue');
	if (slider) slider.value = timeOfDayToSliderValue(value);
	if (output) output.textContent = formatTimeOfDay(value);
}

function updateDayNightTargetButtonDom(value) {
	const button = document.getElementById('dayNightAnimateButton');
	if (!button) return;
	const targetTime = computeNextTargetTime(value);
	const targetIsNight = targetTime === DAY_NIGHT_ANIMATION_END;
	button.classList.toggle('target-night', targetIsNight);
	button.classList.toggle('target-day', !targetIsNight);
	const label = targetIsNight ? 'Go to night' : 'Go to day';
	button.setAttribute('aria-label', label);
	button.title = label;
}

function computeNextTargetTime(value) {
	return computeDayWeight(normalizeTimeOfDay(value)) >= 0.5 ? DAY_NIGHT_ANIMATION_END : DAY_NIGHT_ANIMATION_START;
}

function forwardTimeDistance(fromTime, toTime) {
	const normalizedFromTime = normalizeTimeOfDay(fromTime);
	const normalizedToTime = normalizeTimeOfDay(toTime);
	return normalizedToTime >= normalizedFromTime
		? normalizedToTime - normalizedFromTime
		: normalizedToTime + 1 - normalizedFromTime;
}

function normalizeTimeOfDay(value) {
	const numericValue = Number(value);
	if (!Number.isFinite(numericValue)) throw new Error(`invalid time of day: ${value}`);
	return ((numericValue % 1) + 1) % 1;
}

function computeDayWeight(value) {
	const dawn = THREE.MathUtils.smoothstep(value, 0.20, 0.30);
	const dusk = 1 - THREE.MathUtils.smoothstep(value, 0.70, 0.80);
	return dawn * dusk;
}

function computeSunDirection(value, target) {
	// Continuous arc: horizon at dawn (0.25), peak at noon (0.5), horizon at dusk (0.75),
	// and below the horizon through the night so the sun sprite can set/rise smoothly.
	const azimuth = THREE.MathUtils.lerp(SUNRISE_AZIMUTH, SUNSET_AZIMUTH, (value - 0.25) / 0.5);
	const elevation = MAX_SUN_ELEVATION * Math.sin((value - 0.25) * Math.PI * 2);
	return directionFromAzimuthElevation(azimuth, elevation, target);
}

function computeSunHorizonFade(direction) {
	return THREE.MathUtils.smoothstep(direction.y, Math.sin(SUN_VISIBLE_MIN_ELEVATION), 0);
}

function computeGodrayHorizonFade(direction) {
	return THREE.MathUtils.smoothstep(direction.y, Math.sin(GODRAY_VISIBLE_MIN_ELEVATION), Math.sin(GODRAY_VISIBLE_FULL_ELEVATION));
}

function computeMoonUp(value) {
	// Keyframed: 0 = parked below the scene (day / sun still setting), 1 = night position.
	// Eases up over [riseStart, riseEnd] after sunset, holds at night, eases down over the dawn
	// set window. Reaching 1 exactly at riseEnd lands the moon in place when the stars finish.
	if (value >= MOON_RISE_START_TIME) return THREE.MathUtils.smoothstep(value, MOON_RISE_START_TIME, MOON_RISE_END_TIME);
	if (value <= MOON_SET_END_TIME) return 1 - THREE.MathUtils.smoothstep(value, MOON_SET_START_TIME, MOON_SET_END_TIME);
	return 0;
}

function isMoonMoving(moonUp) {
	return moonUp > 0 && moonUp < 1;
}

function computeStarPreviewProgress(value) {
	if (value >= SUN_EVENING_HIDDEN_TIME) return THREE.MathUtils.smoothstep(value, SUN_EVENING_HIDDEN_TIME, MOON_RISE_END_TIME);
	if (value <= MOON_SET_END_TIME) return 1 - THREE.MathUtils.smoothstep(value, MOON_SET_START_TIME, MOON_SET_END_TIME);
	return 0;
}

function isStarMoving(starTransitionProgress) {
	return starTransitionProgress > 0 && starTransitionProgress < 1;
}

function easeSmooth(t) {
	return THREE.MathUtils.smoothstep(t, 0, 1);
}

function easeOutSine(t) {
	return Math.sin(t * Math.PI * 0.5);
}

function computeMoonDirection(moonUp, target) {
	// Fixed heading; the moon just rides straight up the celestial sphere from its parked spot
	// below the scene to the night position, on the keyframed schedule above.
	const elevation = THREE.MathUtils.lerp(MOON_BELOW_ELEVATION, MAX_MOON_ELEVATION, moonUp);
	return directionFromAzimuthElevation(MOON_AZIMUTH, elevation, target);
}

function directionFromAzimuthElevation(azimuth, elevation, target) {
	const horizontal = Math.cos(elevation);
	return target.set(
		Math.sin(azimuth) * horizontal,
		Math.sin(elevation),
		Math.cos(azimuth) * horizontal
	).normalize();
}

// Keep a light direction at or above a minimum elevation (preserving its compass heading), so a
// slerped sun/moon blend never ends up lighting the scene from below the horizon.
function clampDirectionAboveHorizon(direction, minElevation) {
	const minY = Math.sin(minElevation);
	if (direction.y >= minY) return direction;
	const targetHorizontal = Math.sqrt(Math.max(0, 1 - minY * minY));
	const currentHorizontal = Math.hypot(direction.x, direction.z);
	if (currentHorizontal > 1e-5) {
		const scale = targetHorizontal / currentHorizontal;
		direction.x *= scale;
		direction.z *= scale;
	}
	direction.y = minY;
	return direction.normalize();
}

function sampleColor(stops, value, target) {
	for (let i = 0; i < stops.length - 1; i++) {
		const current = stops[i];
		const next = stops[i + 1];
		if (value < current.time || value > next.time) continue;
		const span = next.time - current.time;
		const t = span > 0 ? (value - current.time) / span : 0;
		return target.set(current.color).lerp(scratchColorA.set(next.color), t);
	}
	return target.set(stops[stops.length - 1].color);
}
