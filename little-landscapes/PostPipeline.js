import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { GTAOPass } from './Libs/GTAOPass.js';
import { sharedAtlasMaterial } from './TileLoader.js';
import { injectWindVertex, windUniforms } from './WindSway.js';

const DEFAULT_GTAO = {
	radius: 1.15,
	distanceExponent: 1,
	thickness: 0.8,
	distanceFallOff: 1,
	scale: 1,
	samples: 12,
	screenSpaceRadius: false
};

const DEFAULT_DENOISE = {
	lumaPhi: 8,
	depthPhi: 2,
	normalPhi: 3,
	radius: 3,
	radiusExponent: 1,
	rings: 2,
	samples: 12
};

// Index 0 is the normal composite (no debug); 1+ show a raw GTAO buffer fullscreen.
const GTAO_DEBUG_VIEWS = [
	{ label: 'off', type: 'gtao', output: GTAOPass.OUTPUT.Off },
	{ label: 'AO', type: 'gtao', output: GTAOPass.OUTPUT.AO },
	{ label: 'Denoise', type: 'gtao', output: GTAOPass.OUTPUT.Denoise },
	{ label: 'Normal', type: 'gtao', output: GTAOPass.OUTPUT.Normal },
	{ label: 'Depth', type: 'gtao', output: GTAOPass.OUTPUT.Depth },
	{ label: 'Topdown', type: 'topDown' },
	{ label: 'Topdown Unlit', type: 'topDownUnlit' }
];

// AO composite looks. The AO is multiplied over the canvas (GPU blend: result =
// factor * dst), so each pixel keeps its own colour. `tint` is the colour shadows
// multiply toward at full occlusion: black = plain darken; a dark cool colour gives
// cooler, painterly shadows while staying multiplicative (no flat homogeneous tint).
export const GTAO_STYLES = [
	{ label: 'Multiply', tint: [0.0, 0.0, 0.0], curve: 1.0, topDownInfluence: 0, editableTint: false },
	{ label: 'Tint + Color', tint: [0.12, 0.16, 0.34], curve: 1.0, topDownInfluence: 0, editableTint: true },
	{ label: 'Ground Color', tint: [0.28, 0.28, 0.28], curve: 1.15, topDownInfluence: 1, editableTint: false }
];

const GTAO_TOP_DOWN_TEXTURE_SIZE = 512;
const TOP_DOWN_DEBUG_EXPOSURE = 1.8;
const TOP_DOWN_DEBUG_CONTRAST = 1.18;
const TOP_DOWN_DEBUG_SATURATION = 1.35;
const VIGNETTE_DITHER_STRENGTH = 1.0 / 255.0;
const VIGNETTE_BLUE_NOISE_SIZE = 64;

