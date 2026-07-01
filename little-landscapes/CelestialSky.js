import * as THREE from 'three';
import { CELESTIAL_RADIUS } from './CelestialSettings.js';

const STAR_COUNT = 610;
const ANCHOR_STAR_COUNT = 14;
const CLUSTER_COUNT = 2;
const STAR_DOME_RADIUS = 54;
const STAR_DOME_Y_OFFSET = -20;
const COMET_ORBIT_RADIUS_X = 38;
const COMET_ORBIT_RADIUS_Z = 31;
const COMET_ORBIT_HEIGHT = 12;
const COMET_CYCLE_SECONDS = 86;
const TRAIL_PARTICLE_COUNT = 150;
const CLOSE_FRAGMENT_PARTICLE_COUNT = 90;
const TRAIL_SPAWN_INTERVAL = 5 / 60;
const TRAIL_OPACITY_SCALE = 0.26;
const CLOSE_FRAGMENT_OPACITY_SCALE = 0.34;
const HORIZON_FADE_DISTANCE = 5;
const STAR_DOME_TRAVEL_DROP = 18;
const STAR_DOME_ROTATION_TRAVEL = THREE.MathUtils.degToRad(24);
// How far below the horizon (in world Y) the sun disc stays partly visible before fading out.
const SUN_BELOW_HORIZON_DROP = CELESTIAL_RADIUS * Math.sin(THREE.MathUtils.degToRad(10));
const MOON_BELOW_HORIZON_DROP = CELESTIAL_RADIUS * Math.sin(THREE.MathUtils.degToRad(14));
export const DEFAULT_SUN_GLOW_INTENSITY_PERCENT = 100;
export const DEFAULT_SUN_STREAKS_INTENSITY_PERCENT = 100;
export const DEFAULT_SUN_GLOW_COLOR = '#ffc77a';
export const DEFAULT_SUN_STREAKS_COLOR = '#ffd5a8';

const starVertex = /* glsl */ `
attribute vec3 color;
attribute float starScale;
attribute float twinklePhase;
attribute float twinkleSpeed;
attribute float twinkleStrength;
varying vec3 vColor;
varying float vTwinkle;
varying float vHorizonFade;
uniform float uTime;
uniform float uSize;
uniform float uOpacity;
uniform float uHorizonY;
uniform float uHorizonFadeDistance;

void main(){
	vColor = color;
	vec4 worldPosition = modelMatrix * vec4(position, 1.0);
	vHorizonFade = smoothstep(uHorizonY, uHorizonY + uHorizonFadeDistance, worldPosition.y);
	vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
	float pulseA = sin(uTime * twinkleSpeed + twinklePhase) * 0.5 + 0.5;
	float pulseB = sin(uTime * (twinkleSpeed * 0.37) + twinklePhase * 1.73) * 0.5 + 0.5;
	vTwinkle = uOpacity * mix(1.0, 0.38 + pulseA * 0.72 + pulseB * 0.28, twinkleStrength);
	gl_PointSize = max(1.2, uSize * starScale * (180.0 / max(1.0, -mvPosition.z)));
	gl_Position = projectionMatrix * mvPosition;
}
`;

const starFragment = /* glsl */ `
varying vec3 vColor;
varying float vTwinkle;
varying float vHorizonFade;
void main(){
	vec2 centered = gl_PointCoord - 0.5;
	float distanceToCenter = length(centered);
	float alpha = smoothstep(0.5, 0.12, distanceToCenter) * vTwinkle * vHorizonFade;
	gl_FragColor = vec4(vColor * vTwinkle, alpha);
}
`;

const cometTailVertex = /* glsl */ `
varying vec2 vUv;
void main(){
	vUv = uv;
	gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const cometTailFragment = /* glsl */ `
