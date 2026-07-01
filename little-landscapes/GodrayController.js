import { DEFAULT_GODRAY_BEAM_HEIGHT, DEFAULT_GODRAY_BEAM_OPACITY_PERCENT, DEFAULT_GODRAY_CONVERGENCE_PERCENT, DEFAULT_GODRAY_GROUND_COLOR, DEFAULT_GODRAY_GROUND_OPACITY_PERCENT, DEFAULT_GODRAY_LOWER_AMOUNT, DEFAULT_GODRAY_SPREAD_PERCENT } from './GodraySettings.js';
import * as THREE from 'three';

const sunDirectionScratch = new THREE.Vector3();

export function createGodrayController(dependencies) {
	const {
		godraySystem,
		createRandom,
		getSun,
		getRenderDensityScale,
		shouldLogCellInfo,
		updateHint
	} = dependencies;
	if (typeof createRandom !== 'function') throw new Error('expected createRandom dependency');
	if (typeof getRenderDensityScale !== 'function') throw new Error('expected getRenderDensityScale dependency');

	let enabled = true;
	let groundVisible = true;
	let debugVisible = false;
	let groundNoiseOnly = false;
	let groundColor = DEFAULT_GODRAY_GROUND_COLOR;
	let beamOpacityPercent = DEFAULT_GODRAY_BEAM_OPACITY_PERCENT;
	let groundOpacityPercent = DEFAULT_GODRAY_GROUND_OPACITY_PERCENT;
	let appliedRenderDensityScale = -1;
	let beamLowerAmount = DEFAULT_GODRAY_LOWER_AMOUNT;
	let spreadPercent = DEFAULT_GODRAY_SPREAD_PERCENT;
	let convergencePercent = DEFAULT_GODRAY_CONVERGENCE_PERCENT;
	let environmentBeamOpacityMultiplier = 1;
	let environmentGroundOpacityMultiplier = 1;
	const environmentColor = new THREE.Color(0xffffff);
	// World-space direction toward the sun (the celestial arc), set by the day/night controller.
	// Godrays follow this rather than the directional light, which blends toward the moon at night.
	let sunWorldDirection = null;
	const sunWorldDirectionStore = new THREE.Vector3();
	const sunSourcePositionStore = new THREE.Vector3();

	function createOptionsFromSun() {
		if (sunWorldDirection) {
			sunDirectionScratch.copy(sunWorldDirection).multiplyScalar(-1); // sunlight travel direction (toward ground)
		} else {
			const sun = getSun();
			sunDirectionScratch.copy(sun.target.position).sub(sun.position);
		}
		const horizontalDistance = Math.sqrt(sunDirectionScratch.x * sunDirectionScratch.x + sunDirectionScratch.z * sunDirectionScratch.z);
		return {
			count: 4,
			color: 0xffffff,
			beamDirection: Math.atan2(sunDirectionScratch.x, sunDirectionScratch.z),
			beamAngle: Math.atan2(-sunDirectionScratch.y, horizontalDistance),
			beamHeight: DEFAULT_GODRAY_BEAM_HEIGHT,
			beamOpacity: 0.16,
			groundOpacity: 0.10,
			minGroundPolygonSize: 2.5,
			maxGroundPolygonSize: 9.0,
			spread: spreadPercent / 100,
			random: createRandom('godrays'),
			logGeneration: shouldLogCellInfo()
		};
	}

	function generateFromSun() {
		applyRenderSettings(true);
		godraySystem.setBeamLowerAmount(beamLowerAmount);
		godraySystem.setPlacementSpreadPercent(spreadPercent);
		godraySystem.setBeamConvergencePercent(convergencePercent);
		godraySystem.setGroundColor(groundColor);
		godraySystem.generate(createOptionsFromSun());
	}

	function applyRenderSettings(force = false) {
		const renderDensityScale = getRenderDensityScale();
		if (!force && renderDensityScale === appliedRenderDensityScale) return;
		appliedRenderDensityScale = renderDensityScale;
		godraySystem.setOpacityPercent(beamOpacityPercent * environmentBeamOpacityMultiplier);
		godraySystem.setGroundOpacityPercent(groundOpacityPercent * environmentGroundOpacityMultiplier);
		godraySystem.setBeamRenderDensityScale(renderDensityScale);
	}

	function syncFromSun() {
		const options = createOptionsFromSun();
		godraySystem.setBeamOrientation(options.beamAngle, options.beamDirection);
	}

	function updateVisibilityHint(hintId, label, visible) {
		const statusText = `${label} ${visible ? 'on' : 'off'}`;
		const statusColor = visible ? '#4ecdc4' : '#ff6b6b';
		updateHint(hintId, statusText, statusColor);
	}

	function updateEffectsHints() {
		updateVisibilityHint('godray-ground-hint', 'Godray ground areas', groundVisible);
		updateVisibilityHint('godray-debug-hint', 'Ray debug', debugVisible);
		updateVisibilityHint('godray-noise-hint', 'Pool noise', groundNoiseOnly);
	}

	function toggleEnabled() {
		enabled = godraySystem.toggleEnabled();
		return enabled;
	}

	function toggleGround() {
		groundVisible = godraySystem.toggleGround();
		updateEffectsHints();
		return groundVisible;
	}

	function toggleDebug() {
		debugVisible = godraySystem.toggleDebug();
		updateEffectsHints();
		return debugVisible;
	}

	function toggleGroundNoiseOnly() {
		groundNoiseOnly = godraySystem.toggleGroundNoiseOnly();
		updateEffectsHints();
		return groundNoiseOnly;
	}

	return {
		init: (scene) => godraySystem.init(scene),
		generateFromSun,
		update: (dt, time, activeCamera) => {
			applyRenderSettings();
			godraySystem.update(dt, time, activeCamera);
		},
		setOpacityPercent: (percent) => {
			beamOpacityPercent = percent;
			applyRenderSettings(true);
		},
		setGroundOpacityPercent: (percent) => {
			groundOpacityPercent = percent;
			applyRenderSettings(true);
		},
		setBeamLowerAmount: (value) => {
			beamLowerAmount = value;
			godraySystem.setBeamLowerAmount(value);
		},
		setSpreadPercent: (percent) => {
			spreadPercent = percent;
			godraySystem.setPlacementSpreadPercent(percent);
			generateFromSun();
		},
		setConvergencePercent: (percent) => {
			convergencePercent = percent;
			godraySystem.setBeamConvergencePercent(percent);
		},
		setGroundColor: (color) => {
			groundColor = color;
			godraySystem.setGroundColor(color);
		},
		setEnvironment: (options) => {
			environmentBeamOpacityMultiplier = options.beamOpacityMultiplier;
			environmentGroundOpacityMultiplier = options.groundOpacityMultiplier;
			environmentColor.copy(options.color);
			godraySystem.setColorMultiplier(environmentColor);
			applyRenderSettings(true);
		},
		syncFromSun,
		setSunDirection: (direction) => {
			sunWorldDirection = direction ? sunWorldDirectionStore.copy(direction).normalize() : null;
		},
		setSunSourcePosition: (position) => {
			sunSourcePositionStore.copy(position);
			godraySystem.setBeamSourcePosition(sunSourcePositionStore);
		},
		toggleEnabled,
		toggleGround,
		toggleDebug,
		toggleGroundNoiseOnly,
		updateEffectsHints,
		getEnabled: () => enabled,
		getGroundVisible: () => groundVisible,
		getDebugVisible: () => debugVisible,
		getGroundNoiseOnly: () => groundNoiseOnly
	};
}
