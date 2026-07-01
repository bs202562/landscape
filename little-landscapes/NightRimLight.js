import * as THREE from 'three';

export const DEFAULT_NIGHT_RIM_COLOR = 0xd8e6ff;
export const DEFAULT_NIGHT_RIM_INTENSITY = 0.36;
export const DEFAULT_NIGHT_RIM_BILLBOARD_INTENSITY = 0.28;
export const DEFAULT_NIGHT_RIM_POWER = 2.8;
export const DEFAULT_NIGHT_RIM_BOTTOM_Y = 0.1;
export const DEFAULT_NIGHT_RIM_TOP_Y = 1.1;
export const DEFAULT_NIGHT_RIM_VIEW_SIDE_PERCENT = 65;
export const DEFAULT_NIGHT_RIM_VIEW_UP_PERCENT = 80;
const NIGHT_RIM_VIEW_FORWARD = 0.62;
export const DEFAULT_NIGHT_RIM_VIEW_DIRECTION = createNightRimViewDirection(DEFAULT_NIGHT_RIM_VIEW_SIDE_PERCENT, DEFAULT_NIGHT_RIM_VIEW_UP_PERCENT);

const nightRimDirectionSettings = {
	sidePercent: DEFAULT_NIGHT_RIM_VIEW_SIDE_PERCENT,
	upPercent: DEFAULT_NIGHT_RIM_VIEW_UP_PERCENT
};

const nightRimUniforms = {
	uNightRimEnabled: { value: 1 },
	uNightRimWeight: { value: 0 },
	uNightRimColor: { value: new THREE.Color(DEFAULT_NIGHT_RIM_COLOR) },
	uNightRimIntensity: { value: DEFAULT_NIGHT_RIM_INTENSITY },
	uNightRimBillboardIntensity: { value: DEFAULT_NIGHT_RIM_BILLBOARD_INTENSITY },
	uNightRimPower: { value: DEFAULT_NIGHT_RIM_POWER },
	uNightRimBottomY: { value: DEFAULT_NIGHT_RIM_BOTTOM_Y },
	uNightRimTopY: { value: DEFAULT_NIGHT_RIM_TOP_Y },
	uNightRimViewDirection: { value: DEFAULT_NIGHT_RIM_VIEW_DIRECTION.clone() }
};

export function setNightRimEnvironment({ weight, color }) {
	nightRimUniforms.uNightRimWeight.value = weight;
	if (color) nightRimUniforms.uNightRimColor.value.copy(color);
}

export function setNightRimViewUpPercent(percent) {
	nightRimDirectionSettings.upPercent = percent;
	updateNightRimViewDirection();
}

export function setNightRimViewSidePercent(percent) {
	nightRimDirectionSettings.sidePercent = percent;
	updateNightRimViewDirection();
}

function updateNightRimViewDirection() {
	nightRimUniforms.uNightRimViewDirection.value.copy(createNightRimViewDirection(
		nightRimDirectionSettings.sidePercent,
		nightRimDirectionSettings.upPercent
	));
}

function createNightRimViewDirection(sidePercent, upPercent) {
	return new THREE.Vector3(sidePercent / 100, upPercent / 100, NIGHT_RIM_VIEW_FORWARD).normalize();
}