varying vec2 vUv;
uniform float uTime;
uniform float uOpacity;
void main(){
	float along = vUv.x;
	float side = abs(vUv.y - 0.5) * 2.0;
	float filament = sin(along * 38.0 + uTime * 0.28) * 0.5 + 0.5;
	filament += sin(along * 19.0 - uTime * 0.18 + side * 4.0) * 0.28;
	float core = exp(-side * side * 5.5);
	float plume = smoothstep(1.0, 0.12, side);
	float headFade = smoothstep(0.0, 0.08, along);
	float lengthFade = pow(1.0 - along, 1.35);
	float alpha = (core * 0.2 + plume * 0.12 + filament * 0.035) * headFade * lengthFade * uOpacity;
	vec3 color = mix(vec3(0.22, 0.48, 0.72), vec3(0.82, 0.94, 1.0), core);
	gl_FragColor = vec4(color, alpha);
}
`;

const cometTrailVertex = /* glsl */ `
attribute float particleAlpha;
attribute float particleSize;
varying float vAlpha;
uniform float uOpacity;
void main(){
	vAlpha = particleAlpha * uOpacity;
	vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
	gl_PointSize = max(1.0, particleSize * (150.0 / max(1.0, -mvPosition.z)));
	gl_Position = projectionMatrix * mvPosition;
}
`;

const cometTrailFragment = /* glsl */ `
varying float vAlpha;
void main(){
	vec2 centered = gl_PointCoord - 0.5;
	float distanceToCenter = length(centered);
	float alpha = smoothstep(0.5, 0.12, distanceToCenter) * vAlpha;
	vec3 color = mix(vec3(0.42, 0.68, 0.86), vec3(0.9, 0.97, 1.0), smoothstep(0.34, 0.0, distanceToCenter));
	gl_FragColor = vec4(color, alpha);
}
`;

const starRotationAxis = new THREE.Vector3(0.68, 0.42, 0.18).normalize();
const cometPosition = new THREE.Vector3();
const previousCometPosition = new THREE.Vector3();
const cometTangent = new THREE.Vector3();
const cometForwardAxis = new THREE.Vector3(1, 0, 0);
const sunDirection = new THREE.Vector3();
const moonDirection = new THREE.Vector3();

export function createCelestialSky({ scene, center, moonTexture, sunStreaksTexture, directionalLight }) {
	const root = new THREE.Group();
	root.name = 'CelestialSky';
	root.userData.excludeFromGIContribution = true;
	scene.add(root);

	const stars = createStars(center);
	const comet = createComet(center);
	const sun = createSun({ center, sunStreaksTexture });
	const moon = createMoon({ center, moonTexture });
	root.add(stars, comet.group, comet.trail, comet.closeFragments, sun.group, moon);

	let starsVisible = true;
	let cometVisible = true;
	let nightOpacity = 0;
	let starOpacity = 0;
	let sunGlowIntensity = DEFAULT_SUN_GLOW_INTENSITY_PERCENT / 100;
	let sunStreaksIntensity = DEFAULT_SUN_STREAKS_INTENSITY_PERCENT / 100;
	let sunHorizonFade = 0;
	let sunPulseGlowMultiplier = 1;

	function applyTimeOfDay(timeOfDay, nightWeight, starTransitionProgress, sunDir, moonDir) {
		nightOpacity = nightWeight;
		starOpacity = starTransitionProgress;
		const skyTurn = THREE.MathUtils.lerp(-STAR_DOME_ROTATION_TRAVEL, 0, starTransitionProgress);
		stars.position.y = center.y + STAR_DOME_Y_OFFSET + THREE.MathUtils.lerp(-STAR_DOME_TRAVEL_DROP, 0, starTransitionProgress);
		stars.quaternion.setFromAxisAngle(starRotationAxis, skyTurn);
		stars.material.uniforms.uOpacity.value = starsVisible ? starOpacity * 0.82 : 0;

		// Sun follows its own celestial arc (passed in), so it keeps descending and sets below
		// the horizon at dusk instead of snapping to wherever the directional light points.
		sun.group.position.copy(center).addScaledVector(sunDir, CELESTIAL_RADIUS);
		// Full above the horizon, fading out across the ~10 deg band just below it.
		sunHorizonFade = THREE.MathUtils.smoothstep(sun.group.position.y, center.y - SUN_BELOW_HORIZON_DROP, center.y);
		updateSunOpacity();

		moon.position.copy(center).addScaledVector(moonDir, CELESTIAL_RADIUS);
		const moonHorizonFade = THREE.MathUtils.smoothstep(moon.position.y, center.y - MOON_BELOW_HORIZON_DROP, center.y);
		const moonDayVisibility = THREE.MathUtils.lerp(0.48, 1.0, nightWeight);
		moon.material.opacity = 0.9 * moonDayVisibility * moonHorizonFade;
		moon.visible = moon.material.opacity > 0.01;

		comet.group.visible = cometVisible && nightWeight > 0.03;
		comet.trail.visible = cometVisible && nightWeight > 0.03;
		comet.closeFragments.visible = cometVisible && nightWeight > 0.03;
		setCometOpacity(comet, nightWeight);
	}

	function update(dt, time) {
		stars.material.uniforms.uTime.value = time;
		sunPulseGlowMultiplier = 0.72 + (Math.sin(time * 1.15) * 0.5 + 0.5) * 0.28;
		updateSunOpacity();
		if (cometVisible && nightOpacity > 0.03) updateComet(comet, dt, time, center);
	}

	function setStarsVisible(visible) {
		starsVisible = Boolean(visible);
		stars.visible = starsVisible;
		stars.material.uniforms.uOpacity.value = starsVisible ? starOpacity * 0.82 : 0;
		return starsVisible;
	}

	function setCometVisible(visible) {
		cometVisible = Boolean(visible);
		comet.group.visible = cometVisible && nightOpacity > 0.03;
		comet.trail.visible = cometVisible && nightOpacity > 0.03;
		comet.closeFragments.visible = cometVisible && nightOpacity > 0.03;
		return cometVisible;
	}

	function setSunGlowIntensityPercent(percent) {
		sunGlowIntensity = percent / 100;
		updateSunOpacity();
		return sunGlowIntensity;
	}

	function setSunStreaksIntensityPercent(percent) {
		sunStreaksIntensity = percent / 100;
		updateSunOpacity();
		return sunStreaksIntensity;
	}

	function setSunGlowColor(color) {
		sun.glow.material.color.set(color);
		sun.pulseGlow.material.color.set(color);
		return color;
	}

	function setSunStreaksColor(color) {
		sun.streaks.material.color.set(color);
		return color;
	}

	return {
		applyTimeOfDay,
		update,
		setStarsVisible,
		setCometVisible,
		setSunGlowIntensityPercent,
		setSunStreaksIntensityPercent,
		setSunGlowColor,
		setSunStreaksColor,
		getStarsVisible: () => starsVisible,
		getCometVisible: () => cometVisible
	};

	function updateSunOpacity() {
		sun.disc.material.opacity = 0.94 * sunHorizonFade;
		sun.glow.material.opacity = 0.46 * sunGlowIntensity * sunHorizonFade;
		sun.pulseGlow.material.opacity = 0.1 * sunGlowIntensity * sunPulseGlowMultiplier * sunHorizonFade;
		sun.streaks.material.opacity = 0.38 * sunStreaksIntensity * sunHorizonFade;
		sun.group.visible = sunHorizonFade > 0.01;
	}
}

function createStars(center) {
	const random = mulberry32(104);
	const geometry = new THREE.BufferGeometry();
	const positions = [];
	const colors = [];
	const starScales = [];
	const twinklePhases = [];
	const twinkleSpeeds = [];
	const twinkleStrengths = [];
	const color = new THREE.Color();

	function addStar(direction, brightness, scale, twinkleChance) {
		positions.push(
			direction.x * STAR_DOME_RADIUS,
			direction.y * STAR_DOME_RADIUS,
			direction.z * STAR_DOME_RADIUS
		);
		const warmth = random();
		color.setRGB(
			brightness * (0.72 + random() * 0.3),
			brightness * (0.78 + warmth * 0.2),
			brightness * (0.92 + random() * 0.12)
		);
		colors.push(color.r, color.g, color.b);
		starScales.push(scale);
		twinklePhases.push(random() * Math.PI * 2);
		twinkleSpeeds.push(0.35 + random() * 0.85);
		twinkleStrengths.push(random() < twinkleChance ? 0.35 + Math.pow(random(), 2) * 0.65 : 0);
	}

	let accepted = 0;
	let attempts = 0;
	while (accepted < STAR_COUNT && attempts < 6000) {
		attempts++;
		const direction = randomSkyDirection(random);
		if (random() > starDensityAt(direction) * 0.86 + 0.05) continue;
		addStar(direction, 0.36 + random() * 0.36, 0.56 + Math.pow(random(), 2.2) * 0.48, 0.2);
		accepted++;
	}

	for (let i = 0; i < ANCHOR_STAR_COUNT; i++) {
		addStar(randomSkyDirection(random), 0.82 + random() * 0.22, 0.82 + Math.pow(random(), 2) * 0.72, 0.45);
	}

	for (let cluster = 0; cluster < CLUSTER_COUNT; cluster++) {
		const centerDirection = randomSkyDirection(random);
		const tangentA = new THREE.Vector3(-centerDirection.z, 0, centerDirection.x).normalize();
		const tangentB = new THREE.Vector3().crossVectors(centerDirection, tangentA).normalize();
		const clusterStars = 8 + Math.floor(random() * 9);
		for (let i = 0; i < clusterStars; i++) {
			const falloff = Math.pow(random(), 1.8) * 0.05;
			const angle = random() * Math.PI * 2;
			const direction = centerDirection.clone()
				.addScaledVector(tangentA, Math.cos(angle) * falloff)
				.addScaledVector(tangentB, Math.sin(angle) * falloff * 0.65)
				.normalize();
			addStar(direction, 0.54 + random() * 0.3, 0.62 + random() * 0.46, 0.22);
		}
	}

	geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
	geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
	geometry.setAttribute('starScale', new THREE.Float32BufferAttribute(starScales, 1));
	geometry.setAttribute('twinklePhase', new THREE.Float32BufferAttribute(twinklePhases, 1));
	geometry.setAttribute('twinkleSpeed', new THREE.Float32BufferAttribute(twinkleSpeeds, 1));
	geometry.setAttribute('twinkleStrength', new THREE.Float32BufferAttribute(twinkleStrengths, 1));
	const points = new THREE.Points(
		geometry,
		new THREE.ShaderMaterial({
			vertexShader: starVertex,
			fragmentShader: starFragment,
			uniforms: {
				uTime: { value: 0 },
				uSize: { value: 2.58 },
				uOpacity: { value: 0 },
				uHorizonY: { value: center.y },
				uHorizonFadeDistance: { value: HORIZON_FADE_DISTANCE }
			},
			transparent: true,
			depthWrite: false,
			depthTest: false,
			blending: THREE.AdditiveBlending
		})
	);
	points.name = 'CelestialStars';
	points.position.copy(center).add(new THREE.Vector3(0, STAR_DOME_Y_OFFSET, 0));
	points.renderOrder = -120;
	points.frustumCulled = false;
	return points;
}

function createMoon({ center, moonTexture }) {
	moonTexture.colorSpace = THREE.SRGBColorSpace;
	const moon = new THREE.Sprite(new THREE.SpriteMaterial({
		map: moonTexture,
		color: 0xd9e6ff,
		transparent: true,
		opacity: 0,
		depthWrite: false,
		depthTest: true
	}));
	moon.name = 'CelestialMoon';
	moon.position.copy(center).add(new THREE.Vector3(0, 50, -60));
	moon.scale.set(2.8, 2.8, 1);
	moon.renderOrder = -110;
	moon.userData.excludeFromGIContribution = true;
	moon.visible = false;
	return moon;
}

function createSun({ center, sunStreaksTexture }) {
	sunStreaksTexture.colorSpace = THREE.SRGBColorSpace;

	const group = new THREE.Group();
	group.name = 'CelestialSun';
	group.position.copy(center).add(new THREE.Vector3(0, 20, -32));
	group.renderOrder = -112;
	group.userData.excludeFromGIContribution = true;
	group.visible = false;

	const glow = new THREE.Sprite(new THREE.SpriteMaterial({
		map: createSunGlowTexture(),
		color: DEFAULT_SUN_GLOW_COLOR,
		transparent: true,
		opacity: 0,
		blending: THREE.AdditiveBlending,
		depthWrite: false,
		depthTest: true
	}));
	glow.name = 'CelestialSunGlow';
	glow.scale.set(20, 20, 1);
	glow.renderOrder = -113;
	glow.userData.excludeFromGIContribution = true;

	const pulseGlow = new THREE.Sprite(new THREE.SpriteMaterial({
		map: createSunGlowTexture(),
		color: DEFAULT_SUN_GLOW_COLOR,
		transparent: true,
		opacity: 0,
		blending: THREE.AdditiveBlending,
		depthWrite: false,
		depthTest: true,
		rotation: Math.PI * 0.12
	}));
	pulseGlow.name = 'CelestialSunPulseGlow';
	pulseGlow.scale.set(23, 17, 1);
	pulseGlow.renderOrder = -114;
	pulseGlow.userData.excludeFromGIContribution = true;

	const streaks = new THREE.Sprite(new THREE.SpriteMaterial({
		map: sunStreaksTexture,
		color: DEFAULT_SUN_STREAKS_COLOR,
		transparent: true,
		opacity: 0,
		blending: THREE.AdditiveBlending,
		depthWrite: false,
		depthTest: false
	}));
	streaks.name = 'CelestialSunStreaks';
	streaks.scale.set(38, 38, 1);
	streaks.renderOrder = 1200;
	streaks.userData.excludeFromGIContribution = true;

	const disc = new THREE.Sprite(new THREE.SpriteMaterial({
		map: createSunDiscTexture(),
		color: 0xfff0b0,
		transparent: true,
		opacity: 0,
		depthWrite: false,
		depthTest: true
	}));
	disc.name = 'CelestialSunDisc';
	disc.scale.set(5.6, 5.6, 1);
	disc.renderOrder = -112;
	disc.userData.excludeFromGIContribution = true;

	group.add(streaks, pulseGlow, glow, disc);
	return { group, streaks, pulseGlow, glow, disc };
}

function createComet(center) {
	const group = new THREE.Group();
	group.name = 'CelestialComet';
	group.renderOrder = -105;
	group.frustumCulled = false;
	group.userData.excludeFromGIContribution = true;

	const headTexture = createRadialTexture();
	const coma = new THREE.Sprite(new THREE.SpriteMaterial({
		map: headTexture,
		color: 0x90d7ff,
		transparent: true,
		opacity: 0.28,
		blending: THREE.AdditiveBlending,
		depthWrite: false,
		depthTest: false
	}));
	coma.scale.set(2.3, 2.3, 1);

	const head = new THREE.Sprite(new THREE.SpriteMaterial({
		map: headTexture,
		color: 0xffffff,
		transparent: true,
		opacity: 0.95,
		blending: THREE.AdditiveBlending,
		depthWrite: false,
		depthTest: false
	}));
	head.scale.set(0.85, 0.85, 1);

	const tail = new THREE.Mesh(createTailGeometry(), new THREE.ShaderMaterial({
		vertexShader: cometTailVertex,
		fragmentShader: cometTailFragment,
		uniforms: {
			uTime: { value: 0 },
			uOpacity: { value: 0 }
		},
		transparent: true,
		depthWrite: false,
		depthTest: false,
		blending: THREE.AdditiveBlending,
		side: THREE.DoubleSide
	}));
	tail.userData.excludeFromGIContribution = true;

	const trail = createFragmentTrail({
		name: 'CelestialCometTrail',
		count: TRAIL_PARTICLE_COUNT,
		randomSeed: 8921,
		opacityScale: TRAIL_OPACITY_SCALE,
		spawnMin: 1,
		spawnMax: 2,
		sideSpread: 1.2,
		backMin: 0.35,
		backMax: 1.65,
		verticalSpread: 0.45,
		velocityMin: 0.45,
		velocityMax: 1.3,
		inheritedVelocity: 0,
		sideVelocity: 0.45,
		verticalVelocity: 0.18,
		sizeMin: 0.95,
		sizeMax: 2.1,
		gravity: 0.05,
		velocityDamping: 0
	});
	const closeFragments = createFragmentTrail({
		name: 'CelestialCometCloseFragments',
		count: CLOSE_FRAGMENT_PARTICLE_COUNT,
		randomSeed: 4883,
		opacityScale: CLOSE_FRAGMENT_OPACITY_SCALE,
		spawnMin: 2,
		spawnMax: 4,
		sideSpread: 0.7,
		backMin: 0.12,
		backMax: 0.72,
		verticalSpread: 0.26,
		velocityMin: 0.04,
		velocityMax: 0.14,
		inheritedVelocity: 0.92,
		sideVelocity: 0.08,
		verticalVelocity: 0.035,
		sizeMin: 0.75,
		sizeMax: 1.65,
		gravity: 0.02,
		velocityDamping: 2.2
	});
	group.add(tail, coma, head);
	group.position.copy(center);
	group.visible = false;
	return { group, tail, trail, closeFragments, coma, head };
}

function updateComet(comet, dt, time, center) {
	const progress = (time / COMET_CYCLE_SECONDS + 0.18) % 1;
	cometPositionAt(progress, center, cometPosition);
	cometPositionAt((progress - 0.004 + 1) % 1, center, previousCometPosition);
	cometTangent.copy(cometPosition).sub(previousCometPosition);
	comet.group.position.copy(cometPosition);
	comet.group.quaternion.setFromUnitVectors(cometForwardAxis, cometTangent.normalize());
	comet.tail.material.uniforms.uTime.value = time;
	comet.trail.userData.trailState.spawnAccumulator += dt;
	comet.closeFragments.userData.trailState.spawnAccumulator += dt;
	updateTrailParticles(comet.trail, dt);
	updateTrailParticles(comet.closeFragments, dt);
	if (comet.trail.userData.trailState.spawnAccumulator >= TRAIL_SPAWN_INTERVAL) {
		comet.trail.userData.trailState.spawnAccumulator %= TRAIL_SPAWN_INTERVAL;
		spawnTrailParticles(comet.trail, cometPosition, cometTangent);
	}
	if (comet.closeFragments.userData.trailState.spawnAccumulator >= TRAIL_SPAWN_INTERVAL) {
		comet.closeFragments.userData.trailState.spawnAccumulator %= TRAIL_SPAWN_INTERVAL;
		spawnTrailParticles(comet.closeFragments, cometPosition, cometTangent);
	}
}

function setCometOpacity(comet, opacity) {
	comet.tail.material.uniforms.uOpacity.value = opacity;
	comet.trail.material.uniforms.uOpacity.value = opacity;
	comet.closeFragments.material.uniforms.uOpacity.value = opacity;
	comet.coma.material.opacity = opacity * 0.28;
	comet.head.material.opacity = opacity * 0.95;
}

function cometPositionAt(progress, center, target) {
	const angle = progress * Math.PI * 2;
	target.set(
		center.x + Math.cos(angle) * COMET_ORBIT_RADIUS_X,
		center.y + COMET_ORBIT_HEIGHT + Math.sin(angle * 2) * 4,
		center.z + Math.sin(angle) * COMET_ORBIT_RADIUS_Z
	);
	return target;
}

function createTailGeometry(length = 10, width = 2.3, segments = 18) {
	const positions = [];
	const uvs = [];
	const indices = [];
	for (let i = 0; i <= segments; i++) {
		const t = i / segments;
		const x = -length * t;
		const halfWidth = width * (0.1 + Math.sin(t * Math.PI) * 0.35 + t * 0.42);
		positions.push(x, -halfWidth, 0, x, halfWidth, 0);
		uvs.push(t, 0, t, 1);
	}
	for (let i = 0; i < segments; i++) {
		const index = i * 2;
		indices.push(index, index + 2, index + 1, index + 1, index + 2, index + 3);
	}
	const geometry = new THREE.BufferGeometry();
	geometry.setIndex(indices);
	geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
	geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
	return geometry;
}

function createFragmentTrail(settings) {
	const positions = new Float32Array(settings.count * 3);
	const alphas = new Float32Array(settings.count);
	const sizes = new Float32Array(settings.count);
	const velocities = new Float32Array(settings.count * 3);
	const ages = new Float32Array(settings.count);
	const lifetimes = new Float32Array(settings.count);
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
	geometry.setAttribute('particleAlpha', new THREE.BufferAttribute(alphas, 1).setUsage(THREE.DynamicDrawUsage));
	geometry.setAttribute('particleSize', new THREE.BufferAttribute(sizes, 1).setUsage(THREE.DynamicDrawUsage));
	const trail = new THREE.Points(geometry, new THREE.ShaderMaterial({
		vertexShader: cometTrailVertex,
		fragmentShader: cometTrailFragment,
		uniforms: { uOpacity: { value: 0 } },
		transparent: true,
		depthWrite: false,
		depthTest: false,
		blending: THREE.AdditiveBlending
	}));
	trail.name = settings.name;
	trail.renderOrder = -106;
	trail.frustumCulled = false;
	trail.userData.excludeFromGIContribution = true;
	trail.userData.trailState = {
		settings,
		positions,
		alphas,
		sizes,
		velocities,
		ages,
		lifetimes,
		cursor: 0,
		spawnAccumulator: 0,
		random: mulberry32(settings.randomSeed)
	};
	return trail;
}

function spawnTrailParticles(trail, position, tangent) {
	const state = trail.userData.trailState;
	const settings = state.settings;
	const random = state.random;
	const direction = tangent.clone().normalize();
	const backwards = direction.clone().multiplyScalar(-1);
	const perpendicular = new THREE.Vector3(-direction.z, 0, direction.x).normalize();
	const spawnCount = settings.spawnMin + Math.floor(random() * (settings.spawnMax - settings.spawnMin + 1));
	for (let i = 0; i < spawnCount; i++) {
		const index = state.cursor;
		const positionIndex = index * 3;
		const spread = Math.pow(random(), 0.7);
		const side = (random() - 0.5) * settings.sideSpread * spread;
		const back = settings.backMin + random() * (settings.backMax - settings.backMin);
		state.positions[positionIndex] = position.x + backwards.x * back + perpendicular.x * side;
		state.positions[positionIndex + 1] = position.y + backwards.y * back + (random() - 0.5) * settings.verticalSpread;
		state.positions[positionIndex + 2] = position.z + backwards.z * back + perpendicular.z * side;
		const speed = settings.velocityMin + random() * (settings.velocityMax - settings.velocityMin);
		state.velocities[positionIndex] = direction.x * settings.inheritedVelocity + backwards.x * speed + perpendicular.x * (random() - 0.5) * settings.sideVelocity;
		state.velocities[positionIndex + 1] = direction.y * settings.inheritedVelocity + backwards.y * speed + (random() - 0.5) * settings.verticalVelocity;
		state.velocities[positionIndex + 2] = direction.z * settings.inheritedVelocity + backwards.z * speed + perpendicular.z * (random() - 0.5) * settings.sideVelocity;
		state.ages[index] = 0;
		state.lifetimes[index] = 2.4 + random() * 2.0;
		state.sizes[index] = settings.sizeMin + random() * (settings.sizeMax - settings.sizeMin);
		state.alphas[index] = 0.41;
		state.cursor = (state.cursor + 1) % settings.count;
	}
	trail.geometry.attributes.position.needsUpdate = true;
	trail.geometry.attributes.particleAlpha.needsUpdate = true;
	trail.geometry.attributes.particleSize.needsUpdate = true;
}

function updateTrailParticles(trail, dt) {
	const state = trail.userData.trailState;
	const settings = state.settings;
	const velocityScale = settings.velocityDamping > 0 ? Math.exp(-settings.velocityDamping * dt) : 1;
	for (let i = 0; i < settings.count; i++) {
		if (state.alphas[i] <= 0 && state.ages[i] <= 0) continue;
		state.ages[i] += dt;
		const lifeProgress = state.ages[i] / state.lifetimes[i];
		const positionIndex = i * 3;
		if (lifeProgress >= 1) {
			state.alphas[i] = 0;
			state.ages[i] = 0;
			continue;
		}
		state.positions[positionIndex] += state.velocities[positionIndex] * dt;
		state.positions[positionIndex + 1] += state.velocities[positionIndex + 1] * dt;
		state.positions[positionIndex + 2] += state.velocities[positionIndex + 2] * dt;
		state.velocities[positionIndex] *= velocityScale;
		state.velocities[positionIndex + 1] = state.velocities[positionIndex + 1] * velocityScale - settings.gravity * dt;
		state.velocities[positionIndex + 2] *= velocityScale;
		state.alphas[i] = Math.pow(1 - lifeProgress, 1.7) * settings.opacityScale;
	}
	trail.geometry.attributes.position.needsUpdate = true;
	trail.geometry.attributes.particleAlpha.needsUpdate = true;
}

function createRadialTexture() {
	const canvas = document.createElement('canvas');
	canvas.width = 128;
	canvas.height = 128;
	const context = canvas.getContext('2d');
	const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
	gradient.addColorStop(0, 'rgba(255,255,255,1)');
	gradient.addColorStop(0.16, 'rgba(206,235,255,0.95)');
	gradient.addColorStop(0.42, 'rgba(100,180,235,0.28)');
	gradient.addColorStop(1, 'rgba(70,140,220,0)');
	context.fillStyle = gradient;
	context.fillRect(0, 0, canvas.width, canvas.height);
	const texture = new THREE.CanvasTexture(canvas);
	texture.colorSpace = THREE.SRGBColorSpace;
	return texture;
}

function createSunGlowTexture() {
	const canvas = document.createElement('canvas');
	canvas.width = 128;
	canvas.height = 128;
	const context = canvas.getContext('2d');
	const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
	gradient.addColorStop(0, 'rgba(255,255,255,1)');
	gradient.addColorStop(0.28, 'rgba(255,236,164,0.95)');
	gradient.addColorStop(0.58, 'rgba(255,164,86,0.2)');
	gradient.addColorStop(1, 'rgba(255,132,64,0)');
	context.fillStyle = gradient;
	context.fillRect(0, 0, canvas.width, canvas.height);
	const texture = new THREE.CanvasTexture(canvas);
	texture.colorSpace = THREE.SRGBColorSpace;
	return texture;
}

function createSunDiscTexture() {
	const canvas = document.createElement('canvas');
	canvas.width = 128;
	canvas.height = 128;
	const context = canvas.getContext('2d');
	context.clearRect(0, 0, canvas.width, canvas.height);
	context.fillStyle = 'rgba(255,255,255,1)';
	context.beginPath();
	context.arc(64, 64, 49, 0, Math.PI * 2);
	context.fill();
	const texture = new THREE.CanvasTexture(canvas);
	texture.colorSpace = THREE.SRGBColorSpace;
	return texture;
}

function randomSkyDirection(random) {
	const azimuth = random() * Math.PI * 2;
	const elevation = THREE.MathUtils.degToRad(8 + random() * 76);
	const horizontal = Math.cos(elevation);
	return new THREE.Vector3(Math.sin(azimuth) * horizontal, Math.sin(elevation), Math.cos(azimuth) * horizontal);
}

function starDensityAt(direction) {
	const bandCenter = 0.24 + direction.x * 0.16 + Math.sin((direction.x - direction.z) * 2.1) * 0.16;
	const bandDistance = direction.y - bandCenter;
	const band = Math.exp(-(bandDistance * bandDistance) / (2 * 0.22 * 0.22));
	const cloudA = fbm2(direction.x * 2.4 + 17.4, direction.y * 2.9 + direction.z * 0.7, 4) * 0.5 + 0.5;
	const cloudB = fbm2(direction.x * 1.1 - 8.1, direction.z * 1.2 + 5.7, 3) * 0.5 + 0.5;
	return THREE.MathUtils.clamp(0.1 + band * 0.34 + cloudA * 0.34 + cloudB * 0.2, 0, 1);
}

function fbm2(x, y, octaves) {
	let value = 0;
	let amplitude = 0.5;
	let frequency = 1;
	let normalizer = 0;
	for (let i = 0; i < octaves; i++) {
		value += valueNoise2(x * frequency, y * frequency) * amplitude;
		normalizer += amplitude;
		amplitude *= 0.5;
		frequency *= 2;
	}
	return normalizer > 0 ? value / normalizer : 0;
}

function valueNoise2(x, y) {
	const x0 = Math.floor(x);
	const y0 = Math.floor(y);
	const tx = smoothstep(x - x0);
	const ty = smoothstep(y - y0);
	const a = hash2(x0, y0);
	const b = hash2(x0 + 1, y0);
	const c = hash2(x0, y0 + 1);
	const d = hash2(x0 + 1, y0 + 1);
	return THREE.MathUtils.lerp(THREE.MathUtils.lerp(a, b, tx), THREE.MathUtils.lerp(c, d, tx), ty) * 2 - 1;
}

function smoothstep(t) {
	return t * t * (3 - 2 * t);
}

function hash2(x, y) {
	const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
	return value - Math.floor(value);
}

function mulberry32(seed) {
	return function random() {
		let t = seed += 0x6D2B79F5;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}
