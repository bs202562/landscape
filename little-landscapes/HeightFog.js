import * as THREE from 'three';

export const DEFAULT_HEIGHT_FOG_MORNING_STRENGTH_PERCENT = 5;
export const DEFAULT_HEIGHT_FOG_DAY_STRENGTH_PERCENT = 0;
export const DEFAULT_HEIGHT_FOG_EVENING_STRENGTH_PERCENT = 10;
export const DEFAULT_HEIGHT_FOG_NIGHT_STRENGTH_PERCENT = 25;
export const DEFAULT_HEIGHT_FOG_BOTTOM_Y = -0.5;
export const DEFAULT_HEIGHT_FOG_TOP_Y = 1.25;
export const DEFAULT_HEIGHT_FOG_NOISE_AMOUNT_PERCENT = 47;
export const DEFAULT_HEIGHT_FOG_NOISE_SCALE_PERCENT = 60;
export const DEFAULT_HEIGHT_FOG_DRIFT_PERCENT = 65;
export const DEFAULT_DISTANCE_FOG_STRENGTH = 0.42;
export const DEFAULT_DISTANCE_FOG_NEAR = 12;
export const DEFAULT_DISTANCE_FOG_DAY_FAR = 72;
export const DEFAULT_DISTANCE_FOG_NIGHT_FAR = 48;
export const DEFAULT_DISTANCE_FOG_DAY_INTENSITY_PERCENT = 10;
export const DEFAULT_DISTANCE_FOG_NIGHT_INTENSITY_PERCENT = 100;

const heightFogSettings = {
	morningStrength: DEFAULT_HEIGHT_FOG_MORNING_STRENGTH_PERCENT / 100,
	dayStrength: DEFAULT_HEIGHT_FOG_DAY_STRENGTH_PERCENT / 100,
	eveningStrength: DEFAULT_HEIGHT_FOG_EVENING_STRENGTH_PERCENT / 100,
	nightStrength: DEFAULT_HEIGHT_FOG_NIGHT_STRENGTH_PERCENT / 100,
	distanceFogDayFar: DEFAULT_DISTANCE_FOG_DAY_FAR,
	distanceFogNightFar: DEFAULT_DISTANCE_FOG_NIGHT_FAR,
	distanceFogDayIntensity: DEFAULT_DISTANCE_FOG_DAY_INTENSITY_PERCENT / 100,
	distanceFogNightIntensity: DEFAULT_DISTANCE_FOG_NIGHT_INTENSITY_PERCENT / 100
};

export const heightFogUniforms = {
	uHeightFogColor: { value: new THREE.Color(0x10243a) },
	uHeightFogStrength: { value: 0 },
	uHeightFogBottomY: { value: DEFAULT_HEIGHT_FOG_BOTTOM_Y },
	uHeightFogTopY: { value: DEFAULT_HEIGHT_FOG_TOP_Y },
	uHeightFogTime: { value: 0 },
	uHeightFogNoise: { value: new THREE.Vector3(
		DEFAULT_HEIGHT_FOG_NOISE_AMOUNT_PERCENT / 100,
		DEFAULT_HEIGHT_FOG_NOISE_SCALE_PERCENT / 100,
		DEFAULT_HEIGHT_FOG_DRIFT_PERCENT / 100
	) },
	uDistanceFogColor: { value: new THREE.Color(0x10243a) },
	uDistanceFogStrength: { value: 0 },
	uDistanceFogNear: { value: DEFAULT_DISTANCE_FOG_NEAR },
	uDistanceFogFar: { value: DEFAULT_DISTANCE_FOG_NIGHT_FAR }
};

export function updateHeightFog(dt) {
	heightFogUniforms.uHeightFogTime.value += dt;
}

export function getHeightFogColor() {
	return heightFogUniforms.uHeightFogColor.value;
}

// Base fog density (ignoring the noise wisps) at a given world Y. Used to tint the terrain skirt
// top so it matches the fogged terrain edge seamlessly.
export function getHeightFogDensityAt(worldY) {
	const band = 1 - THREE.MathUtils.smoothstep(worldY, heightFogUniforms.uHeightFogBottomY.value, heightFogUniforms.uHeightFogTopY.value);
	return THREE.MathUtils.clamp(heightFogUniforms.uHeightFogStrength.value * band, 0, 1);
}