export function applyNightRimLight(material, { billboard = false } = {}) {
	if (Array.isArray(material)) {
		material.forEach(entry => applyNightRimLight(entry, { billboard }));
		return;
	}
	if (!material || material.userData.nightRimLightApplied) return;

	material.userData.nightRimBillboard = billboard;

	const previousOnBeforeCompile = material.onBeforeCompile;
	const previousCacheKey = material.customProgramCacheKey;

	material.customProgramCacheKey = function () {
		const existingKey = previousCacheKey ? previousCacheKey.call(this) : '';
		return `${existingKey}_nightRim_${this.userData.nightRimBillboard ? 'billboard' : 'mesh'}`;
	};

	material.onBeforeCompile = (shader, renderer) => {
		if (previousOnBeforeCompile) previousOnBeforeCompile.call(material, shader, renderer);

		shader.uniforms.uNightRimEnabled = nightRimUniforms.uNightRimEnabled;
		shader.uniforms.uNightRimWeight = nightRimUniforms.uNightRimWeight;
		shader.uniforms.uNightRimColor = nightRimUniforms.uNightRimColor;
		shader.uniforms.uNightRimIntensity = nightRimUniforms.uNightRimIntensity;
		shader.uniforms.uNightRimBillboardIntensity = nightRimUniforms.uNightRimBillboardIntensity;
		shader.uniforms.uNightRimPower = nightRimUniforms.uNightRimPower;
		shader.uniforms.uNightRimBottomY = nightRimUniforms.uNightRimBottomY;
		shader.uniforms.uNightRimTopY = nightRimUniforms.uNightRimTopY;
		shader.uniforms.uNightRimViewDirection = nightRimUniforms.uNightRimViewDirection;

		shader.vertexShader = shader.vertexShader
			.replace('#include <common>', `#include <common>
				varying vec3 vNightRimWorldPosition;
				varying vec3 vNightRimViewNormal;
				varying vec2 vNightRimUv;
			`)
			.replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>
				vNightRimViewNormal = normalize(transformedNormal);
			`)
			.replace('#include <uv_vertex>', `#include <uv_vertex>
				#ifdef USE_UV
					vNightRimUv = uv;
				#else
					vNightRimUv = vec2(0.5);
				#endif
			`)
			.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
				vec4 nightRimWorldPosition = vec4(transformed, 1.0);
				#ifdef USE_BATCHING
					nightRimWorldPosition = batchingMatrix * nightRimWorldPosition;
				#endif
				#ifdef USE_INSTANCING
					nightRimWorldPosition = instanceMatrix * nightRimWorldPosition;
				#endif
				nightRimWorldPosition = modelMatrix * nightRimWorldPosition;
				vNightRimWorldPosition = nightRimWorldPosition.xyz;
			`);

		shader.fragmentShader = shader.fragmentShader
			.replace('#include <common>', `#include <common>
				uniform float uNightRimEnabled;
				uniform float uNightRimWeight;
				uniform vec3 uNightRimColor;
				uniform float uNightRimIntensity;
				uniform float uNightRimBillboardIntensity;
				uniform float uNightRimPower;
				uniform float uNightRimBottomY;
				uniform float uNightRimTopY;
				uniform vec3 uNightRimViewDirection;
				varying vec3 vNightRimWorldPosition;
				varying vec3 vNightRimViewNormal;
				varying vec2 vNightRimUv;
			`)
			.replace('#include <opaque_fragment>', `
				{
					float nightRimHeight = smoothstep(uNightRimBottomY, uNightRimTopY, vNightRimWorldPosition.y);
					float nightRimAmount = 0.0;
					if (${material.userData.nightRimBillboard ? 'true' : 'false'}) {
						float nightRimUvEdge = 1.0 - smoothstep(0.04, 0.22, min(vNightRimUv.x, 1.0 - vNightRimUv.x));
						float nightRimAlphaEdge = smoothstep(0.02, 0.18, diffuseColor.a) * (1.0 - smoothstep(0.68, 1.0, diffuseColor.a));
						nightRimAmount = max(nightRimUvEdge * 0.75, nightRimAlphaEdge) * uNightRimBillboardIntensity;
					} else {
						vec3 nightRimNormal = normalize(vNightRimViewNormal);
						float nightRimFresnel = 1.0 - clamp(dot(nightRimNormal, vec3(0.0, 0.0, 1.0)), 0.0, 1.0);
						float nightRimUpperDiagonal = smoothstep(0.05, 0.65, dot(nightRimNormal, normalize(uNightRimViewDirection)));
						nightRimAmount = pow(nightRimFresnel, uNightRimPower) * nightRimUpperDiagonal * uNightRimIntensity;
					}
					outgoingLight += uNightRimColor * nightRimAmount * nightRimHeight * uNightRimWeight * uNightRimEnabled;
				}
				#include <opaque_fragment>
			`);
	};

	material.userData.nightRimLightApplied = true;
	material.needsUpdate = true;
}
