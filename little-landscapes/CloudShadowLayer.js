import * as THREE from 'three';
import { CLOUD_UV_SCROLL_PER_SECOND, DEFAULT_CLOUD_HEIGHT_PERCENT, DEFAULT_CLOUD_RIM_LIGHT_PERCENT, DEFAULT_CLOUD_SCALE_PERCENT, DEFAULT_SKY_CLOUD_BOTTOM_COLOR, DEFAULT_SKY_CLOUD_LAYER_COUNT, DEFAULT_SKY_CLOUD_LAYER_SPACING_PERCENT, DEFAULT_SKY_CLOUD_OPACITY_PERCENT, DEFAULT_SKY_CLOUD_TOP_COLOR, SKY_CLOUD_BASE_REPEAT } from './CloudSettings.js';

const MAP_CENTER = new THREE.Vector3(11, 0, 9);
const PLANE_SIZE = 80;
const MAX_CLOUD_LAYERS = 8;
const cloudLayerMatrix = new THREE.Matrix4();
const cloudLayerPosition = new THREE.Vector3();
const cloudLayerQuaternion = new THREE.Quaternion();
const cloudLayerScale = new THREE.Vector3(1, 1, 1);
const cloudLayerRotation = new THREE.Euler(-Math.PI / 2, 0, 0);
cloudLayerQuaternion.setFromEuler(cloudLayerRotation);

export function createCloudShadowLayer(scene, {
	cloudTexture = makeProceduralCloudTexture(),
	cloudNormalTexture = null,
	cloudHeight = 30
} = {}) {
	const baseCloudHeight = cloudHeight;
	cloudTexture.wrapS = THREE.RepeatWrapping;
	cloudTexture.wrapT = THREE.RepeatWrapping;
	cloudTexture.repeat.set(SKY_CLOUD_BASE_REPEAT, SKY_CLOUD_BASE_REPEAT);
	if (cloudNormalTexture) {
		cloudNormalTexture.wrapS = THREE.RepeatWrapping;
		cloudNormalTexture.wrapT = THREE.RepeatWrapping;
		cloudNormalTexture.colorSpace = THREE.NoColorSpace;
	}

	let layerCount = DEFAULT_SKY_CLOUD_LAYER_COUNT;
	let heightPercent = DEFAULT_CLOUD_HEIGHT_PERCENT;
	let layerSpacingPercent = DEFAULT_SKY_CLOUD_LAYER_SPACING_PERCENT;
	let scalePercent = DEFAULT_CLOUD_SCALE_PERCENT;
	let opacityPercent = DEFAULT_SKY_CLOUD_OPACITY_PERCENT;
	let visible = true;
	const bottomColor = new THREE.Color(DEFAULT_SKY_CLOUD_BOTTOM_COLOR);
	const topColor = new THREE.Color(DEFAULT_SKY_CLOUD_TOP_COLOR);
	const nightTint = new THREE.Color(0xffffff);
	const layerOffsets = new Float32Array(MAX_CLOUD_LAYERS * 2);
	const layerColors = new Float32Array(MAX_CLOUD_LAYERS * 3);
	for (let i = 0; i < MAX_CLOUD_LAYERS; i++) {
		layerOffsets[i * 2] = i * 0.37;
		layerOffsets[i * 2 + 1] = i * 0.19;
	}

	const cloudGeometry = new THREE.PlaneGeometry(PLANE_SIZE, PLANE_SIZE);
	const cloudMaterial = createCloudMaterial({ cloudTexture, cloudNormalTexture });
	let rimLightPercent = DEFAULT_CLOUD_RIM_LIGHT_PERCENT;
	const cloudMesh = new THREE.InstancedMesh(cloudGeometry, cloudMaterial, MAX_CLOUD_LAYERS);
	cloudMesh.frustumCulled = false;
	cloudMesh.renderOrder = 5;
	cloudMesh.userData.excludeFromGIContribution = true;
	const layerOffsetAttribute = new THREE.InstancedBufferAttribute(layerOffsets, 2);
	const layerColorAttribute = new THREE.InstancedBufferAttribute(layerColors, 3);
	cloudGeometry.setAttribute('instanceLayerOffset', layerOffsetAttribute);
	cloudGeometry.setAttribute('instanceLayerColor', layerColorAttribute);
	scene.add(cloudMesh);

	function updateLayerMatrices() {
		for (let i = 0; i < MAX_CLOUD_LAYERS; i++) {
			const active = i < layerCount;
			const y = active ? baseCloudHeight * (heightPercent + layerSpacingPercent * i) / 100 : -100000;
			cloudLayerPosition.copy(MAP_CENTER).setY(y);
			cloudLayerScale.setScalar(active ? 1 : 0);
			cloudLayerMatrix.compose(cloudLayerPosition, cloudLayerQuaternion, cloudLayerScale);
			cloudMesh.setMatrixAt(i, cloudLayerMatrix);
		}
		cloudMesh.count = layerCount;
		cloudMesh.instanceMatrix.needsUpdate = true;
	}

	function updateLayerColors() {
		const denominator = Math.max(1, layerCount - 1);
		for (let i = 0; i < MAX_CLOUD_LAYERS; i++) {
			const t = i / denominator;
			cloudLayerColorScratch.copy(bottomColor).lerp(topColor, t).multiply(nightTint);
			layerColors[i * 3] = cloudLayerColorScratch.r;
			layerColors[i * 3 + 1] = cloudLayerColorScratch.g;
			layerColors[i * 3 + 2] = cloudLayerColorScratch.b;
		}
		layerColorAttribute.needsUpdate = true;
	}

	function updateSharedUniforms() {
		const repeat = SKY_CLOUD_BASE_REPEAT * scalePercent / 100;
		cloudMaterial.uniforms.uRepeat.value.set(repeat, repeat);
		cloudMaterial.uniforms.uOpacity.value = opacityPercent / 100;
		cloudMaterial.uniforms.uRimStrength.value = rimLightPercent / 100;
	}

	function setLayerCount(count) {
		layerCount = Math.max(1, Math.min(MAX_CLOUD_LAYERS, Math.round(count)));
		updateLayerMatrices();
		updateLayerColors();
	}

	setLayerCount(DEFAULT_SKY_CLOUD_LAYER_COUNT);
	updateSharedUniforms();

	return {
		update(dt) {
			for (let i = 0; i < layerCount; i++) {
				layerOffsets[i * 2] += CLOUD_UV_SCROLL_PER_SECOND.x * dt;
				layerOffsets[i * 2 + 1] += CLOUD_UV_SCROLL_PER_SECOND.y * dt;
			}
			layerOffsetAttribute.needsUpdate = true;
		},
		setHeightPercent(percent) {
			heightPercent = percent;
			updateLayerMatrices();
		},
		setVisible(nextVisible) {
			visible = Boolean(nextVisible);
			cloudMesh.visible = visible;
		},
		setScalePercent(percent) {
			scalePercent = percent;
			updateSharedUniforms();
		},
		setOpacityPercent(percent) {
			opacityPercent = percent;
			updateSharedUniforms();
		},
		setRimLightPercent(percent) {
			rimLightPercent = percent;
			updateSharedUniforms();
		},
		setLightDirection(direction) {
			if (direction) cloudMaterial.uniforms.uLightDirection.value.copy(direction).normalize();
		},
		setLightColor(color) {
			cloudMaterial.uniforms.uLightColor.value.set(color);
		},
		setLayerCount,
		setLayerSpacingPercent(percent) {
			layerSpacingPercent = percent;
			updateLayerMatrices();
		},
		setBottomColor(color) {
			bottomColor.set(color);
			updateLayerColors();
		},
		setTopColor(color) {
			topColor.set(color);
			updateLayerColors();
		},
		setNightTint(color) {
			nightTint.set(color);
			updateLayerColors();
		},
		cloudPlane: cloudMesh,
		get cloudPlanes() {
			return [cloudMesh];
		}
	};
}