export function getDistanceFogColor() {
	return heightFogUniforms.uDistanceFogColor.value;
}

export function getDistanceFogStrength() {
	return heightFogUniforms.uDistanceFogStrength.value;
}

export function getDistanceFogNear() {
	return heightFogUniforms.uDistanceFogNear.value;
}

export function getDistanceFogFar() {
	return heightFogUniforms.uDistanceFogFar.value;
}

export function setHeightFogEnvironment({ color, strength, distanceColor, distanceStrength, distanceFar }) {
	heightFogUniforms.uHeightFogColor.value.copy(color);
	heightFogUniforms.uHeightFogStrength.value = strength;
	heightFogUniforms.uDistanceFogColor.value.copy(distanceColor);
	heightFogUniforms.uDistanceFogStrength.value = distanceStrength * DEFAULT_DISTANCE_FOG_STRENGTH;
	heightFogUniforms.uDistanceFogFar.value = distanceFar;
}

export function setHeightFogMorningStrengthPercent(percent) {
	heightFogSettings.morningStrength = percent / 100;
}

export function setHeightFogDayStrengthPercent(percent) {
	heightFogSettings.dayStrength = percent / 100;
}

export function setHeightFogEveningStrengthPercent(percent) {
	heightFogSettings.eveningStrength = percent / 100;
}

export function setHeightFogNightStrengthPercent(percent) {
	heightFogSettings.nightStrength = percent / 100;
}

export function getHeightFogStrengthForTimeOfDay(timeOfDay) {
	const stops = [
		{ time: 0.00, value: heightFogSettings.nightStrength },
		{ time: 0.20, value: heightFogSettings.nightStrength },
		{ time: 0.25, value: heightFogSettings.morningStrength },
		{ time: 0.30, value: heightFogSettings.dayStrength },
		{ time: 0.70, value: heightFogSettings.dayStrength },
		{ time: 0.75, value: heightFogSettings.eveningStrength },
		{ time: 0.80, value: heightFogSettings.nightStrength },
		{ time: 1.00, value: heightFogSettings.nightStrength }
	];
	for (let i = 0; i < stops.length - 1; i++) {
		const current = stops[i];
		const next = stops[i + 1];
		if (timeOfDay < current.time || timeOfDay > next.time) continue;
		const span = next.time - current.time;
		const t = span > 0 ? (timeOfDay - current.time) / span : 0;
		return THREE.MathUtils.lerp(current.value, next.value, t);
	}
	return stops[stops.length - 1].value;
}

export function setHeightFogBottomY(value) {
	heightFogUniforms.uHeightFogBottomY.value = value;
}

export function setHeightFogTopY(value) {
	heightFogUniforms.uHeightFogTopY.value = value;
}

export function setHeightFogNoiseAmountPercent(percent) {
	heightFogUniforms.uHeightFogNoise.value.x = percent / 100;
}

export function setHeightFogNoiseScalePercent(percent) {
	heightFogUniforms.uHeightFogNoise.value.y = percent / 100;
}

export function setHeightFogDriftPercent(percent) {
	heightFogUniforms.uHeightFogNoise.value.z = percent / 100;
}

export function setDistanceFogDayFar(value) {
	heightFogSettings.distanceFogDayFar = value;
}

export function setDistanceFogNightFar(value) {
	heightFogSettings.distanceFogNightFar = value;
}

export function getDistanceFogFarForNightWeight(nightWeight) {
	return THREE.MathUtils.lerp(heightFogSettings.distanceFogDayFar, heightFogSettings.distanceFogNightFar, nightWeight);
}

export function setDistanceFogDayIntensityPercent(percent) {
	heightFogSettings.distanceFogDayIntensity = percent / 100;
}

export function setDistanceFogNightIntensityPercent(percent) {
	heightFogSettings.distanceFogNightIntensity = percent / 100;
}

export function getDistanceFogIntensityForNightWeight(nightWeight) {
	return THREE.MathUtils.lerp(heightFogSettings.distanceFogDayIntensity, heightFogSettings.distanceFogNightIntensity, nightWeight);
}