export function createPostPipeline({ renderer, scene, getCamera, getVignetteVisible, mapBounds }) {
	const postScene = new THREE.Scene();
	const postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
	const initialCamera = getCamera();
	const rendererSize = renderer.getSize(new THREE.Vector2());
	const vignetteBlueNoiseTexture = new THREE.TextureLoader().load('Textures/Blue-Noise-64x64.png');
	vignetteBlueNoiseTexture.wrapS = THREE.RepeatWrapping;
	vignetteBlueNoiseTexture.wrapT = THREE.RepeatWrapping;
	vignetteBlueNoiseTexture.minFilter = THREE.NearestFilter;
	vignetteBlueNoiseTexture.magFilter = THREE.NearestFilter;
	vignetteBlueNoiseTexture.generateMipmaps = false;
	vignetteBlueNoiseTexture.colorSpace = THREE.NoColorSpace;
	const topDownCenterX = (mapBounds.minX + mapBounds.maxX) * 0.5;
	const topDownCenterZ = (mapBounds.minZ + mapBounds.maxZ) * 0.5;
	const topDownWidth = mapBounds.maxX - mapBounds.minX;
	const topDownDepth = mapBounds.maxZ - mapBounds.minZ;
	const topDownCamera = new THREE.OrthographicCamera(
		-topDownWidth * 0.5,
		topDownWidth * 0.5,
		topDownDepth * 0.5,
		-topDownDepth * 0.5,
		0.1,
		mapBounds.height
	);
	topDownCamera.position.set(topDownCenterX, mapBounds.height * 0.5, topDownCenterZ);
	topDownCamera.up.set(0, 0, 1);
	topDownCamera.lookAt(topDownCenterX, 0, topDownCenterZ);
	topDownCamera.updateProjectionMatrix();
	topDownCamera.updateMatrixWorld();
	const topDownColorTarget = new THREE.WebGLRenderTarget(GTAO_TOP_DOWN_TEXTURE_SIZE, GTAO_TOP_DOWN_TEXTURE_SIZE, { type: THREE.HalfFloatType });
	topDownColorTarget.texture.name = 'GTAO_TopDownColor';
	const topDownUnlitColorTarget = new THREE.WebGLRenderTarget(GTAO_TOP_DOWN_TEXTURE_SIZE, GTAO_TOP_DOWN_TEXTURE_SIZE, { type: THREE.HalfFloatType });
	topDownUnlitColorTarget.texture.name = 'GTAO_TopDownUnlitColor';
	const previousClearColor = new THREE.Color();
	let topDownColorMapDirty = true;
	let topDownUnlitColorMapDirty = true;
	const topDownBasicMaterialCache = new Map();
	// GTAO is driven manually (no EffectComposer): render the solids, multiply the AO
	// map over them, then draw the additive/transparent atmospherics on top. Keeping
	// the atmospherics out of the AO multiply is what stops them washing out the
	// contact shadows (and avoids the AO darkening light shafts).
	const gtaoPass = new GTAOPass(scene, initialCamera, rendererSize.x, rendererSize.y, { resolutionScale: 0.5 });
	// AO strength lives on the composite material (uIntensity); GTAOPass only computes
	// the raw AO map here, so its built-in blend material is unused.
	gtaoPass.updateGtaoMaterial(DEFAULT_GTAO);
	gtaoPass.updatePdMaterial(DEFAULT_DENOISE);
	gtaoPass.setSize(rendererSize.x, rendererSize.y);

	// Alpha-cutout aware normal/depth G-buffer. The stock GTAOPass renders the
	// G-buffer with a plain MeshNormalMaterial override, which ignores alpha test, so
	// alpha-cut foliage is treated as solid quads and gets AO on its transparent
	// corners. Every atlas mesh shares one texture, so a single override material can
	// sample the atlas alpha and discard cut-out texels (the .map is wired in lazily
	// once TileLoader has loaded it). MeshNormalMaterial keeps native instancing/
	// skinning support; we only inject the alpha discard.
	// MeshNormalMaterial provides the uv plumbing (vMapUv, gated by USE_MAP when .map
	// is set) but not a `map` sampler, so we declare our own and sample the atlas alpha.
	const gtaoAlphaTest = { value: 0.5 };
	const gtaoAlphaMap = { value: null };
	const gtaoWindEnabled = { value: 0.0 };
	const gtaoWindBush = { value: 0.0 };
	const gtaoNormalMaterial = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
	gtaoNormalMaterial.blending = THREE.NoBlending;
	gtaoNormalMaterial.onBeforeCompile = (shader) => {
		shader.uniforms.uGtaoAlphaTest = gtaoAlphaTest;
		shader.uniforms.uGtaoAlphaMap = gtaoAlphaMap;
		shader.uniforms.uWindTime = windUniforms.uWindTime;
		shader.uniforms.uWindDir = windUniforms.uWindDir;
		shader.uniforms.uWindParams = windUniforms.uWindParams;
		shader.uniforms.uWindEnabled = gtaoWindEnabled;
		shader.uniforms.uWindBush = gtaoWindBush;
		injectWindVertex(shader, gtaoNormalMaterial);
		shader.fragmentShader = 'uniform float uGtaoAlphaTest;\nuniform sampler2D uGtaoAlphaMap;\n' + shader.fragmentShader.replace(
			'void main() {',
			'void main() {\n\t#ifdef USE_MAP\n\tif ( texture2D( uGtaoAlphaMap, vMapUv ).a < uGtaoAlphaTest ) discard;\n\t#endif'
		);
	};
	gtaoPass.normalMaterial = gtaoNormalMaterial;

	// --- AO composite -------------------------------------------------------------
	// AO is multiplied over the canvas with a GPU blend (CustomBlending: result =
	// factor * dst). The solids are rendered straight to the canvas (correct tone map /
	// colour space / depth, exactly the non-GTAO path) and the AO darkens them in place -
	// no offscreen target, no readback, no colour-space reproduction. `uTint` selects the
	// shadow colour (see GTAO_STYLES); black = plain multiply.
	let aoStyleMode = 2;
	let gtaoDebugView = 0;
	const aoBlendMaterial = new THREE.ShaderMaterial({
		transparent: true,
		depthTest: false,
		depthWrite: false,
		blending: THREE.CustomBlending,
		blendEquation: THREE.AddEquation,
		blendSrc: THREE.DstColorFactor,
		blendDst: THREE.ZeroFactor,
		blendEquationAlpha: THREE.AddEquation,
		blendSrcAlpha: THREE.ZeroFactor,
		blendDstAlpha: THREE.OneFactor,
		uniforms: {
			tAO: { value: null },
			tDepth: { value: null },
			tTopDownColor: { value: topDownUnlitColorTarget.texture },
			uIntensity: { value: 0.72 },
			uCurve: { value: 1.0 },
			uTint: { value: new THREE.Color(0.18, 0.10, 0.32) },
			uTopDownMin: { value: new THREE.Vector2(mapBounds.minX, mapBounds.minZ) },
			uTopDownSize: { value: new THREE.Vector2(topDownWidth, topDownDepth) },
			uTopDownInfluence: { value: 0.75 },
			cameraProjectionMatrixInverse: { value: new THREE.Matrix4() },
			cameraWorldMatrix: { value: new THREE.Matrix4() }
		},
		vertexShader: `
			varying vec2 vUv;
			void main() {
				vUv = uv;
				gl_Position = vec4(position.xy, 0.0, 1.0);
			}
		`,
		fragmentShader: `
			varying vec2 vUv;
			uniform sampler2D tAO;
			uniform sampler2D tDepth;
			uniform sampler2D tTopDownColor;
			uniform float uIntensity;
			uniform float uCurve;
			uniform vec3 uTint;
			uniform vec2 uTopDownMin;
			uniform vec2 uTopDownSize;
			uniform float uTopDownInfluence;
			uniform mat4 cameraProjectionMatrixInverse;
			uniform mat4 cameraWorldMatrix;

			vec3 getWorldPosition(vec2 screenUv, float depth) {
				vec4 clipSpacePosition = vec4(screenUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
				vec4 viewSpacePosition = cameraProjectionMatrixInverse * clipSpacePosition;
				viewSpacePosition.xyz /= viewSpacePosition.w;
				return (cameraWorldMatrix * vec4(viewSpacePosition.xyz, 1.0)).xyz;
			}

			vec3 getTopDownTint(vec2 screenUv) {
				float depth = texture2D(tDepth, screenUv).x;
				vec3 worldPosition = getWorldPosition(screenUv, depth);
				vec2 topDownUv = (worldPosition.xz - uTopDownMin) / uTopDownSize;
				vec3 terrainColor = texture2D(tTopDownColor, clamp(topDownUv, 0.0, 1.0)).rgb;
				vec3 luminanceWeights = vec3(0.299, 0.587, 0.114);
				float styleLuminance = dot(uTint, luminanceWeights);
				float terrainLuminance = max(dot(terrainColor, luminanceWeights), 0.001);
				vec3 terrainTint = clamp(terrainColor * (styleLuminance / terrainLuminance), 0.0, 1.0);
				return mix(uTint, terrainTint, uTopDownInfluence);
			}

			void main() {
				float ao = texture2D(tAO, vUv).r;            // 1 = open, 0 = occluded
				float occ = pow(clamp(1.0 - ao, 0.0, 1.0), uCurve) * uIntensity;
				vec3 tint = getTopDownTint(vUv);
				// factor: white when open, toward uTint when occluded. Multiplies the
				// canvas pixel, so its own colour is preserved and just darkened/tinted.
				vec3 factor = mix(vec3(1.0), tint, occ);
				gl_FragColor = vec4(factor, 1.0);
			}
		`
	});
	const aoBlendQuad = new FullScreenQuad(aoBlendMaterial);
	let gtaoVisible = false;

	const debugTextureMaterial = new THREE.ShaderMaterial({
		depthTest: false,
		depthWrite: false,
		blending: THREE.NoBlending,
		uniforms: {
			tDiffuse: { value: null },
			uExposure: { value: TOP_DOWN_DEBUG_EXPOSURE },
			uContrast: { value: TOP_DOWN_DEBUG_CONTRAST },
			uSaturation: { value: TOP_DOWN_DEBUG_SATURATION }
		},
		vertexShader: `
			varying vec2 vUv;
			void main() {
				vUv = uv;
				gl_Position = vec4(position.xy, 0.0, 1.0);
			}
		`,
		fragmentShader: `
			varying vec2 vUv;
			uniform sampler2D tDiffuse;
			uniform float uExposure;
			uniform float uContrast;
			uniform float uSaturation;

			vec3 linearToSRGB(vec3 color) {
				return mix(1.055 * pow(color, vec3(1.0 / 2.4)) - 0.055, color * 12.92, step(color, vec3(0.0031308)));
			}

			vec3 applyDisplayCurve(vec3 linearColor, float exposure, float contrast, float saturation) {
				vec3 displayColor = linearToSRGB(clamp(linearColor * exposure, 0.0, 1.0));
				float luminance = dot(displayColor, vec3(0.299, 0.587, 0.114));
				displayColor = mix(vec3(luminance), displayColor, saturation);
				return clamp((displayColor - 0.5) * contrast + 0.5, 0.0, 1.0);
			}

			void main() {
				vec2 cell = floor(vUv * vec2(3.0, 2.0));
				vec2 cellUv = fract(vUv * vec2(3.0, 2.0));
				float panel = cell.x + cell.y * 3.0;
				vec3 linearColor = texture2D(tDiffuse, cellUv).rgb;
				vec3 displayColor;

				if (panel < 0.5) {
					displayColor = clamp(linearColor, 0.0, 1.0);
				} else if (panel < 1.5) {
					displayColor = linearToSRGB(clamp(linearColor, 0.0, 1.0));
				} else if (panel < 2.5) {
					displayColor = applyDisplayCurve(linearColor, 1.4, 1.0, 1.0);
				} else if (panel < 3.5) {
					displayColor = applyDisplayCurve(linearColor, uExposure, uContrast, uSaturation);
				} else if (panel < 4.5) {
					displayColor = applyDisplayCurve(linearColor, 2.2, 1.25, 1.45);
				} else {
					displayColor = applyDisplayCurve(linearColor, 3.0, 1.0, 1.0);
				}

				vec2 borderDistance = min(cellUv, 1.0 - cellUv);
				float border = 1.0 - step(0.008, min(borderDistance.x, borderDistance.y));
				displayColor = mix(displayColor, vec3(0.0), border * 0.75);
				gl_FragColor = vec4(displayColor, 1.0);
			}
		`
	});
	const debugTextureQuad = new FullScreenQuad(debugTextureMaterial);

	const postMaterial = new THREE.ShaderMaterial({
		transparent: true,
		depthWrite: false,
		depthTest: false,
		blending: THREE.NormalBlending,
		uniforms: {
			uOpacity: { value: 0.16 },
			uAspect: { value: window.innerWidth / window.innerHeight },
			uDitherStrength: { value: VIGNETTE_DITHER_STRENGTH },
			uBlueNoiseSize: { value: new THREE.Vector2(VIGNETTE_BLUE_NOISE_SIZE, VIGNETTE_BLUE_NOISE_SIZE) },
			tBlueNoise: { value: vignetteBlueNoiseTexture }
		},
		vertexShader: `
			varying vec2 vUv;
			void main() {
				vUv = uv;
				gl_Position = vec4(position.xy, 0.0, 1.0);
			}
		`,
		fragmentShader: `
			varying vec2 vUv;
			uniform float uOpacity;
			uniform float uAspect;
			uniform float uDitherStrength;
			uniform vec2 uBlueNoiseSize;
			uniform sampler2D tBlueNoise;

			void main() {
				vec2 centeredUv = vUv - 0.5;
				centeredUv.x *= uAspect;
				float distanceFromCenter = length(centeredUv);
				float edgeMask = smoothstep(0.28, 0.82, distanceFromCenter);
				float dither = (texture2D(tBlueNoise, gl_FragCoord.xy / uBlueNoiseSize).r - 0.5) * uDitherStrength;
				float alpha = clamp(edgeMask * uOpacity + dither, 0.0, 1.0);
				gl_FragColor = vec4(0.0, 0.0, 0.0, alpha);
			}
		`
	});

	postMaterial.visible = getVignetteVisible();
	postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMaterial));

	function resize() {
		postMaterial.uniforms.uAspect.value = window.innerWidth / window.innerHeight;
		gtaoPass.setSize(window.innerWidth, window.innerHeight);
	}

	function measureImmediately(name, callback) {
		return callback();
	}

	function ensureAtlasBound() {
		// Wire the shared atlas into the G-buffer override once TileLoader has it, so
		// alpha-cut foliage discards its transparent texels instead of occluding.
		if (!gtaoNormalMaterial.map && sharedAtlasMaterial && sharedAtlasMaterial.map) {
			gtaoNormalMaterial.map = sharedAtlasMaterial.map; // enables USE_MAP -> vMapUv
			gtaoNormalMaterial.needsUpdate = true;
			gtaoAlphaMap.value = sharedAtlasMaterial.map;
			gtaoAlphaTest.value = sharedAtlasMaterial.alphaTest ?? 0.5;
		}
	}

	function computeAOMap(activeCamera, measure) {
		gtaoPass.camera = activeCamera;
		ensureAtlasBound();
		ensureGtaoWindCallbacks();
		// Compute the denoised AO map into gtaoPass.gtaoMap without compositing it.
		// The G-buffer skips points/lines and excludeFromGIContribution meshes, so the
		// atmospherics don't generate occlusion. (Off output leaves the screen alone.)
		const previousOutput = gtaoPass.output;
		gtaoPass.output = GTAOPass.OUTPUT.Off;
		measure('gtaoPass', () => gtaoPass.render(renderer, null, null));
		gtaoPass.output = previousOutput;
	}

	// Render a raw GTAO buffer fullscreen to the canvas for validation.
	function renderDebugBuffer(activeCamera) {
		const view = GTAO_DEBUG_VIEWS[gtaoDebugView];
		if (view.type === 'topDown') {
			if (topDownColorMapDirty) bakeTopDownColorMap();
			debugTextureMaterial.uniforms.tDiffuse.value = topDownColorTarget.texture;
			renderer.setRenderTarget(null);
			debugTextureQuad.render(renderer);
			return;
		}
		if (view.type === 'topDownUnlit') {
			if (topDownUnlitColorMapDirty) bakeTopDownUnlitColorMap();
			debugTextureMaterial.uniforms.tDiffuse.value = topDownUnlitColorTarget.texture;
			renderer.setRenderTarget(null);
			debugTextureQuad.render(renderer);
			return;
		}

		gtaoPass.camera = activeCamera;
		ensureAtlasBound();
		ensureGtaoWindCallbacks();
		const previousOutput = gtaoPass.output;
		const previousRenderToScreen = gtaoPass.renderToScreen;
		gtaoPass.output = view.output;
		gtaoPass.renderToScreen = true; // GTAOPass writes the chosen buffer to the canvas
		renderer.setRenderTarget(null);
		gtaoPass.render(renderer, null, null);
		gtaoPass.renderToScreen = previousRenderToScreen;
		gtaoPass.output = previousOutput;
	}

	function hideMatchingObjects(predicate) {
		const changedObjects = [];
		scene.traverse(object => {
			const renderable = object.isMesh || object.isLine || object.isPoints || object.isSprite;
			if (!renderable || !object.visible || !predicate(object)) return;
			object.visible = false;
			changedObjects.push(object);
		});
		return () => {
			for (const object of changedObjects) object.visible = true;
		};
	}

	function ensureGtaoWindCallbacks() {
		scene.traverse(object => {
			if (!object.isMesh || object.userData.gtaoWindUniformCallbackInstalled) return;
			const previousOnBeforeRender = object.onBeforeRender;
			object.onBeforeRender = function(rendererContext, sceneContext, cameraContext, geometry, material, group) {
				previousOnBeforeRender.call(this, rendererContext, sceneContext, cameraContext, geometry, material, group);
				if (material !== gtaoNormalMaterial) return;
				gtaoWindEnabled.value = this.userData.gtaoWindSway ? 1.0 : 0.0;
				gtaoWindBush.value = this.userData.gtaoWindBush ? 1.0 : 0.0;
			};
			object.userData.gtaoWindUniformCallbackInstalled = true;
		});
	}

	function getTopDownBasicMaterial(sourceMaterial) {
		if (topDownBasicMaterialCache.has(sourceMaterial)) return topDownBasicMaterialCache.get(sourceMaterial);
		const basicMaterial = new THREE.MeshBasicMaterial({
			map: sourceMaterial.map || null,
			alphaMap: sourceMaterial.alphaMap || null,
			color: sourceMaterial.color ? sourceMaterial.color.clone() : new THREE.Color(0xffffff),
			vertexColors: sourceMaterial.vertexColors,
			alphaTest: sourceMaterial.alphaTest,
			transparent: sourceMaterial.transparent,
			opacity: sourceMaterial.opacity,
			side: sourceMaterial.side
		});
		basicMaterial.name = `${sourceMaterial.name || 'material'}_topDownBasic`;
		topDownBasicMaterialCache.set(sourceMaterial, basicMaterial);
		return basicMaterial;
	}

	function swapToTopDownBasicMaterials() {
		const changedObjects = [];
		scene.traverse(object => {
			if (!object.isMesh || !object.visible || object.userData.excludeFromGIContribution) return;
			const originalMaterial = object.material;
			if (Array.isArray(originalMaterial)) {
				object.material = originalMaterial.map(getTopDownBasicMaterial);
			} else {
				object.material = getTopDownBasicMaterial(originalMaterial);
			}
			changedObjects.push({ object, originalMaterial });
		});
		return () => {
			for (const entry of changedObjects) entry.object.material = entry.originalMaterial;
		};
	}

	function bakeTopDownColorMap() {
		const restoreExcluded = hideMatchingObjects(object => object.userData.excludeFromGIContribution || object.isLine || object.isPoints || object.isSprite);
		const previousRenderTarget = renderer.getRenderTarget();
		const previousBackground = scene.background;
		const previousFog = scene.fog;
		const previousClearAlpha = renderer.getClearAlpha();
		renderer.getClearColor(previousClearColor);

		scene.background = null;
		scene.fog = null;
		renderer.setRenderTarget(topDownColorTarget);
		renderer.setClearColor(0xffffff, 1);
		renderer.clear();
		renderer.render(scene, topDownCamera);

		renderer.setRenderTarget(previousRenderTarget);
		renderer.setClearColor(previousClearColor, previousClearAlpha);
		scene.fog = previousFog;
		scene.background = previousBackground;
		restoreExcluded();
		topDownColorMapDirty = false;
	}

	function bakeTopDownUnlitColorMap() {
		const restoreExcluded = hideMatchingObjects(object => object.userData.excludeFromGIContribution || object.isLine || object.isPoints || object.isSprite);
		const restoreMaterials = swapToTopDownBasicMaterials();
		const previousRenderTarget = renderer.getRenderTarget();
		const previousBackground = scene.background;
		const previousFog = scene.fog;
		const previousClearAlpha = renderer.getClearAlpha();
		renderer.getClearColor(previousClearColor);

		scene.background = null;
		scene.fog = null;
		renderer.setRenderTarget(topDownUnlitColorTarget);
		renderer.setClearColor(0xffffff, 1);
		renderer.clear();
		renderer.render(scene, topDownCamera);

		renderer.setRenderTarget(previousRenderTarget);
		renderer.setClearColor(previousClearColor, previousClearAlpha);
		scene.fog = previousFog;
		scene.background = previousBackground;
		restoreMaterials();
		restoreExcluded();
		topDownUnlitColorMapDirty = false;
	}

	function render(activeCamera, measure = measureImmediately) {
		if (gtaoVisible && gtaoDebugView > 0) {
			measure('debugBuffer', () => renderDebugBuffer(activeCamera));
		} else if (gtaoVisible) {
			// 1) Solids -> canvas (correct colour + depth, exactly like the non-GTAO path).
			measure('solidsRender', () => {
				const restoreExcluded = hideMatchingObjects(object => object.userData.excludeFromGIContribution);
				renderer.setRenderTarget(null);
				renderer.render(scene, activeCamera);
				restoreExcluded();
			});

			// 2) AO map from the solids.
			measure('computeAOMap', () => computeAOMap(activeCamera, measure));

			// 3) Multiply the AO over the canvas (GPU blend), darkening each pixel in place.
			//    depthTest off keeps the solid depth, so the atmospherics still occlude.
			const previousAutoClear = renderer.autoClear;
			renderer.autoClear = false;
			try {
				measure('aoComposite', () => {
					if (topDownUnlitColorMapDirty) measure('bakeTopDownUnlitColorMap', bakeTopDownUnlitColorMap);
					aoBlendMaterial.uniforms.tAO.value = gtaoPass.gtaoMap;
					aoBlendMaterial.uniforms.tTopDownColor.value = topDownUnlitColorTarget.texture;
					aoBlendMaterial.uniforms.tDepth.value = gtaoPass.depthTexture;
					aoBlendMaterial.uniforms.cameraProjectionMatrixInverse.value.copy(activeCamera.projectionMatrixInverse);
					aoBlendMaterial.uniforms.cameraWorldMatrix.value.copy(activeCamera.matrixWorld);
					renderer.setRenderTarget(null);
					aoBlendQuad.render(renderer);
				});

				// 4) Atmospherics last, over the AO'd image, occluded by the solid depth.
				measure('atmospherics', () => {
					const previousBackground = scene.background;
					const restoreSolids = hideMatchingObjects(object => !object.userData.excludeFromGIContribution);
					scene.background = null;
					renderer.render(scene, activeCamera);
					scene.background = previousBackground;
					restoreSolids();
				});
			} finally {
				renderer.autoClear = previousAutoClear;
			}
		} else {
			measure('sceneRender', () => renderer.render(scene, activeCamera));
		}
		if (!getVignetteVisible()) return;

		measure('vignette', () => {
			const previousAutoClear = renderer.autoClear;
			renderer.autoClear = false;
			renderer.clearDepth();
			renderer.render(postScene, postCamera);
			renderer.autoClear = previousAutoClear;
		});
	}

	function setVisible(visible) {
		postMaterial.visible = visible;
	}

	function setGTAOVisible(visible) {
		gtaoVisible = Boolean(visible);
	}

	function getGTAOVisible() {
		return gtaoVisible;
	}

	function markTopDownColorMapDirty() {
		topDownColorMapDirty = true;
		topDownUnlitColorMapDirty = true;
	}

	function setGTAOStyle(mode) {
		aoStyleMode = Math.max(0, Math.min(GTAO_STYLES.length - 1, mode | 0));
		const style = GTAO_STYLES[aoStyleMode];
		aoBlendMaterial.uniforms.uTint.value.setRGB(style.tint[0], style.tint[1], style.tint[2]);
		aoBlendMaterial.uniforms.uCurve.value = style.curve;
		aoBlendMaterial.uniforms.uTopDownInfluence.value = style.topDownInfluence;
	}

	function setGTAOStyleTint(mode, tint) {
		const style = GTAO_STYLES[Math.max(0, Math.min(GTAO_STYLES.length - 1, mode | 0))];
		style.tint = tint;
		if (style === GTAO_STYLES[aoStyleMode]) {
			aoBlendMaterial.uniforms.uTint.value.setRGB(tint[0], tint[1], tint[2]);
		}
	}

	function getGTAOStyle() {
		return aoStyleMode;
	}

	function cycleGTAODebugView() {
		gtaoDebugView = (gtaoDebugView + 1) % GTAO_DEBUG_VIEWS.length;
		return GTAO_DEBUG_VIEWS[gtaoDebugView].label;
	}

	function getGTAODebugViewLabel() {
		return GTAO_DEBUG_VIEWS[gtaoDebugView].label;
	}

	// --- Shared AO tint, consumed by the heightmap-AO forward shader -----------------
	// The top-down unlit colour map and the active style's tint/influence are exposed so
	// the static heightmap AO can tint its shadows toward the ground colour exactly like
	// the GTAO composite, driven by the same 3-way style control.
	function ensureTopDownColorMap() {
		if (topDownUnlitColorMapDirty) bakeTopDownUnlitColorMap();
	}

	function getTopDownUnlitColorTexture() {
		return topDownUnlitColorTarget.texture;
	}

	function getTopDownMin() {
		return aoBlendMaterial.uniforms.uTopDownMin.value;
	}

	function getTopDownSize() {
		return aoBlendMaterial.uniforms.uTopDownSize.value;
	}

	function getActiveTint() {
		return aoBlendMaterial.uniforms.uTint.value;
	}

	function getActiveTopDownInfluence() {
		return aoBlendMaterial.uniforms.uTopDownInfluence.value;
	}

	setGTAOStyle(aoStyleMode); // apply the default look's tint/curve

	return {
		resize,
		render,
		setVisible,
		setGTAOVisible,
		getGTAOVisible,
		markTopDownColorMapDirty,
		setGTAOStyle,
		setGTAOStyleTint,
		getGTAOStyle,
		cycleGTAODebugView,
		getGTAODebugViewLabel,
		ensureTopDownColorMap,
		getTopDownUnlitColorTexture,
		getTopDownMin,
		getTopDownSize,
		getActiveTint,
		getActiveTopDownInfluence
	};
}