const cloudLayerColorScratch = new THREE.Color();

function createCloudMaterial({ cloudTexture, cloudNormalTexture }) {
	return new THREE.ShaderMaterial({
		uniforms: {
			uCloudTexture: { value: cloudTexture },
			uCloudNormalTexture: { value: cloudNormalTexture },
			uHasNormalMap: { value: cloudNormalTexture ? 1 : 0 },
			uLightDirection: { value: new THREE.Vector3(0.4, 0.7, -0.5).normalize() },
			uLightColor: { value: new THREE.Color(0xffffff) },
			uRimStrength: { value: DEFAULT_CLOUD_RIM_LIGHT_PERCENT / 100 },
			uRepeat: { value: new THREE.Vector2(SKY_CLOUD_BASE_REPEAT * DEFAULT_CLOUD_SCALE_PERCENT / 100, SKY_CLOUD_BASE_REPEAT * DEFAULT_CLOUD_SCALE_PERCENT / 100) },
			uOpacity: { value: DEFAULT_SKY_CLOUD_OPACITY_PERCENT / 100 },
			uEdgeFade: { value: 0.18 },
			uTileEdgeFade: { value: 0.08 },
			uViewAngleFadeStart: { value: 0.08 },
			uViewAngleFadeEnd: { value: 0.32 },
			uCameraFadeNear: { value: 10.0 },
			uCameraFadeFar: { value: 24.0 }
		},
		transparent: true,
		depthWrite: false,
		side: THREE.DoubleSide,
		vertexShader: `
			attribute vec2 instanceLayerOffset;
			attribute vec3 instanceLayerColor;
			varying vec2 vUv;
			varying vec3 vWorldPosition;
			varying vec3 vWorldNormal;
			varying vec3 vWorldTangent;
			varying vec3 vWorldBitangent;
			varying vec2 vLayerOffset;
			varying vec3 vLayerColor;

			void main() {
				vUv = uv;
				vLayerOffset = instanceLayerOffset;
				vLayerColor = instanceLayerColor;
				vec4 worldPosition = modelMatrix * instanceMatrix * vec4(position, 1.0);
				vWorldPosition = worldPosition.xyz;
				// Plane geometry lies in model XY (uv.u -> +X, uv.v -> +Y, normal -> +Z), so a
				// tangent-space normal map unpacks directly against these axes in world space.
				mat3 modelRotation = mat3(modelMatrix * instanceMatrix);
				vWorldTangent = normalize(modelRotation * vec3(1.0, 0.0, 0.0));
				vWorldBitangent = normalize(modelRotation * vec3(0.0, 1.0, 0.0));
				vWorldNormal = normalize(modelRotation * normal);
				gl_Position = projectionMatrix * viewMatrix * worldPosition;
			}
		`,
		fragmentShader: `
			uniform sampler2D uCloudTexture;
			uniform sampler2D uCloudNormalTexture;
			uniform int uHasNormalMap;
			uniform vec3 uLightDirection;
			uniform vec3 uLightColor;
			uniform float uRimStrength;
			uniform vec2 uRepeat;
			uniform float uOpacity;
			uniform float uEdgeFade;
			uniform float uTileEdgeFade;
			uniform float uViewAngleFadeStart;
			uniform float uViewAngleFadeEnd;
			uniform float uCameraFadeNear;
			uniform float uCameraFadeFar;
			varying vec2 vUv;
			varying vec3 vWorldPosition;
			varying vec3 vWorldNormal;
			varying vec3 vWorldTangent;
			varying vec3 vWorldBitangent;
			varying vec2 vLayerOffset;
			varying vec3 vLayerColor;

			void main() {
				vec2 cloudUv = vUv * uRepeat + vLayerOffset;
				float coverage = texture2D(uCloudTexture, cloudUv).r;

				float planeEdgeDistance = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
				float planeEdgeFade = smoothstep(0.0, uEdgeFade, planeEdgeDistance);

				vec2 tileUv = fract(cloudUv);
				float tileEdgeDistance = min(min(tileUv.x, 1.0 - tileUv.x), min(tileUv.y, 1.0 - tileUv.y));
				float tileEdgeFade = smoothstep(0.0, uTileEdgeFade, tileEdgeDistance);

				vec3 viewDirection = normalize(cameraPosition - vWorldPosition);
				float viewFacing = abs(dot(normalize(vWorldNormal), viewDirection));
				float viewAngleFade = smoothstep(uViewAngleFadeStart, uViewAngleFadeEnd, viewFacing);

				float cameraDistance = distance(cameraPosition, vWorldPosition);
				float cameraProximityFade = smoothstep(uCameraFadeNear, uCameraFadeFar, cameraDistance);

				float opacity = smoothstep(0.25, 0.8, coverage) * planeEdgeFade * tileEdgeFade * viewAngleFade * cameraProximityFade * uOpacity;

				// Directional rim light from the cloud normal map: the bump slopes facing the light
				// brighten and the ones turned away darken, so puff edges read on the lit side.
				vec3 litColor = vLayerColor;
				if (uHasNormalMap == 1) {
					vec3 packedNormal = texture2D(uCloudNormalTexture, cloudUv).xyz * 2.0 - 1.0;
					vec3 flatNormal = normalize(vWorldNormal);
					vec3 bumpNormal = normalize(
						vWorldTangent * packedNormal.x +
						vWorldBitangent * packedNormal.y +
						flatNormal * packedNormal.z
					);
					vec3 lightDir = normalize(uLightDirection);
					// Subtract the flat-surface response so only the bump (edge) contribution remains.
					float rim = dot(bumpNormal, lightDir) - dot(flatNormal, lightDir);
					litColor = max(litColor + uLightColor * (rim * uRimStrength), vec3(0.0));
				}
				gl_FragColor = vec4(litColor, opacity);
			}
		`
	});
}

function makeProceduralCloudTexture(size = 256) {
	const canvas = document.createElement('canvas');
	canvas.width = size;
	canvas.height = size;

	const context = canvas.getContext('2d');
	context.fillStyle = '#000000';
	context.fillRect(0, 0, size, size);

	for (let i = 0; i < 90; i++) {
		const x = Math.random() * size;
		const y = Math.random() * size;
		const radius = 12 + Math.random() * 46;
		const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
		gradient.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
		gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
		context.fillStyle = gradient;
		context.beginPath();
		context.arc(x, y, radius, 0, Math.PI * 2);
		context.fill();
	}

	const texture = new THREE.CanvasTexture(canvas);
	texture.colorSpace = THREE.NoColorSpace;
	return texture;
}
