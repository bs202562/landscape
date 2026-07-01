import * as THREE from 'three';
import { GTAO_STYLES } from './PostPipeline.js';

const HEIGHTMAP_AO_SINGLE_COLOR_TINT = [3 / 255, 69 / 255, 109 / 255];
export const HEIGHTMAP_AO_STYLES = GTAO_STYLES.map((style, index) => ({
	...style,
	tint: index === 1 ? HEIGHTMAP_AO_SINGLE_COLOR_TINT : [...style.tint]
}));

const DEFAULT_OPTIONS = {
	enabled: true,
	minX: -2,
	maxX: 24,
	minZ: -2,
	maxZ: 20,
	resolution: 512,
	intensity: 0.7,
	lightInfluence: 0,
	altitudeMultiplier: 1,
	maxHeight: 8,
	heightFadeStart: 0.25,
	heightFadeEnd: 1,
	minOccluderHeight: 0.35,
	aoDirections: 16,
	aoMarchSteps: [1, 2, 3, 4, 6, 9, 13, 18, 24, 32],
	aoStrength: 1.4,
	aoBlurRadius: 2,
	aoBlurPasses: 2
};

const BAKE_FADE_SECONDS = 0.2;

const box = new THREE.Box3();
const size = new THREE.Vector3();
const instanceMatrix = new THREE.Matrix4();
const instanceWorldMatrix = new THREE.Matrix4();
const triangleA = new THREE.Vector3();
const triangleB = new THREE.Vector3();
const triangleC = new THREE.Vector3();

