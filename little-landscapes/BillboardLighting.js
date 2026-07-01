import * as THREE from 'three';

const billboardLightingUniforms = {
	uBillboardLightDirection: { value: new THREE.Vector3(0, 1, 0) },
	uBillboardAmbientColor: { value: new THREE.Color(0.62, 0.62, 0.62) },
	uBillboardDirectionalColor: { value: new THREE.Color(0.42, 0.42, 0.42) }
};

export function setBillboardLighting({ lightDirection, ambientColor, directionalColor }) {
	billboardLightingUniforms.uBillboardLightDirection.value.copy(lightDirection).normalize();
	billboardLightingUniforms.uBillboardAmbientColor.value.copy(ambientColor);
	billboardLightingUniforms.uBillboardDirectionalColor.value.copy(directionalColor);
}

export function applyBillboardLighting(material) {
	if (Array.isArray(material)) {
		material.forEach(applyBillboardLighting);
		return;
	}
	if (!material) return;
	if (material.userData.billboardLightingApplied) return;

	const previousOnBeforeCompile = material.onBeforeCompile;
	const previousCacheKey = material.customProgramCacheKey;

	material.customProgramCacheKey = function() {
		const existingKey = previousCacheKey ? previousCacheKey.call(this) : '';
		return `${existingKey}_billboardLighting`;
	};

	material.onBeforeCompile = (shader, renderer) => {
		if (previousOnBeforeCompile) previousOnBeforeCompile(shader, renderer);

		shader.uniforms.uBillboardLightDirection = billboardLightingUniforms.uBillboardLightDirection;
		shader.uniforms.uBillboardAmbientColor = billboardLightingUniforms.uBillboardAmbientColor;
		shader.uniforms.uBillboardDirectionalColor = billboardLightingUniforms.uBillboardDirectionalColor;

		let appliedFragment = false;
		shader.fragmentShader = shader.fragmentShader
			.replace('#include <common>', `
				#include <common>
				uniform vec3 uBillboardLightDirection;
				uniform vec3 uBillboardAmbientColor;
				uniform vec3 uBillboardDirectionalColor;
			`)
			.replace('#include <alphatest_fragment>', () => {
				appliedFragment = true;
				return `
				#include <alphatest_fragment>
				float billboardNdotL = clamp(dot(vec3(0.0, 1.0, 0.0), normalize(uBillboardLightDirection)), 0.0, 1.0);
				vec3 billboardLighting = uBillboardAmbientColor + uBillboardDirectionalColor * billboardNdotL;
				diffuseColor.rgb *= clamp(billboardLighting, vec3(0.0), vec3(1.25));
			`;
			});

		if (!appliedFragment) {
			console.warn('[DEBUG] Billboard lighting shader patch missed expected chunk', {
				material: material.name || material.type
			});
		}
	};
	material.userData.billboardLightingApplied = true;
	material.needsUpdate = true;
}