export function applyHeightFog(material) {
	if (Array.isArray(material)) {
		material.forEach(applyHeightFog);
		return;
	}
	if (!material) return;
	if (material.userData.heightFogApplied) return;

	const previousOnBeforeCompile = material.onBeforeCompile;
	const previousCacheKey = material.customProgramCacheKey;

	material.customProgramCacheKey = function () {
		const existingKey = previousCacheKey ? previousCacheKey.call(this) : '';
		return `${existingKey}_heightFog`;
	};

	material.onBeforeCompile = (shader, renderer) => {
		if (previousOnBeforeCompile) previousOnBeforeCompile.call(material, shader, renderer);

		shader.uniforms.uHeightFogColor = heightFogUniforms.uHeightFogColor;
		shader.uniforms.uHeightFogStrength = heightFogUniforms.uHeightFogStrength;
		shader.uniforms.uHeightFogBottomY = heightFogUniforms.uHeightFogBottomY;
		shader.uniforms.uHeightFogTopY = heightFogUniforms.uHeightFogTopY;
		shader.uniforms.uHeightFogTime = heightFogUniforms.uHeightFogTime;
		shader.uniforms.uHeightFogNoise = heightFogUniforms.uHeightFogNoise;
		shader.uniforms.uDistanceFogColor = heightFogUniforms.uDistanceFogColor;
		shader.uniforms.uDistanceFogStrength = heightFogUniforms.uDistanceFogStrength;
		shader.uniforms.uDistanceFogNear = heightFogUniforms.uDistanceFogNear;
		shader.uniforms.uDistanceFogFar = heightFogUniforms.uDistanceFogFar;

		shader.vertexShader = shader.vertexShader
			.replace('#include <common>', '#include <common>\nvarying vec3 vHeightFogWorldPosition;')
			.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
				vec4 heightFogWorldPosition = vec4(transformed, 1.0);
				#ifdef USE_BATCHING
					heightFogWorldPosition = batchingMatrix * heightFogWorldPosition;
				#endif
				#ifdef USE_INSTANCING
					heightFogWorldPosition = instanceMatrix * heightFogWorldPosition;
				#endif
				heightFogWorldPosition = modelMatrix * heightFogWorldPosition;
				vHeightFogWorldPosition = heightFogWorldPosition.xyz;
			`);

		shader.fragmentShader = shader.fragmentShader
			.replace('#include <common>', `#include <common>
				uniform vec3 uHeightFogColor;
				uniform float uHeightFogStrength;
				uniform float uHeightFogBottomY;
				uniform float uHeightFogTopY;
				uniform float uHeightFogTime;
				uniform vec3 uHeightFogNoise;
				uniform vec3 uDistanceFogColor;
				uniform float uDistanceFogStrength;
				uniform float uDistanceFogNear;
				uniform float uDistanceFogFar;
				varying vec3 vHeightFogWorldPosition;

				float heightFogNoise(vec2 position) {
					return sin(position.x) * 0.5 + sin(position.y * 1.3 + 1.7) * 0.3 + sin((position.x + position.y) * 0.7) * 0.2;
				}
			`)
			.replace('#include <opaque_fragment>', `
				{
					float heightFogBand = 1.0 - smoothstep(uHeightFogBottomY, uHeightFogTopY, vHeightFogWorldPosition.y);
					vec2 heightFogUv = vHeightFogWorldPosition.xz * uHeightFogNoise.y + uHeightFogTime * uHeightFogNoise.z;
					float heightFogWisp = 1.0 + heightFogNoise(heightFogUv) * uHeightFogNoise.x;
					float heightFogDensity = clamp(heightFogBand * uHeightFogStrength * heightFogWisp, 0.0, 1.0);
					outgoingLight = mix(outgoingLight, uHeightFogColor, heightFogDensity);
					float distanceFogRange = max(0.001, uDistanceFogFar - uDistanceFogNear);
					float distanceFogDistance = distance(cameraPosition, vHeightFogWorldPosition);
					float distanceFogDensity = clamp((distanceFogDistance - uDistanceFogNear) / distanceFogRange, 0.0, 1.0) * uDistanceFogStrength;
					outgoingLight = mix(outgoingLight, uDistanceFogColor, distanceFogDensity);
				}
				#include <opaque_fragment>
			`);
	};

	material.userData.heightFogApplied = true;
	material.needsUpdate = true;
}