export function createStaticAOMapController({ scene, renderer, options = {}, updateHint, shouldLogCellInfo, tintProvider = null }) {
	if (typeof shouldLogCellInfo !== 'function') throw new Error('expected shouldLogCellInfo dependency');
	if (!renderer) throw new Error('expected renderer dependency');
	const settings = {
		...DEFAULT_OPTIONS,
		...options,
		aoMarchSteps: [...(options.aoMarchSteps || DEFAULT_OPTIONS.aoMarchSteps)]
	};
	settings.width = settings.maxX - settings.minX;
	settings.depth = settings.maxZ - settings.minZ;

	let enabled = settings.enabled;
	// Heightmap AO owns its own style selection + tints (cloned from the shared presets
	// so editing them stays independent from the GTAO composite).
	const aoStyles = HEIGHTMAP_AO_STYLES.map(style => ({
		label: style.label,
		tint: [...style.tint],
		topDownInfluence: style.topDownInfluence,
		editableTint: style.editableTint
	}));
	let aoStyleMode = 1;
	const activeTint = new THREE.Color(aoStyles[aoStyleMode].tint[0], aoStyles[aoStyleMode].tint[1], aoStyles[aoStyleMode].tint[2]);
	let activeTopDownInfluence = aoStyles[aoStyleMode].topDownInfluence;
	// Shared world-space to-light direction; one object referenced by every patched material
	// so a single update reaches all of them (no per-material loop needed).
	const sunDirection = new THREE.Vector3(0, 1, 0);
	let texture = createNeutralTexture();
	let worker = null;
	let bakeInProgress = false;
	let pendingRebake = false;
	let pendingBake = null;
	let patchedMaterials = new WeakSet();
	let patchedMaterialList = [];
	let lastBakeStats = null;
	let previewVisible = false;
	let previewRoot = null;
	let previewCanvas = null;
	let bakeFade = 1;
	let bakeFadeAnimationFrame = 0;

	function createNeutralTexture() {
		const data = new Uint8Array([255, 255, 255, 255]);
		const neutralTexture = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
		neutralTexture.colorSpace = THREE.NoColorSpace;
		neutralTexture.needsUpdate = true;
		return neutralTexture;
	}

	function updateHints() {
		if (!updateHint) return;
		updateHint('static-ao-map-hint', `Heightmap AO ${enabled ? 'on' : 'off'}`);
		updateHint('static-ao-preview-hint', `Heightmap AO preview ${previewVisible ? 'on' : 'off'}`);
	}

	function shouldSkipObject(object) {
		if (!object.isMesh && !object.isInstancedMesh) return true;
		if (object.isLine || object.isLine2 || object.isPoints || object.isSprite || object.isLight || object.isCamera) return true;
		if (object.userData.skipHeightmapAO || object.userData.excludeFromGIContribution) return true;
		if (object.layers && object.layers.mask !== 1) return true;
		// Hidden geometry (or anything under a hidden parent) must not cast AO, or
		// culled/toggled-off meshes bake phantom occlusion onto the open ground.
		for (let node = object; node; node = node.parent) {
			if (!node.visible) return true;
		}
		return false;
	}

	function materialCanUseAO(material) {
		if (!material || material.isShaderMaterial || material.isSpriteMaterial || material.isPointsMaterial) return false;
		return material.isMeshToonMaterial || material.isMeshStandardMaterial || material.isMeshPhysicalMaterial || material.isMeshLambertMaterial || material.isMeshPhongMaterial;
	}

	function getMaterials(object) {
		if (!object.material) return [];
		return Array.isArray(object.material) ? object.material : [object.material];
	}

	function rasterizeHeightMap() {
		const resolution = settings.resolution;
		const heightMap = new Float32Array(resolution * resolution);
		const invMaxHeight = 1 / settings.maxHeight;
		const heightFloor = settings.maxHeight * 0.01;
		let occluders = 0;

		function passesGate(worldBox) {
			if (worldBox.isEmpty()) return false;
			worldBox.getSize(size);
			if (size.y < settings.minOccluderHeight) return false;
			if (size.x > settings.width * 0.9 || size.z > settings.depth * 0.9) return false;
			if (worldBox.max.y <= heightFloor) return false;
			return true;
		}

		function rasterizeTriangle() {
			const gridAx = ((triangleA.x - settings.minX) / settings.width) * resolution;
			const gridAy = ((triangleA.z - settings.minZ) / settings.depth) * resolution;
			const gridBx = ((triangleB.x - settings.minX) / settings.width) * resolution;
			const gridBy = ((triangleB.z - settings.minZ) / settings.depth) * resolution;
			const gridCx = ((triangleC.x - settings.minX) / settings.width) * resolution;
			const gridCy = ((triangleC.z - settings.minZ) / settings.depth) * resolution;
			const denominator = (gridBy - gridCy) * (gridAx - gridCx) + (gridCx - gridBx) * (gridAy - gridCy);
			if (Math.abs(denominator) < 1e-6) return;
			const invDenominator = 1 / denominator;
			const minX = Math.max(0, Math.floor(Math.min(gridAx, gridBx, gridCx)));
			const maxX = Math.min(resolution - 1, Math.ceil(Math.max(gridAx, gridBx, gridCx)));
			const minY = Math.max(0, Math.floor(Math.min(gridAy, gridBy, gridCy)));
			const maxY = Math.min(resolution - 1, Math.ceil(Math.max(gridAy, gridBy, gridCy)));

			for (let y = minY; y <= maxY; y++) {
				const py = y + 0.5;
				const row = y * resolution;
				for (let x = minX; x <= maxX; x++) {
					const px = x + 0.5;
					const weightA = ((gridBy - gridCy) * (px - gridCx) + (gridCx - gridBx) * (py - gridCy)) * invDenominator;
					const weightB = ((gridCy - gridAy) * (px - gridCx) + (gridAx - gridCx) * (py - gridCy)) * invDenominator;
					const weightC = 1 - weightA - weightB;
					if (weightA < 0 || weightB < 0 || weightC < 0) continue;
					const worldY = weightA * triangleA.y + weightB * triangleB.y + weightC * triangleC.y;
					if (worldY <= 0) continue;
					const height = worldY >= settings.maxHeight ? 1 : worldY * invMaxHeight;
					const index = row + x;
					if (height > heightMap[index]) heightMap[index] = height;
				}
			}
		}

		function rasterizeGeometry(geometry, matrix) {
			const position = geometry.attributes.position;
			if (!position) return;
			const positions = position.array;
			const index = geometry.index;
			if (index) {
				const indices = index.array;
				for (let i = 0; i < indices.length; i += 3) {
					const a = indices[i] * 3;
					const b = indices[i + 1] * 3;
					const c = indices[i + 2] * 3;
					triangleA.set(positions[a], positions[a + 1], positions[a + 2]).applyMatrix4(matrix);
					triangleB.set(positions[b], positions[b + 1], positions[b + 2]).applyMatrix4(matrix);
					triangleC.set(positions[c], positions[c + 1], positions[c + 2]).applyMatrix4(matrix);
					rasterizeTriangle();
				}
			} else {
				for (let i = 0; i < positions.length; i += 9) {
					triangleA.set(positions[i], positions[i + 1], positions[i + 2]).applyMatrix4(matrix);
					triangleB.set(positions[i + 3], positions[i + 4], positions[i + 5]).applyMatrix4(matrix);
					triangleC.set(positions[i + 6], positions[i + 7], positions[i + 8]).applyMatrix4(matrix);
					rasterizeTriangle();
				}
			}
		}

		scene.updateMatrixWorld(true);
		scene.traverse(object => {
			if (shouldSkipObject(object)) return;
			const geometry = object.geometry;
			if (!geometry) return;
			if (object.isInstancedMesh) {
				if (!geometry.boundingBox) geometry.computeBoundingBox();
				for (let i = 0; i < object.count; i++) {
					object.getMatrixAt(i, instanceMatrix);
					instanceWorldMatrix.multiplyMatrices(object.matrixWorld, instanceMatrix);
					box.copy(geometry.boundingBox).applyMatrix4(instanceWorldMatrix);
					if (!passesGate(box)) continue;
					rasterizeGeometry(geometry, instanceWorldMatrix);
					occluders++;
				}
				return;
			}
			box.setFromObject(object);
			if (!passesGate(box)) return;
			rasterizeGeometry(geometry, object.matrixWorld);
			occluders++;
		});

		return { heightMap, occluders };
	}

	function ensureWorker() {
		if (worker) return worker;
		worker = new Worker(new URL('./StaticAOWorker.js', import.meta.url), { type: 'module' });
		worker.onmessage = event => finishBake(event.data);
		return worker;
	}

	function buildTextureFromData(data, resolution) {
		const nextTexture = new THREE.DataTexture(data, resolution, resolution, THREE.RGBAFormat);
		nextTexture.colorSpace = THREE.NoColorSpace;
		nextTexture.minFilter = THREE.LinearFilter;
		nextTexture.magFilter = THREE.LinearFilter;
		nextTexture.wrapS = THREE.ClampToEdgeWrapping;
		nextTexture.wrapT = THREE.ClampToEdgeWrapping;
		nextTexture.needsUpdate = true;
		return nextTexture;
	}

	function ensurePreviewRoot() {
		if (previewRoot || typeof document === 'undefined') return previewRoot;
		previewRoot = document.createElement('div');
		previewRoot.style.position = 'fixed';
		previewRoot.style.left = '12px';
		previewRoot.style.bottom = '12px';
		previewRoot.style.width = 'min(280px, calc(100vw - 24px))';
		previewRoot.style.padding = '8px';
		previewRoot.style.border = '1px solid rgba(224, 242, 254, 0.28)';
		previewRoot.style.borderRadius = '6px';
		previewRoot.style.background = 'rgba(8, 13, 18, 0.86)';
		previewRoot.style.zIndex = '35';
		previewRoot.style.pointerEvents = 'none';
		previewRoot.style.display = 'none';

		const label = document.createElement('div');
		label.textContent = 'Heightmap AO';
		label.style.margin = '0 0 6px';
		label.style.color = '#e6e1d3';
		label.style.font = '800 11px system-ui, sans-serif';
		label.style.letterSpacing = '0.04em';
		label.style.textTransform = 'uppercase';
		previewRoot.appendChild(label);

		previewCanvas = document.createElement('canvas');
		previewCanvas.width = 1;
		previewCanvas.height = 1;
		previewCanvas.style.display = 'block';
		previewCanvas.style.width = '100%';
		previewCanvas.style.aspectRatio = '1 / 1';
		previewCanvas.style.imageRendering = 'pixelated';
		previewCanvas.style.background = '#fff';
		previewRoot.appendChild(previewCanvas);
		document.body.appendChild(previewRoot);
		return previewRoot;
	}

	function updatePreviewCanvas() {
		if (!previewVisible || !previewCanvas || !texture?.image?.data) return;
		const { data, width, height } = texture.image;
		if (!data || !width || !height) return;
		if (previewCanvas.width !== width || previewCanvas.height !== height) {
			previewCanvas.width = width;
			previewCanvas.height = height;
		}
		const context = previewCanvas.getContext('2d');
		const imageData = context.createImageData(width, height);
		imageData.data.set(data);
		context.putImageData(imageData, 0, 0);
	}

	function setPreviewVisible(nextVisible) {
		previewVisible = Boolean(nextVisible);
		const root = ensurePreviewRoot();
		if (root) root.style.display = previewVisible ? 'block' : 'none';
		if (previewVisible && !lastBakeStats && !bakeInProgress) bake();
		updatePreviewCanvas();
		updateHints();
		return previewVisible;
	}

	function patchMaterial(material) {
		if (!materialCanUseAO(material) || patchedMaterials.has(material)) return false;
		const previousOnBeforeCompile = material.onBeforeCompile;
		const previousCacheKey = material.customProgramCacheKey;
		material.onBeforeCompile = (shader, renderer) => {
			if (previousOnBeforeCompile) previousOnBeforeCompile.call(material, shader, renderer);
			shader.uniforms.staticAOMap = { value: texture };
			shader.uniforms.staticAOEnabled = { value: enabled ? 1 : 0 };
			shader.uniforms.staticAOIntensity = { value: settings.intensity };
			shader.uniforms.staticAOFade = { value: bakeFade };
			shader.uniforms.staticAOWorldMin = { value: new THREE.Vector2(settings.minX, settings.minZ) };
			shader.uniforms.staticAOWorldSize = { value: new THREE.Vector2(settings.width, settings.depth) };
			shader.uniforms.staticAOHeightFade = { value: new THREE.Vector2(settings.heightFadeStart, settings.heightFadeEnd) };
			shader.uniforms.staticAOTopDownColor = { value: tintProvider ? tintProvider.getTopDownColorTexture() : texture };
			shader.uniforms.staticAOTopDownMin = { value: new THREE.Vector2(settings.minX, settings.minZ) };
			shader.uniforms.staticAOTopDownSize = { value: new THREE.Vector2(settings.width, settings.depth) };
			shader.uniforms.staticAOTint = { value: new THREE.Color(0, 0, 0) };
			shader.uniforms.staticAOTopDownInfluence = { value: 0 };
			shader.uniforms.staticAOSunDirection = { value: sunDirection };
			shader.uniforms.staticAOLightInfluence = { value: settings.lightInfluence };
			material.userData.staticAOShader = shader;
			applyTintUniforms(shader);
			// Billboards sample/fade from their instance anchor (footprint) so the whole
			// camera-facing quad gets its ground AO; everything else uses the per-vertex pos.
			const staticAOLocalPosition = material.userData.staticAOAnchorFade ? 'vec4(0.0, 0.0, 0.0, 1.0)' : 'vec4(transformed, 1.0)';
			shader.vertexShader = shader.vertexShader
				.replace('#include <common>', '#include <common>\nvarying vec3 vStaticAOWorldPosition;\nvarying vec3 vStaticAOWorldNormal;')
				.replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\nvec3 staticAOWorldNormal = mat3(modelMatrix) * objectNormal;\n#ifdef USE_INSTANCING\nstaticAOWorldNormal = mat3(modelMatrix * instanceMatrix) * objectNormal;\n#endif\nvStaticAOWorldNormal = staticAOWorldNormal;')
				.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\nvec4 staticAOWorldPosition = ${staticAOLocalPosition};\n#ifdef USE_BATCHING\nstaticAOWorldPosition = batchingMatrix * staticAOWorldPosition;\n#endif\n#ifdef USE_INSTANCING\nstaticAOWorldPosition = instanceMatrix * staticAOWorldPosition;\n#endif\nstaticAOWorldPosition = modelMatrix * staticAOWorldPosition;\nvStaticAOWorldPosition = staticAOWorldPosition.xyz;`);
			shader.fragmentShader = shader.fragmentShader
				.replace('#include <common>', '#include <common>\nuniform sampler2D staticAOMap;\nuniform int staticAOEnabled;\nuniform float staticAOIntensity;\nuniform float staticAOFade;\nuniform vec2 staticAOWorldMin;\nuniform vec2 staticAOWorldSize;\nuniform vec2 staticAOHeightFade;\nuniform sampler2D staticAOTopDownColor;\nuniform vec2 staticAOTopDownMin;\nuniform vec2 staticAOTopDownSize;\nuniform vec3 staticAOTint;\nuniform float staticAOTopDownInfluence;\nuniform vec3 staticAOSunDirection;\nuniform float staticAOLightInfluence;\nvarying vec3 vStaticAOWorldPosition;\nvarying vec3 vStaticAOWorldNormal;')
				.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
					if (staticAOEnabled == 1) {
						vec2 staticAOUv = clamp((vStaticAOWorldPosition.xz - staticAOWorldMin) / staticAOWorldSize, 0.0, 1.0);
						float staticAO = texture2D(staticAOMap, staticAOUv).r;
						float staticAOHeight = 1.0 - smoothstep(staticAOHeightFade.x, staticAOHeightFade.y, max(vStaticAOWorldPosition.y, 0.0));
						float staticAOEffectiveIntensity = staticAOIntensity * staticAOFade * staticAOHeight;
						float staticAOOcc = (1.0 - staticAO) * staticAOEffectiveIntensity;
						// Soften the AO on surfaces facing the light: more lit (N.L high) -> less AO.
						// staticAOLightInfluence 0 disables it; 1 removes AO fully where it faces the sun.
						float staticAONdotL = clamp(dot(normalize(vStaticAOWorldNormal), staticAOSunDirection), 0.0, 1.0);
						staticAOOcc *= mix(1.0, 1.0 - staticAONdotL, staticAOLightInfluence);
						// Tint toward the top-down ground colour, matching the GTAO composite so
						// the shared style control reads the same on both AO passes.
						vec2 staticAOTopDownUv = clamp((vStaticAOWorldPosition.xz - staticAOTopDownMin) / staticAOTopDownSize, 0.0, 1.0);
						vec3 staticAOTerrainColor = texture2D(staticAOTopDownColor, staticAOTopDownUv).rgb;
						vec3 staticAOLumWeights = vec3(0.299, 0.587, 0.114);
						float staticAOStyleLum = dot(staticAOTint, staticAOLumWeights);
						float staticAOTerrainLum = max(dot(staticAOTerrainColor, staticAOLumWeights), 0.001);
						vec3 staticAOTerrainTint = clamp(staticAOTerrainColor * (staticAOStyleLum / staticAOTerrainLum), 0.0, 1.0);
						vec3 staticAOFinalTint = mix(staticAOTint, staticAOTerrainTint, staticAOTopDownInfluence);
						vec3 staticAODiffuseFactor = mix(vec3(1.0), staticAOFinalTint, staticAOOcc);
						float staticAOSpecular = 1.0 - staticAOEffectiveIntensity * 0.35 * (1.0 - staticAO);
						reflectedLight.directDiffuse *= staticAODiffuseFactor;
						reflectedLight.indirectDiffuse *= staticAODiffuseFactor;
						reflectedLight.directSpecular *= staticAOSpecular;
						reflectedLight.indirectSpecular *= staticAOSpecular;
					}`);
		};
		material.customProgramCacheKey = () => `landscape-static-ao-map-v3${material.userData.staticAOAnchorFade ? '-anchor' : ''}|${previousCacheKey ? previousCacheKey.call(material) : ''}`;
		material.needsUpdate = true;
		patchedMaterials.add(material);
		patchedMaterialList.push(material);
		return true;
	}

	function patchSceneMaterials() {
		let patchedCount = 0;
		scene.traverse(object => {
			for (const material of getMaterials(object)) {
				if (patchMaterial(material)) patchedCount++;
			}
		});
		syncMaterialUniforms();
		return patchedCount;
	}

	function applyTintUniforms(shader) {
		if (!shader || !shader.uniforms.staticAOTint) return;
		if (tintProvider) {
			shader.uniforms.staticAOTopDownColor.value = tintProvider.getTopDownColorTexture();
			const min = tintProvider.getTopDownMin();
			const sizeVec = tintProvider.getTopDownSize();
			shader.uniforms.staticAOTopDownMin.value.set(min.x, min.y);
			shader.uniforms.staticAOTopDownSize.value.set(sizeVec.x, sizeVec.y);
		}
		shader.uniforms.staticAOTint.value.copy(activeTint);
		// Without a shared top-down colour map there is nothing to tint toward, so keep
		// the darkening neutral (influence 0) regardless of the selected style.
		shader.uniforms.staticAOTopDownInfluence.value = tintProvider ? activeTopDownInfluence : 0;
	}

	function applyActiveStyle() {
		const style = aoStyles[aoStyleMode];
		activeTint.setRGB(style.tint[0], style.tint[1], style.tint[2]);
		activeTopDownInfluence = style.topDownInfluence;
		syncTint();
	}

	function setStyle(mode) {
		aoStyleMode = Math.max(0, Math.min(aoStyles.length - 1, mode | 0));
		applyActiveStyle();
		return aoStyleMode;
	}

	function setStyleTint(mode, tint) {
		const index = Math.max(0, Math.min(aoStyles.length - 1, mode | 0));
		aoStyles[index].tint = tint;
		if (index === aoStyleMode) applyActiveStyle();
	}

	function getStyle() {
		return aoStyleMode;
	}

	function syncMaterialUniforms() {
		if (tintProvider && tintProvider.getSunDirection) {
			const dir = tintProvider.getSunDirection();
			if (dir) sunDirection.copy(dir).normalize(); // shared ref -> reaches every material
		}
		for (const material of patchedMaterialList) {
			const shader = material.userData.staticAOShader;
			if (!shader) continue;
			shader.uniforms.staticAOMap.value = texture;
			shader.uniforms.staticAOEnabled.value = enabled ? 1 : 0;
			shader.uniforms.staticAOIntensity.value = settings.intensity;
			shader.uniforms.staticAOFade.value = bakeFade;
			shader.uniforms.staticAOHeightFade.value.set(settings.heightFadeStart, settings.heightFadeEnd);
			shader.uniforms.staticAOLightInfluence.value = settings.lightInfluence;
			applyTintUniforms(shader);
		}
	}

	function setBakeFade(nextFade) {
		bakeFade = Math.max(0, Math.min(1, nextFade));
		for (const material of patchedMaterialList) {
			const shader = material.userData.staticAOShader;
			if (!shader) continue;
			shader.uniforms.staticAOFade.value = bakeFade;
		}
	}

	function cancelBakeFade() {
		if (!bakeFadeAnimationFrame) return;
		cancelAnimationFrame(bakeFadeAnimationFrame);
		bakeFadeAnimationFrame = 0;
	}

	function startBakeFade() {
		cancelBakeFade();
		setBakeFade(0);
		const startedAt = performance.now();

		function updateFade(now) {
			const t = (now - startedAt) / (BAKE_FADE_SECONDS * 1000);
			if (t >= 1) {
				setBakeFade(1);
				bakeFadeAnimationFrame = 0;
				return;
			}
			setBakeFade(t);
			bakeFadeAnimationFrame = requestAnimationFrame(updateFade);
		}

		bakeFadeAnimationFrame = requestAnimationFrame(updateFade);
	}

	function syncTint() {
		for (const material of patchedMaterialList) {
			applyTintUniforms(material.userData.staticAOShader);
		}
	}

	function bake() {
		if (bakeInProgress) {
			pendingRebake = true;
			return lastBakeStats;
		}
		cancelBakeFade();
		bakeInProgress = true;
		const startedAt = performance.now();
		const { heightMap, occluders } = rasterizeHeightMap();
		pendingBake = { startedAt, occluders };
		ensureWorker().postMessage({
			heightMap,
			resolution: settings.resolution,
			worldWidth: settings.width,
			worldDepth: settings.depth,
			maxHeight: settings.maxHeight,
			altitudeMultiplier: settings.altitudeMultiplier,
			directions: settings.aoDirections,
			marchSteps: settings.aoMarchSteps,
			strength: settings.aoStrength,
			blurRadius: settings.aoBlurRadius,
			blurPasses: settings.aoBlurPasses
		}, [heightMap.buffer]);
		return lastBakeStats;
	}

	function finishBake(message) {
		const finishStartedAt = performance.now();
		const timings = [];
		const timeStep = (name, callback) => {
			const startedAt = performance.now();
			const result = callback();
			timings.push(`${name} ${(performance.now() - startedAt).toFixed(1)}ms`);
			return result;
		};

		const previousTexture = texture;
		const nextTexture = timeStep('buildTexture', () => buildTextureFromData(message.data, message.resolution));
		timeStep('uploadTexture', () => renderer.initTexture(nextTexture));
		texture = nextTexture;
		timeStep('disposePreviousTexture', () => {
			if (previousTexture) previousTexture.dispose();
		});
		const patchedCount = timeStep('patchMaterials', patchSceneMaterials);
		timeStep('syncUniforms', syncMaterialUniforms);
		timeStep('startFade', startBakeFade);
		timeStep('preview', updatePreviewCanvas);
		bakeInProgress = false;
		lastBakeStats = {
			occluders: pendingBake.occluders,
			resolution: message.resolution,
			ms: performance.now() - pendingBake.startedAt
		};
		pendingBake = null;
		if (shouldLogCellInfo()) {
			console.log(`[DEBUG] Heightmap AO baked: ${lastBakeStats.occluders} occluders, ${lastBakeStats.resolution}x${lastBakeStats.resolution}, ${lastBakeStats.ms.toFixed(1)}ms`);
			console.log(`[DEBUG] Heightmap AO finish: ${(performance.now() - finishStartedAt).toFixed(1)}ms, patched ${patchedCount}, ${timings.join(', ')}`);
		}
		if (pendingRebake) {
			pendingRebake = false;
			bake();
		}
	}

	function setEnabled(nextEnabled) {
		enabled = Boolean(nextEnabled);
		if (enabled && !lastBakeStats) bake();
		syncMaterialUniforms();
		updateHints();
		return enabled;
	}

	function setAltitudeMultiplier(nextMultiplier) {
		settings.altitudeMultiplier = nextMultiplier;
		if (lastBakeStats || enabled || previewVisible) bake();
		return settings.altitudeMultiplier;
	}

	// World height (in units) at which the baked AO has fully faded out on surfaces.
	// Pure shader-side falloff, so no rebake is needed - just push the uniform.
	function setHeightFadeEnd(nextFadeHeight) {
		settings.heightFadeEnd = Math.max(settings.heightFadeStart + 0.01, nextFadeHeight);
		syncMaterialUniforms();
		return settings.heightFadeEnd;
	}

	// How strongly the baked AO is mixed into the surface shading. Shader-side only,
	// so no rebake - just push the uniform.
	function setIntensity(nextIntensity) {
		settings.intensity = Math.max(0, nextIntensity);
		syncMaterialUniforms();
		return settings.intensity;
	}

	// How strongly surfaces facing the light shed their AO (N.L). 0 = effect off.
	function setLightInfluence(nextInfluence) {
		settings.lightInfluence = Math.max(0, Math.min(1, nextInfluence));
		syncMaterialUniforms();
		return settings.lightInfluence;
	}

	function toggleEnabled() {
		return setEnabled(!enabled);
	}

	function togglePreview() {
		return setPreviewVisible(!previewVisible);
	}

	function handleGenerationReset() {
		lastBakeStats = null;
	}

	function handleGenerationDone() {
		patchSceneMaterials();
		if (enabled || previewVisible) bake();
	}

	function dispose() {
		if (worker) worker.terminate();
		cancelBakeFade();
		worker = null;
		bakeInProgress = false;
		pendingRebake = false;
		pendingBake = null;
		if (previewRoot?.parentNode) previewRoot.parentNode.removeChild(previewRoot);
		previewRoot = null;
		previewCanvas = null;
		if (texture) texture.dispose();
		texture = null;
		for (const material of patchedMaterialList) {
			delete material.userData.staticAOShader;
		}
		patchedMaterialList = [];
		patchedMaterials = new WeakSet();
	}

	updateHints();

	return {
		bake,
		dispose,
		handleGenerationDone,
		handleGenerationReset,
		patchSceneMaterials,
		setAltitudeMultiplier,
		setHeightFadeEnd,
		setIntensity,
		setLightInfluence,
		setEnabled,
		setPreviewVisible,
		setStyle,
		setStyleTint,
		getStyle,
		syncTint,
		getEnabled: () => enabled,
		toggleEnabled,
		togglePreview,
		updateHints
	};
}
