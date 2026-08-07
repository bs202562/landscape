import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createBirdFlocks } from './BirdFlock.js';
import { createCloudShadowLayer } from './CloudShadowLayer.js';
import { createCelestialSky, DEFAULT_SUN_GLOW_COLOR, DEFAULT_SUN_GLOW_INTENSITY_PERCENT, DEFAULT_SUN_STREAKS_COLOR, DEFAULT_SUN_STREAKS_INTENSITY_PERCENT } from './CelestialSky.js';
import GodraySystem from './GodraySystem.js';
import { createGodrayController } from './GodrayController.js';
import { createGIProbeController } from './GIProbeController.js';
import { GLYPHS } from './Mojibake.js';
import { installSeededRandom, originalRandom, createSeededRandom, setSeed, getCurrentSeed, loadSeedSlots, saveSeedSlots, MAX_SEED_SLOTS, DEFAULT_STARTING_SEED } from './SeededRng.js';
import { createSeedSlotController } from './SeedSlots.js';
import { TILE_DEFS, ALL_TILES } from './TileDefs.js';
import { WFC } from './WfcSolver.js';
import { createGenerationController, DEFAULT_GENERATION_MODE } from './GenerationController.js';
import { createPointerInteraction } from './PointerInteraction.js';
import { createThirdPersonMode } from './ThirdPersonMode.js';
import { createCollectibleSystem } from './CollectibleSystem.js';
import { createViewController } from './ViewController.js';
import { createPostPipeline } from './PostPipeline.js';
import { createStaticAOMapController } from './StaticAOMapController.js';
import { createDayNightController, DEFAULT_TIME_OF_DAY, formatTimeOfDay, sliderValueToTimeOfDay, timeOfDayToSliderValue } from './DayNightController.js';
import { createAnimationLoop } from './AnimationLoop.js';
import { createResizeHandler } from './ResizeHandler.js';
import { createWaveQuadController } from './WaveQuadController.js';
import { createShadowController } from './ShadowController.js';
import { createCellVisuals } from './CellVisuals.js';
import { bindAppEvents } from './AppBindings.js';
import { createGridLines as createGridLinesFromModule, createAxisArrows as createAxisArrowsFromModule, setGridOverlayVisible, updateAxisLabels as updateAxisLabelsFromModule, createEdgeDebugMeshes as createEdgeDebugMeshesFromModule, clearEdgeDebugMeshes as clearEdgeDebugMeshesFromModule } from './GridOverlay.js';
import { initializeTileWeights, loadTileConfig, createPiecesViewSystem } from './PiecesView.js';
import { createTileRenderer } from './TileRenderer.js';
import { tileModelCache, sharedLiquidMaterial, waveQuadModel, loadTileModels } from './TileLoader.js';
import { initCloudCookie, updateCloudCookie, setCloudCookieDebugOnly, setCloudCookieIntensityPercent, setCloudCookieScalePercent, setCloudCookieTintColor, setCloudCookieVisible, GRADIENT_PRESETS, applyMaterialShaderChain, setCelShadingMode, getCelShadingMode, isBillboardObject, convertToToonMaterial as convertToToonMaterialFromModule, applyLandscapeMaterial as applyLandscapeMaterialFromModule } from './ToonMaterials.js';
import { createCameraStates, loadCameraStates, resetCameraStates } from './CameraState.js';
import { updateHint, loadUISettings, saveUISettings, shouldLogCellInfo, shouldLogDayNightTransitions, bindDebugControlEvents, bindGlobalKeyboardShortcuts } from './Ui.js';
import { applyWindSway, isWindSwayBushName, isWindSwayObjectName, updateWind } from './WindSway.js';
import {
	DEFAULT_DISTANCE_FOG_DAY_FAR,
	DEFAULT_DISTANCE_FOG_DAY_INTENSITY_PERCENT,
	DEFAULT_DISTANCE_FOG_NIGHT_FAR,
	DEFAULT_DISTANCE_FOG_NIGHT_INTENSITY_PERCENT,
	DEFAULT_HEIGHT_FOG_BOTTOM_Y,
	DEFAULT_HEIGHT_FOG_DAY_STRENGTH_PERCENT,
	DEFAULT_HEIGHT_FOG_DRIFT_PERCENT,
	DEFAULT_HEIGHT_FOG_EVENING_STRENGTH_PERCENT,
	DEFAULT_HEIGHT_FOG_MORNING_STRENGTH_PERCENT,
	DEFAULT_HEIGHT_FOG_NIGHT_STRENGTH_PERCENT,
	DEFAULT_HEIGHT_FOG_NOISE_AMOUNT_PERCENT,
	DEFAULT_HEIGHT_FOG_NOISE_SCALE_PERCENT,
	DEFAULT_HEIGHT_FOG_TOP_Y,
	setDistanceFogDayFar,
	setDistanceFogDayIntensityPercent,
	setDistanceFogNightFar,
	setDistanceFogNightIntensityPercent,
	setHeightFogBottomY,
	setHeightFogDayStrengthPercent,
	setHeightFogDriftPercent,
	setHeightFogEveningStrengthPercent,
	setHeightFogMorningStrengthPercent,
	setHeightFogNightStrengthPercent,
	setHeightFogNoiseAmountPercent,
	setHeightFogNoiseScalePercent,
	setHeightFogTopY,
	updateHeightFog
} from './HeightFog.js';
import { DEFAULT_CLOUD_HEIGHT_PERCENT, DEFAULT_CLOUD_MASK_INTENSITY_PERCENT, DEFAULT_CLOUD_RIM_LIGHT_PERCENT, DEFAULT_CLOUD_SCALE_PERCENT, DEFAULT_CLOUD_SHADOW_TINT, DEFAULT_SKY_CLOUD_BOTTOM_COLOR, DEFAULT_SKY_CLOUD_LAYER_COUNT, DEFAULT_SKY_CLOUD_LAYER_SPACING_PERCENT, DEFAULT_SKY_CLOUD_OPACITY_PERCENT, DEFAULT_SKY_CLOUD_TOP_COLOR } from './CloudSettings.js';
import { DEFAULT_GODRAY_BEAM_OPACITY_PERCENT, DEFAULT_GODRAY_CONVERGENCE_PERCENT, DEFAULT_GODRAY_GROUND_COLOR, DEFAULT_GODRAY_GROUND_OPACITY_PERCENT, DEFAULT_GODRAY_LOWER_AMOUNT, DEFAULT_GODRAY_SPREAD_PERCENT } from './GodraySettings.js';
import {
	updatePatternStats as updateComboPatternStats,
	hideComboMeshes as hideComboMeshesFromModule,
	showComboMeshes as showComboMeshesFromModule,
	applyComboPatterns as applyComboPatternsFromModule,
	clearComboMeshes as clearComboMeshesFromModule,
	iteratePatternCells as iterateComboPatternCells,
	logComboTilesInfo as logComboTilesInfoFromModule
} from './ComboTiles.js';
import {
	instanceTemplates,
	collectedInstances,
	instancedMeshes,
	billboardBaseNames,
	comboBillboardMeshes,
	createInstancedMeshes,
	clearInstancedMeshes as clearInstancedMeshState,
	hideInstancedMeshes,
	showInstancedMeshes,
	hideInstancesForPattern as hidePatternInstances,
	showInstancesForPattern as showPatternInstances,
	updateBillboards,
	invalidateBillboardRotations,
	destroyInstance
} from './Instancing.js';
import { createWaveQuadMaterial, buildWaveQuadInstances } from './WaterSystem.js';
import { setAllGradientsEnabled } from './VerticalGradient.js';
import { DEFAULT_NIGHT_RIM_VIEW_SIDE_PERCENT, DEFAULT_NIGHT_RIM_VIEW_UP_PERCENT, setNightRimViewSidePercent, setNightRimViewUpPercent } from './NightRimLight.js';

const DEFAULT_SEED_ENABLED_STORAGE_KEY = 'WFC_DEFAULT_SEED_ENABLED';

function loadDefaultSeedEnabled() {
	const stored = localStorage.getItem(DEFAULT_SEED_ENABLED_STORAGE_KEY);
	if (stored === null) return false;
	try {
		return JSON.parse(stored) === true;
	} catch (error) {
		console.error('Failed to load default seed setting', error);
		return false;
	}
}

function saveDefaultSeedEnabled(enabled) {
	localStorage.setItem(DEFAULT_SEED_ENABLED_STORAGE_KEY, JSON.stringify(enabled));
}

function updateSeedDisplay() {
	const seedInput = document.getElementById('currentSeedDisplay');
	if (!seedInput) return;
	if (document.activeElement === seedInput) return;
	const seed = getCurrentSeed();
	seedInput.value = seed !== null ? seed.toString() : '-';
}

function parseSeedInput(value) {
	const trimmed = value.trim();
	if (!/^\d+$/.test(trimmed)) throw new Error(`invalid seed: ${value}`);
	const seed = Number(trimmed);
	if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xFFFFFFFF) throw new Error(`seed out of range: ${value}`);
	return seed;
}

function applyTypedSeed(value) {
	const seed = parseSeedInput(value);
	seedSlotController.clearActiveSeedSlot();
	setSeed(seed);
	generationController.runCurrentSeedAtSpeed(DEFAULT_GENERATION_MODE);
}

function applyAdjacentSeed(offset) {
	if (offset !== -1 && offset !== 1) throw new Error(`invalid seed offset: ${offset}`);
	const seed = getCurrentSeed();
	if (seed === null) throw new Error('expected current seed');
	const maxSeedValue = 0xFFFFFFFF;
	const nextSeed = (seed + offset + maxSeedValue + 1) % (maxSeedValue + 1);
	seedSlotController.clearActiveSeedSlot();
	setSeed(nextSeed);
	generationController.runCurrentSeedAtSpeed(DEFAULT_GENERATION_MODE);
}

const defaultSeedEnabledOnLoad = loadDefaultSeedEnabled();
const startingSeed = defaultSeedEnabledOnLoad ? DEFAULT_STARTING_SEED : Math.floor(originalRandom() * 0xFFFFFFFF);
installSeededRandom({ seed: startingSeed, handleSeedChange: updateSeedDisplay });

let seedSlotController = null;
const godrayController = createGodrayController({
	godraySystem: GodraySystem,
	createRandom: (namespace) => {
		const seed = getCurrentSeed();
		if (seed === null) throw new Error('expected current seed');
		return createSeededRandom(seed, namespace);
	},
	getSun: () => sun,
	getRenderDensityScale: () => document.body.classList.contains('ios-ui-disabled') ? 0.6 : 1,
	shouldLogCellInfo,
	updateHint
});
const shadowController = createShadowController({
	getScene: () => scene,
	getRenderer: () => renderer,
	getSun: () => sun,
	getShadowFocus: () => controls.target,
	getActiveCamera,
	updateHint
});

let gridVisible = false; // Start with grid hidden
let usePrimitiveShapes = false; // Start with 3D models, debug mode off
let sun; // Global reference to the directional light

let edgeDebugVisible = false; // Edge debug visualization

let verticalGradientEnabled = true;
let cloudCookieDebugOnly = false;
let birdsVisible = true;
let skyCloudVisible = true;
let cloudShadowVisible = true;
let waterVisible = true;
let vignetteOverlayVisible = true;
let starsVisible = true;
let cometVisible = true;
let tileHoverInfoVisible = false;
let gtaoVisible = false;
let cameraAngleToastEnabled = false;
let cameraDistanceDebugVisible = false;
let cameraPositionDebugVisible = false;
let defaultSeedLogEnabled = defaultSeedEnabledOnLoad;
let waterGlintsVisible = true;
let terrainSkirtFancyMaterial = true;
let visualTimeScale = 1;
let staticAOMapEnabled = true;

let orbitRotationEnabled = false; // Start with orbit rotation disabled
let cameraSwayEnabled = false;
const pendingTutorialActions = new Set(['orbit', 'pan', 'zoom']);
const cameraSwayOriginalPosition = new THREE.Vector3();
const cameraSwayRight = new THREE.Vector3();
const cameraSwayUp = new THREE.Vector3();
const cameraAngleOffset = new THREE.Vector3();
let cameraAngleToastTimer = null;

// Function to cycle through unlit, 2-tone, and 3-tone cel shading
function switchCelShadingMode() {
	setCelShadingMode((getCelShadingMode() + 1) % 3); // Cycle: 0 -> 1 -> 2 -> 0
	updateCelShadingHint();

	const modeNames = ['unlit', '2-tone', '3-tone'];
	console.log(`Switched to ${modeNames[getCelShadingMode()]} cel shading`);
}

function updateCelShadingHint() {
	const modeNames = ['Unlit shading', '2-tone shading', '3-tone shading'];
	const modeText = `${modeNames[getCelShadingMode()]} on`;
	updateHint('cel-shading-hint', modeText);
}

// Function to toggle grid lines visibility
function toggleGrid() {
	gridVisible = !gridVisible;
	setGridOverlayVisible({ gridLines, axisArrows, visible: gridVisible });

	// Update the hint
	updateGridHint();

	console.log(`Grid ${gridVisible ? 'visible' : 'hidden'}`);
}

function updateGridHint() {
	const gridText = gridVisible ? 'Grid on' : 'Grid off';
	updateHint('grid-hint', gridText);
}

// Function to toggle combo tiles pattern recognition
function toggleComboTiles() {
	useComboTiles = !useComboTiles;
	console.log(`Combo tiles ${useComboTiles ? 'enabled' : 'disabled'}`);

	// If WFC is complete, reapply patterns or clear them
	if (wfc.isDone) {
		if (useComboTiles) {
			applyComboPatterns();
		} else {
			clearComboMeshes();
		}
	}

	// Update pattern stats
	updatePatternStats();
}

// Function to update pattern detection statistics
function updatePatternStats() {
	updateComboPatternStats(createComboTileContext());
}

// Function to toggle between 3D models and primitive shapes
function toggleDebugMode() {
	const wasPrimitiveMode = usePrimitiveShapes;
	usePrimitiveShapes = !usePrimitiveShapes;

	// Handle wave quads when switching modes
	if (wasPrimitiveMode && !usePrimitiveShapes) {
		if (wfc.isDone) {
			waveQuadController.rebuild(wfc);
		}
	} else if (!wasPrimitiveMode && usePrimitiveShapes) {
		waveQuadController.remove();
	}

	// Update all existing tiles in the scene
	cellMeshes.forEach((meshData, index) => {
		if (meshData.content) {
			// Remove the existing content
			meshData.group.remove(meshData.content);

			// Create new content based on the current tile
			const cell = wfc.grid[index];
			if (cell && cell.collapsed && cell.tile) {
				// Calculate world coordinates from index (for instance tracking)
				const gridX = index % GRID_WIDTH;
				const gridZ = Math.floor(index / GRID_WIDTH);
				const worldX = gridX * CELL_SIZE;
				const worldZ = gridZ * CELL_SIZE;

				// applyPosition=false since parent group handles positioning
				const newContent = tileRenderer.createTileMesh(cell.tile, worldX, worldZ, false);
				meshData.content = newContent;
				meshData.group.add(newContent);
			}
		}
	});

	piecesView.rebuild();

	// Hide/show and disable/enable combo tiles based on primitives mode
	const comboTilesDiv = document.getElementById('comboTilesControl');
	const comboTilesCheckbox = document.getElementById('comboTilesToggle');

	if (usePrimitiveShapes) {
		// Hide and disable combo tiles when using primitives
		comboTilesDiv.style.display = 'none';
		comboTilesCheckbox.checked = false;
		useComboTiles = false;
		clearComboMeshes();
		hideInstancedMeshes();
	} else {
		// Show combo tiles when using 3D models
		comboTilesDiv.style.display = 'block';
		comboTilesCheckbox.checked = true;
		useComboTiles = true;
		showInstancedMeshes();
		// Reapply combo patterns if WFC is done
		if (wfc.isDone) {
			applyComboPatterns();
		}
	}

	// Update the hint
	updateDebugHint();

	// Ensure correct visibility if in pieces view
	ensurePiecesViewVisibility();

	console.log(`Debug mode: ${usePrimitiveShapes ? 'primitive shapes' : '3D models'}`);
}

function updateDebugHint() {
	const modeText = usePrimitiveShapes ? 'Primitives on' : '3D Models on';
	updateHint('debug-hint', modeText);
}

function convertToToonMaterial(mesh, options = {}) {
	convertToToonMaterialFromModule(mesh, { ...options, sharedLiquidMaterial, shadowsEnabled: shadowController.getEnabled() });
}

function applyLandscapeMaterial(child, options = {}) {
	return applyLandscapeMaterialFromModule(child, { ...options, sharedLiquidMaterial });
}

// --- Configuration ---
const GRID_WIDTH = 12;
const GRID_HEIGHT = 10;
const CELL_SIZE = 2;
const TILE_GAP = 0.0; // No gaps

initializeTileWeights(TILE_DEFS);
loadTileConfig(TILE_DEFS);

const savedUISettings = loadUISettings();
if (Object.hasOwn(savedUISettings, 'gtaoVisible')) gtaoVisible = Boolean(savedUISettings.gtaoVisible);
if (Object.hasOwn(savedUISettings, 'staticAOMapEnabled')) staticAOMapEnabled = Boolean(savedUISettings.staticAOMapEnabled);
const initialTimeOfDay = Object.hasOwn(savedUISettings, 'timeOfDay') ? Number(savedUISettings.timeOfDay) : DEFAULT_TIME_OF_DAY;

// --- Pattern Recognition System ---
let useComboTiles = true; // Toggle for combo tile system

function createComboTileContext() {
	const seed = getCurrentSeed();
	if (seed === null) throw new Error('expected current seed');
	return {
		document,
		useComboTiles,
		wfc,
		gridWidth: GRID_WIDTH,
		gridHeight: GRID_HEIGHT,
		scene,
		cellSize: CELL_SIZE,
		cellMeshes,
		random: createSeededRandom(seed, 'comboTiles'),
		applyLandscapeMaterial,
		applyMaterialShaderChain,
		applyWindSway,
		isWindSwayBushName,
		isWindSwayObjectName,
		comboBillboardMeshes,
		invalidateBillboardRotations,
		hideInstancesForPattern,
		showInstancesForPattern,
		updatePatternStats
	};
}

function clearInstancedMeshes() {
	clearInstancedMeshState({ scene });
	waveQuadController.dispose();
}

function hideComboMeshes() {
	hideComboMeshesFromModule();
}

function showComboMeshes() {
	showComboMeshesFromModule();
}

// Helper to ensure correct visibility state for Pieces View
function ensurePiecesViewVisibility() {
	if (currentView !== 'pieces') return;

	const piecesGroup = piecesView.getPiecesGroup();
	if (piecesGroup) piecesGroup.visible = true;

	// Generation view elements should be hidden
	hideInstancedMeshes();
	hideComboMeshes();
	cellMeshes.forEach(cellMesh => cellMesh.group.visible = false);
	const baseCellMesh = cellMeshes[0]?.base?.mesh;
	if (baseCellMesh) baseCellMesh.visible = false;
	cellVisuals.setTerrainSkirtVisible(false);
	setGridOverlayVisible({ gridLines, axisArrows, visible: false });
}

function hideInstancesForPattern(pattern) {
	hidePatternInstances(pattern, iterateComboPatternCells);
}

function showInstancesForPattern(pattern) {
	showPatternInstances(pattern, iterateComboPatternCells);
}

// Combo application system
function applyComboPatterns() {
	applyComboPatternsFromModule(createComboTileContext());
}

// Edge Debug Visualization
function createEdgeDebugMeshes() {
	createEdgeDebugMeshesFromModule({ scene, wfc, gridWidth: GRID_WIDTH, gridHeight: GRID_HEIGHT, cellSize: CELL_SIZE });
}

function clearEdgeDebugMeshes() {
	clearEdgeDebugMeshesFromModule({ scene });
}

function toggleEdgeDebug() {
	edgeDebugVisible = !edgeDebugVisible;
	updateHint('edge-debug-hint', edgeDebugVisible ? 'Edges on' : 'Edges off');

	if (edgeDebugVisible) {
		createEdgeDebugMeshes();
	} else {
		clearEdgeDebugMeshes();
	}
}

function updateGradientHint() {
	const gradientText = verticalGradientEnabled ? 'Vertical gradient on' : 'Vertical gradient off';
	updateHint('gradient-hint', gradientText);
}

function updateOrbitRotateHint() {
	const orbitText = orbitRotationEnabled ? 'Orbit on' : 'Orbit off';
	updateHint('orbit-rotate-hint', orbitText);
}

function updateCameraSwayHint() {
	const swayText = cameraSwayEnabled ? 'Sway on' : 'Sway off';
	updateHint('camera-sway-hint', swayText);
}

function updateCameraAngleToastHint() {
	updateVisibilityHint('camera-angle-toast-hint', 'Camera angle', cameraAngleToastEnabled);
}

function updateCameraDistanceDebugHint() {
	updateVisibilityHint('camera-distance-debug-hint', 'Camera distance', cameraDistanceDebugVisible);
}

function updateCameraPositionDebugHint() {
	updateVisibilityHint('camera-position-debug-hint', 'Camera position', cameraPositionDebugVisible);
}

function updateDefaultSeedLogHint() {
	updateVisibilityHint('default-seed-log-hint', 'Default seed', defaultSeedLogEnabled);
}

function updateCloudCookieDebugHint() {
	const cloudCookieText = cloudCookieDebugOnly ? 'Cloud mask on' : 'Cloud mask off';
	updateHint('cloud-cookie-debug-hint', cloudCookieText);
}

function updateVisibilityHint(hintId, label, visible) {
	const statusText = `${label} ${visible ? 'on' : 'off'}`;
	updateHint(hintId, statusText);
}

function updateVisibilityHints() {
	updateVisibilityHint('birds-visibility-hint', 'Birds', birdsVisible);
	updateVisibilityHint('cloud-visibility-hint', 'Cloud', skyCloudVisible);
	updateVisibilityHint('cloud-shadow-visibility-hint', 'Cloud shadow', cloudShadowVisible);
	updateVisibilityHint('water-visibility-hint', 'Water', waterVisible);
	updateVisibilityHint('godrays-visibility-hint', 'God rays', godrayController.getEnabled());
	updateVisibilityHint('vignette-visibility-hint', 'Vignette', vignetteOverlayVisible);
	updateVisibilityHint('stars-visibility-hint', 'Stars', starsVisible);
	updateVisibilityHint('comet-visibility-hint', 'Comet', cometVisible);
	updateVisibilityHint('tile-hover-info-hint', 'Tile hover', tileHoverInfoVisible);
	updateVisibilityHint('gtao-hint', 'GTAO', gtaoVisible);
	updateVisibilityHint('top-gtao-hint', 'GTAO', gtaoVisible);
	updateVisibilityHint('ios-gtao-hint', 'GTAO', gtaoVisible);
	updateVisibilityHint('top-static-ao-hint', 'Heightmap AO', staticAOMapEnabled);
	updateVisibilityHint('ios-static-ao-hint', 'Heightmap AO', staticAOMapEnabled);
	updateCameraAngleToastHint();
	updateCameraDistanceDebugHint();
	updateCameraPositionDebugHint();
	updateDefaultSeedLogHint();
	updateVisibilityHint('day-night-logs-hint', 'Day night logs', shouldLogDayNightTransitions());
	updateVisibilityHint('water-glints-hint', 'Water glints', waterGlintsVisible);
	updateVisibilityHint('terrain-skirt-material-hint', 'Skirt fancy', terrainSkirtFancyMaterial);
}

function toggleVerticalGradient() {
	verticalGradientEnabled = !verticalGradientEnabled;
	updateGradientHint();

	// Update all materials using imported function
	setAllGradientsEnabled(verticalGradientEnabled, { logChanges: shouldLogCellInfo() });
}

function toggleCloudCookieDebug() {
	cloudCookieDebugOnly = !cloudCookieDebugOnly;
	setCloudCookieDebugOnly(cloudCookieDebugOnly);
	updateCloudCookieDebugHint();
	console.log(`[DEBUG] Cloud cookie debug: ${cloudCookieDebugOnly ? 'on' : 'off'}`);
}

function toggleBirdsVisible() {
	birdsVisible = !birdsVisible;
	birdFlocks.setVisible(birdsVisible);
	updateVisibilityHints();
}

function toggleSkyCloudVisible() {
	skyCloudVisible = !skyCloudVisible;
	cloudLayer.setVisible(skyCloudVisible);
	updateVisibilityHints();
}

function toggleCloudShadowVisible() {
	cloudShadowVisible = !cloudShadowVisible;
	setCloudCookieVisible(cloudShadowVisible);
	updateVisibilityHints();
}

function setWaterVisible(visible) {
	waterVisible = Boolean(visible);
	applyWaterVisibility();
	updateVisibilityHints();
}

function toggleWaterVisible() {
	setWaterVisible(!waterVisible);
}

function applyWaterVisibility() {
	const visible = waterVisible && currentView !== 'pieces';
	Object.entries(instancedMeshes).forEach(([baseName, mesh]) => {
		if (baseName.startsWith('Liquid_')) mesh.visible = visible;
	});
	scene.traverse((object) => {
		if (!object.isMesh) return;
		if (object.material === sharedLiquidMaterial || object.name.includes('Liquid_')) object.visible = visible;
	});
}

function toggleGodraysVisible() {
	godrayController.toggleEnabled();
	updateVisibilityHints();
}

function toggleGodrayGroundVisible() {
	godrayController.toggleGround();
}

function toggleGodrayDebugVisible() {
	godrayController.toggleDebug();
}

function toggleGodrayGroundNoiseOnly() {
	godrayController.toggleGroundNoiseOnly();
}

function toggleVignetteOverlayVisible() {
	vignetteOverlayVisible = !vignetteOverlayVisible;
	if (postPipeline) postPipeline.setVisible(vignetteOverlayVisible);
	updateVisibilityHints();
}

function toggleStarsVisible() {
	starsVisible = !starsVisible;
	if (celestialSky) celestialSky.setStarsVisible(starsVisible);
	updateVisibilityHints();
}

function toggleCometVisible() {
	cometVisible = !cometVisible;
	if (celestialSky) celestialSky.setCometVisible(cometVisible);
	updateVisibilityHints();
}

function toggleGTAO() {
	gtaoVisible = !gtaoVisible;
	if (postPipeline) postPipeline.setGTAOVisible(gtaoVisible);
	updateVisibilityHints();
	saveUISettings({ gtaoVisible });
}

function setStaticAOMapEnabled(enabled) {
	staticAOMapEnabled = Boolean(enabled);
	if (staticAOMapController) staticAOMapController.setEnabled(staticAOMapEnabled);
	updateVisibilityHint('top-static-ao-hint', 'Heightmap AO', staticAOMapEnabled);
	updateVisibilityHint('ios-static-ao-hint', 'Heightmap AO', staticAOMapEnabled);
	saveUISettings({ staticAOMapEnabled });
}

function toggleStaticAOMap() {
	setStaticAOMapEnabled(!staticAOMapEnabled);
}

function toggleTileHoverInfoVisible() {
	tileHoverInfoVisible = !tileHoverInfoVisible;
	if (!tileHoverInfoVisible) {
		pointerInteraction.hideHoverLabel();
	}
	updateVisibilityHints();
}

function toggleCameraAngleToast() {
	cameraAngleToastEnabled = !cameraAngleToastEnabled;
	updateCameraAngleToastHint();
	console.log(`[DEBUG] Camera angle toast: ${cameraAngleToastEnabled ? 'on' : 'off'}`);
}

function toggleCameraDistanceDebug() {
	cameraDistanceDebugVisible = !cameraDistanceDebugVisible;
	updateCameraDistanceDebugHint();
	updateCameraZoomDisplay();
	console.log(`[DEBUG] Camera distance: ${cameraDistanceDebugVisible ? 'on' : 'off'}`);
}

function toggleCameraPositionDebug() {
	cameraPositionDebugVisible = !cameraPositionDebugVisible;
	updateCameraPositionDebugHint();
	updateCameraZoomDisplay();
	console.log(`[DEBUG] Camera position: ${cameraPositionDebugVisible ? 'on' : 'off'}`);
}

function toggleDefaultSeedLog() {
	defaultSeedLogEnabled = !defaultSeedLogEnabled;
	saveDefaultSeedEnabled(defaultSeedLogEnabled);
	updateDefaultSeedLogHint();
	seedSlotController.clearActiveSeedSlot();
	const seed = defaultSeedLogEnabled ? DEFAULT_STARTING_SEED : Math.floor(originalRandom() * 0xFFFFFFFF);
	setSeed(seed);
	if (generationController) generationController.runCurrentSeedAtSpeed(generationController.getSelectedGenerationMode());
	console.log(`[DEBUG] Default seed: ${defaultSeedLogEnabled ? 'on' : 'off'}`);
}

function toggleWaterGlintsVisible() {
	waterGlintsVisible = !waterGlintsVisible;
	waveQuadController.setVisible(waterGlintsVisible);
	updateVisibilityHints();
}

function toggleVisualTimeScale() {
	visualTimeScale = visualTimeScale === 0 ? 1 : 0;
	showCameraAngleToast(visualTimeScale === 0 ? 'TIME PAUSED' : 'TIME RESUMED');
	console.log(`[DEBUG] Timescale: ${visualTimeScale === 0 ? 'paused' : 'resumed'}`);
}

function dismissTutorialHint(action) {
	if (!pendingTutorialActions.has(action)) return;
	pendingTutorialActions.delete(action);
	const hint = document.getElementById('orbitPanHintToast');
	if (!hint) return;

	const line = hint.querySelector(`[data-tutorial-action="${action}"]`);
	if (line) line.classList.add('done');
	if (pendingTutorialActions.size === 0) {
		hint.getBoundingClientRect();
		requestAnimationFrame(() => {
			hint.classList.add('dismissed');
			setTimeout(() => {
				hint.style.display = 'none';
			}, 200);
		});
	}
}

function degreesFromRadians(radians) {
	return radians * 180 / Math.PI;
}

function roundCameraNumber(value) {
	return Number(value.toFixed(3));
}

function createCameraAngleSnapshot() {
	const activeCamera = getActiveCamera();
	cameraAngleOffset.copy(activeCamera.position).sub(controls.target);
	const distance = cameraAngleOffset.length();
	const yawDegrees = degreesFromRadians(Math.atan2(cameraAngleOffset.x, cameraAngleOffset.z));
	const pitchDegrees = degreesFromRadians(Math.atan2(cameraAngleOffset.y, Math.hypot(cameraAngleOffset.x, cameraAngleOffset.z)));
	return {
		view: currentView,
		mode: cameraMode,
		yawDegrees: roundCameraNumber(yawDegrees),
		pitchDegrees: roundCameraNumber(pitchDegrees),
		distance: roundCameraNumber(distance),
		position: activeCamera.position.toArray().map(roundCameraNumber),
		target: controls.target.toArray().map(roundCameraNumber),
		zoom: roundCameraNumber(activeCamera.zoom)
	};
}

function showCameraAngleToast(text) {
	const toast = document.getElementById('cameraAngleToast');
	if (!toast) return;
	toast.textContent = text;
	toast.classList.add('visible');
	if (cameraAngleToastTimer) clearTimeout(cameraAngleToastTimer);
	cameraAngleToastTimer = setTimeout(() => {
		toast.classList.remove('visible');
		cameraAngleToastTimer = null;
	}, 2200);
}

function createCameraDebugClipboardPayload(snapshot) {
	const cameraDebug = {
		view: snapshot.view,
		mode: snapshot.mode
	};
	if (cameraAngleToastEnabled) {
		cameraDebug.angle = {
			yawDegrees: snapshot.yawDegrees,
			pitchDegrees: snapshot.pitchDegrees
		};
	}
	if (cameraDistanceDebugVisible) {
		cameraDebug.distance = snapshot.distance;
		cameraDebug.zoom = snapshot.zoom;
	}
	if (cameraPositionDebugVisible) {
		cameraDebug.position = snapshot.position;
		cameraDebug.target = snapshot.target;
	}
	return { landscapeGeneratorCamera: cameraDebug };
}

function createCameraDebugToastText(snapshot, copied) {
	const parts = [];
	if (cameraAngleToastEnabled) parts.push(`angle ${snapshot.yawDegrees}${GLYPHS.degree}/${snapshot.pitchDegrees}${GLYPHS.degree}`);
	if (cameraDistanceDebugVisible) parts.push(`distance ${snapshot.distance}`);
	if (cameraPositionDebugVisible) parts.push(`position ${snapshot.position.join(', ')}`);
	const prefix = copied ? 'Camera copied' : 'Camera clipboard failed';
	return `${prefix}: ${parts.join(' | ')}`;
}

async function copyCameraDebugSnapshotOnRelease() {
	if (!cameraAngleToastEnabled && !cameraDistanceDebugVisible && !cameraPositionDebugVisible) return;
	const snapshot = createCameraAngleSnapshot();
	const clipboardText = JSON.stringify(createCameraDebugClipboardPayload(snapshot), null, 2);
	try {
		if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
		await navigator.clipboard.writeText(clipboardText);
		showCameraAngleToast(createCameraDebugToastText(snapshot, true));
	} catch (error) {
		showCameraAngleToast(createCameraDebugToastText(snapshot, false));
		console.error('[DEBUG] Camera clipboard failed', error);
	}
}

function toggleTerrainSkirtMaterial() {
	terrainSkirtFancyMaterial = !terrainSkirtFancyMaterial;
	cellVisuals.setTerrainSkirtFancyMaterial(terrainSkirtFancyMaterial);
	updateVisibilityHints();
}

function toggleOrbitRotation() {
	orbitRotationEnabled = !orbitRotationEnabled;

	if (controls) {
		controls.autoRotate = orbitRotationEnabled;
		controls.autoRotateSpeed = orbitRotationEnabled ? 0.5 : 0; // Gentle rotation speed
	}

	updateOrbitRotateHint();
	console.log(`Orbit rotation ${orbitRotationEnabled ? 'enabled' : 'disabled'}`);
}

function toggleCameraSway() {
	cameraSwayEnabled = !cameraSwayEnabled;
	updateCameraSwayHint();
	console.log(`[DEBUG] Camera sway: ${cameraSwayEnabled ? 'on' : 'off'}`);
}

function applyCameraSway(activeCamera, time) {
	if (!cameraSwayEnabled || !activeCamera?.isPerspectiveCamera) return () => {};
	cameraSwayOriginalPosition.copy(activeCamera.position);
	activeCamera.updateMatrixWorld();
	cameraSwayRight.setFromMatrixColumn(activeCamera.matrixWorld, 0).normalize();
	cameraSwayUp.setFromMatrixColumn(activeCamera.matrixWorld, 1).normalize();
	const sidewaysOffset = Math.sin(time * 0.288) * 0.44 + Math.sin(time * 0.548 + 1.9) * 0.10;
	const verticalOffset = Math.sin(time * 0.364 + 0.7) * 0.018;
	activeCamera.position.addScaledVector(cameraSwayRight, sidewaysOffset);
	activeCamera.position.addScaledVector(cameraSwayUp, verticalOffset);
	activeCamera.updateMatrixWorld();
	return () => {
		activeCamera.position.copy(cameraSwayOriginalPosition);
		activeCamera.updateMatrixWorld();
	};
}

function setDebugSliderValue(sliderId, outputId, value, formatValue, applyValue) {
	const slider = document.getElementById(sliderId);
	const output = document.getElementById(outputId);
	if (slider) slider.value = value;
	if (output) output.textContent = formatValue(value);
	applyValue(value);
}

function setDebugSliderPercent(sliderId, outputId, percent, applyValue) {
	setDebugSliderValue(sliderId, outputId, percent, value => `${value}%`, applyValue);
}

function setExposurePercent(percent) {
	baseExposurePercent = percent;
	if (dayNightController) {
		dayNightController.setBaseExposurePercent(percent);
	} else if (renderer) {
		renderer.toneMappingExposure = percent / 100;
	}
}

function setTimeOfDayFromSliderValue(value) {
	const timeOfDay = sliderValueToTimeOfDay(value);
	dayNightController.applyTimeOfDay(timeOfDay);
	return formatTimeOfDay(timeOfDay);
}

function setDayNightAnimationEnabled(enabled) {
	return dayNightController.setAnimationEnabled(enabled);
}

function setDayNightTransitionLogsEnabled(enabled) {
	dayNightController.setTransitionLogsEnabled(enabled);
}

function toggleDayNightAnimation() {
	return dayNightController.triggerDayNightTarget();
}

function setCloudScalePercent(percent) {
	setCloudCookieScalePercent(percent);
	if (cloudLayer) cloudLayer.setScalePercent(percent);
}

function setSunGlowIntensityPercent(percent) {
	if (celestialSky) celestialSky.setSunGlowIntensityPercent(percent);
}

function setSunGlowColor(color) {
	if (celestialSky) celestialSky.setSunGlowColor(color);
}

function setSunStreaksIntensityPercent(percent) {
	if (celestialSky) celestialSky.setSunStreaksIntensityPercent(percent);
}

function setSunStreaksColor(color) {
	if (celestialSky) celestialSky.setSunStreaksColor(color);
}

function setNightRimViewUpPercentFromSlider(percent) {
	setNightRimViewUpPercent(percent);
}

function setNightRimViewSidePercentFromSlider(percent) {
	setNightRimViewSidePercent(percent);
}

function setStaticAOAltitudePercent(percent) {
	if (staticAOMapController) staticAOMapController.setAltitudeMultiplier(percent / 100);
}

function setStaticAOFadeHeight(fadeHeight) {
	if (staticAOMapController) staticAOMapController.setHeightFadeEnd(fadeHeight);
}

function setStaticAOStrengthPercent(percent) {
	if (staticAOMapController) staticAOMapController.setIntensity(percent / 100);
}

function setStaticAOLightInfluencePercent(percent) {
	if (staticAOMapController) staticAOMapController.setLightInfluence(percent / 100);
}

function refreshHeightFogEnvironment() {
	if (dayNightController) dayNightController.applyTimeOfDay(dayNightController.getTimeOfDay(), { preserveStarTransition: true });
}

function setHeightFogMorningStrengthPercentFromSlider(percent) {
	setHeightFogMorningStrengthPercent(percent);
	refreshHeightFogEnvironment();
}

function setHeightFogDayStrengthPercentFromSlider(percent) {
	setHeightFogDayStrengthPercent(percent);
	refreshHeightFogEnvironment();
}

function setHeightFogEveningStrengthPercentFromSlider(percent) {
	setHeightFogEveningStrengthPercent(percent);
	refreshHeightFogEnvironment();
}

function setHeightFogNightStrengthPercentFromSlider(percent) {
	setHeightFogNightStrengthPercent(percent);
	refreshHeightFogEnvironment();
}

function setHeightFogBottomYFromSlider(value) {
	setHeightFogBottomY(value);
	refreshHeightFogEnvironment();
}

function setHeightFogTopYFromSlider(value) {
	setHeightFogTopY(value);
	refreshHeightFogEnvironment();
}

function setHeightFogNoiseAmountPercentFromSlider(percent) {
	setHeightFogNoiseAmountPercent(percent);
	refreshHeightFogEnvironment();
}

function setHeightFogNoiseScalePercentFromSlider(percent) {
	setHeightFogNoiseScalePercent(percent);
	refreshHeightFogEnvironment();
}

function setHeightFogDriftPercentFromSlider(percent) {
	setHeightFogDriftPercent(percent);
	refreshHeightFogEnvironment();
}

function setDistanceFogDayIntensityPercentFromSlider(percent) {
	setDistanceFogDayIntensityPercent(percent);
	refreshHeightFogEnvironment();
}

function setDistanceFogNightIntensityPercentFromSlider(percent) {
	setDistanceFogNightIntensityPercent(percent);
	refreshHeightFogEnvironment();
}

function setDistanceFogDayFarFromSlider(value) {
	setDistanceFogDayFar(value);
	refreshHeightFogEnvironment();
}

function setDistanceFogNightFarFromSlider(value) {
	setDistanceFogNightFar(value);
	refreshHeightFogEnvironment();
}

function resetHeightFogDebugControls() {
	setDebugSliderPercent('heightFogMorningStrengthPercentSlider', 'heightFogMorningStrengthPercentValue', DEFAULT_HEIGHT_FOG_MORNING_STRENGTH_PERCENT, setHeightFogMorningStrengthPercentFromSlider);
	setDebugSliderPercent('heightFogDayStrengthPercentSlider', 'heightFogDayStrengthPercentValue', DEFAULT_HEIGHT_FOG_DAY_STRENGTH_PERCENT, setHeightFogDayStrengthPercentFromSlider);
	setDebugSliderPercent('heightFogEveningStrengthPercentSlider', 'heightFogEveningStrengthPercentValue', DEFAULT_HEIGHT_FOG_EVENING_STRENGTH_PERCENT, setHeightFogEveningStrengthPercentFromSlider);
	setDebugSliderPercent('heightFogNightStrengthPercentSlider', 'heightFogNightStrengthPercentValue', DEFAULT_HEIGHT_FOG_NIGHT_STRENGTH_PERCENT, setHeightFogNightStrengthPercentFromSlider);
	setDebugSliderValue('heightFogBottomYSlider', 'heightFogBottomYValue', DEFAULT_HEIGHT_FOG_BOTTOM_Y, String, setHeightFogBottomYFromSlider);
	setDebugSliderValue('heightFogTopYSlider', 'heightFogTopYValue', DEFAULT_HEIGHT_FOG_TOP_Y, String, setHeightFogTopYFromSlider);
	setDebugSliderPercent('heightFogNoiseAmountPercentSlider', 'heightFogNoiseAmountPercentValue', DEFAULT_HEIGHT_FOG_NOISE_AMOUNT_PERCENT, setHeightFogNoiseAmountPercentFromSlider);
	setDebugSliderPercent('heightFogNoiseScalePercentSlider', 'heightFogNoiseScalePercentValue', DEFAULT_HEIGHT_FOG_NOISE_SCALE_PERCENT, setHeightFogNoiseScalePercentFromSlider);
	setDebugSliderPercent('heightFogDriftPercentSlider', 'heightFogDriftPercentValue', DEFAULT_HEIGHT_FOG_DRIFT_PERCENT, setHeightFogDriftPercentFromSlider);
	setDebugSliderPercent('distanceFogDayIntensityPercentSlider', 'distanceFogDayIntensityPercentValue', DEFAULT_DISTANCE_FOG_DAY_INTENSITY_PERCENT, setDistanceFogDayIntensityPercentFromSlider);
	setDebugSliderPercent('distanceFogNightIntensityPercentSlider', 'distanceFogNightIntensityPercentValue', DEFAULT_DISTANCE_FOG_NIGHT_INTENSITY_PERCENT, setDistanceFogNightIntensityPercentFromSlider);
	setDebugSliderValue('distanceFogDayFarSlider', 'distanceFogDayFarValue', DEFAULT_DISTANCE_FOG_DAY_FAR, String, setDistanceFogDayFarFromSlider);
	setDebugSliderValue('distanceFogNightFarSlider', 'distanceFogNightFarValue', DEFAULT_DISTANCE_FOG_NIGHT_FAR, String, setDistanceFogNightFarFromSlider);
}

function resetDebugMenuDefaults() {
	if (thirdPersonMode?.isActive()) thirdPersonMode.exit();
	setCelShadingMode(2);
	if (!shadowController.getEnabled()) shadowController.toggleShadows();
	if (!shadowController.getSoft()) shadowController.toggleShadowSoftness();
	if (gridVisible) toggleGrid();
	if (usePrimitiveShapes) toggleDebugMode();
	if (edgeDebugVisible) toggleEdgeDebug();
	if (!verticalGradientEnabled) toggleVerticalGradient();
	if (cloudCookieDebugOnly) toggleCloudCookieDebug();
	if (!birdsVisible) toggleBirdsVisible();
	if (!skyCloudVisible) toggleSkyCloudVisible();
	if (!cloudShadowVisible) toggleCloudShadowVisible();
	if (!godrayController.getEnabled()) toggleGodraysVisible();
	if (!godrayController.getGroundVisible()) toggleGodrayGroundVisible();
	if (godrayController.getDebugVisible()) toggleGodrayDebugVisible();
	if (godrayController.getGroundNoiseOnly()) toggleGodrayGroundNoiseOnly();
	if (!vignetteOverlayVisible) toggleVignetteOverlayVisible();
	if (!starsVisible) toggleStarsVisible();
	if (!cometVisible) toggleCometVisible();
	if (tileHoverInfoVisible) toggleTileHoverInfoVisible();
	if (gtaoVisible) toggleGTAO();
	if (!staticAOMapEnabled) setStaticAOMapEnabled(true);
	if (!waterVisible) setWaterVisible(true);
	if (cameraAngleToastEnabled) toggleCameraAngleToast();
	if (cameraDistanceDebugVisible) toggleCameraDistanceDebug();
	if (cameraPositionDebugVisible) toggleCameraPositionDebug();
	if (defaultSeedLogEnabled) toggleDefaultSeedLog();
	if (!waterGlintsVisible) toggleWaterGlintsVisible();
	if (!terrainSkirtFancyMaterial) toggleTerrainSkirtMaterial();
	if (giProbeController) giProbeController.resetToDefaults();
	if (orbitRotationEnabled) toggleOrbitRotation();
	if (cameraSwayEnabled) toggleCameraSway();
	if (currentView === 'pieces') viewController.toggleView();
	resetCameraStates(cameraStates, GRID_WIDTH, GRID_HEIGHT, currentView);
	viewController.restoreCameraState();
	constrainGenerationCameraBounds();
	updateCameraZoomDisplay();

	const comboTilesCheckbox = document.getElementById('comboTilesToggle');
	if (!useComboTiles) {
		if (comboTilesCheckbox) comboTilesCheckbox.checked = true;
		toggleComboTiles();
	} else if (comboTilesCheckbox) {
		comboTilesCheckbox.checked = true;
	}

	document.getElementById('stopAfterPreGenToggle').checked = false;
	document.getElementById('logCellInfoToggle').checked = false;
	document.getElementById('dayNightLogsToggle').checked = false;
	setDayNightTransitionLogsEnabled(false);
	saveUISettings({ gtaoVisible, staticAOMapEnabled, timeOfDay: DEFAULT_TIME_OF_DAY });

	setDebugSliderPercent('birdHeightPercentSlider', 'birdHeightPercentValue', DEFAULT_BIRD_HEIGHT_PERCENT, percent => birdFlocks.setHeightPercent(percent));
	setDebugSliderPercent('cloudHeightPercentSlider', 'cloudHeightPercentValue', DEFAULT_CLOUD_HEIGHT_PERCENT, percent => cloudLayer.setHeightPercent(percent));
	setDebugSliderPercent('exposurePercentSlider', 'exposurePercentValue', DEFAULT_EXPOSURE_PERCENT, setExposurePercent);
	dayNightController.setAnimationEnabled(false);
	const dayNightAnimateButton = document.getElementById('dayNightAnimateButton');
	dayNightAnimateButton.classList.add('target-night');
	dayNightAnimateButton.classList.remove('target-day');
	dayNightAnimateButton.setAttribute('aria-label', 'Go to night');
	dayNightAnimateButton.title = 'Go to night';
	setDebugSliderValue('dayNightTimeSlider', 'dayNightTimeValue', timeOfDayToSliderValue(DEFAULT_TIME_OF_DAY), value => formatTimeOfDay(sliderValueToTimeOfDay(value)), setTimeOfDayFromSliderValue);
	setDebugSliderPercent('cloudMaskIntensityPercentSlider', 'cloudMaskIntensityPercentValue', DEFAULT_CLOUD_MASK_INTENSITY_PERCENT, setCloudCookieIntensityPercent);
	setDebugSliderPercent('cloudScalePercentSlider', 'cloudScalePercentValue', DEFAULT_CLOUD_SCALE_PERCENT, setCloudScalePercent);
	setDebugSliderPercent('nightRimViewSidePercentSlider', 'nightRimViewSidePercentValue', DEFAULT_NIGHT_RIM_VIEW_SIDE_PERCENT, setNightRimViewSidePercentFromSlider);
	setDebugSliderPercent('nightRimViewUpPercentSlider', 'nightRimViewUpPercentValue', DEFAULT_NIGHT_RIM_VIEW_UP_PERCENT, setNightRimViewUpPercentFromSlider);
	setDebugSliderPercent('staticAOAltitudePercentSlider', 'staticAOAltitudePercentValue', DEFAULT_STATIC_AO_ALTITUDE_PERCENT, setStaticAOAltitudePercent);
	setDebugSliderValue('staticAOFadeHeightSlider', 'staticAOFadeHeightValue', DEFAULT_STATIC_AO_FADE_HEIGHT, String, setStaticAOFadeHeight);
	setDebugSliderPercent('staticAOStrengthPercentSlider', 'staticAOStrengthPercentValue', DEFAULT_STATIC_AO_STRENGTH_PERCENT, setStaticAOStrengthPercent);
	setDebugSliderPercent('staticAOLightInfluencePercentSlider', 'staticAOLightInfluencePercentValue', DEFAULT_STATIC_AO_LIGHT_INFLUENCE_PERCENT, setStaticAOLightInfluencePercent);
	resetHeightFogDebugControls();
	setDebugSliderPercent('skyCloudOpacityPercentSlider', 'skyCloudOpacityPercentValue', DEFAULT_SKY_CLOUD_OPACITY_PERCENT, percent => cloudLayer.setOpacityPercent(percent));
	setDebugSliderValue('skyCloudLayerCountSlider', 'skyCloudLayerCountValue', DEFAULT_SKY_CLOUD_LAYER_COUNT, String, count => cloudLayer.setLayerCount(count));
	setDebugSliderPercent('skyCloudLayerSpacingPercentSlider', 'skyCloudLayerSpacingPercentValue', DEFAULT_SKY_CLOUD_LAYER_SPACING_PERCENT, percent => cloudLayer.setLayerSpacingPercent(percent));
	setDebugSliderPercent('skyCloudRimLightPercentSlider', 'skyCloudRimLightPercentValue', DEFAULT_CLOUD_RIM_LIGHT_PERCENT, percent => cloudLayer.setRimLightPercent(percent));
	const skyCloudBottomColorPicker = document.getElementById('skyCloudBottomColorPicker');
	const skyCloudBottomColorValue = document.getElementById('skyCloudBottomColorValue');
	if (skyCloudBottomColorPicker) skyCloudBottomColorPicker.value = DEFAULT_SKY_CLOUD_BOTTOM_COLOR;
	if (skyCloudBottomColorValue) skyCloudBottomColorValue.textContent = DEFAULT_SKY_CLOUD_BOTTOM_COLOR;
	cloudLayer.setBottomColor(DEFAULT_SKY_CLOUD_BOTTOM_COLOR);
	const skyCloudTopColorPicker = document.getElementById('skyCloudTopColorPicker');
	const skyCloudTopColorValue = document.getElementById('skyCloudTopColorValue');
	if (skyCloudTopColorPicker) skyCloudTopColorPicker.value = DEFAULT_SKY_CLOUD_TOP_COLOR;
	if (skyCloudTopColorValue) skyCloudTopColorValue.textContent = DEFAULT_SKY_CLOUD_TOP_COLOR;
	cloudLayer.setTopColor(DEFAULT_SKY_CLOUD_TOP_COLOR);
	const cloudShadowTintPicker = document.getElementById('cloudShadowTintPicker');
	const cloudShadowTintValue = document.getElementById('cloudShadowTintValue');
	if (cloudShadowTintPicker) cloudShadowTintPicker.value = DEFAULT_CLOUD_SHADOW_TINT;
	if (cloudShadowTintValue) cloudShadowTintValue.textContent = DEFAULT_CLOUD_SHADOW_TINT;
	setCloudCookieTintColor(DEFAULT_CLOUD_SHADOW_TINT);
	setDebugSliderPercent('sunGlowIntensityPercentSlider', 'sunGlowIntensityPercentValue', DEFAULT_SUN_GLOW_INTENSITY_PERCENT, setSunGlowIntensityPercent);
	const sunGlowColorPicker = document.getElementById('sunGlowColorPicker');
	const sunGlowColorValue = document.getElementById('sunGlowColorValue');
	if (sunGlowColorPicker) sunGlowColorPicker.value = DEFAULT_SUN_GLOW_COLOR;
	if (sunGlowColorValue) sunGlowColorValue.textContent = DEFAULT_SUN_GLOW_COLOR;
	setSunGlowColor(DEFAULT_SUN_GLOW_COLOR);
	setDebugSliderPercent('sunStreaksIntensityPercentSlider', 'sunStreaksIntensityPercentValue', DEFAULT_SUN_STREAKS_INTENSITY_PERCENT, setSunStreaksIntensityPercent);
	const sunStreaksColorPicker = document.getElementById('sunStreaksColorPicker');
	const sunStreaksColorValue = document.getElementById('sunStreaksColorValue');
	if (sunStreaksColorPicker) sunStreaksColorPicker.value = DEFAULT_SUN_STREAKS_COLOR;
	if (sunStreaksColorValue) sunStreaksColorValue.textContent = DEFAULT_SUN_STREAKS_COLOR;
	setSunStreaksColor(DEFAULT_SUN_STREAKS_COLOR);
	setDebugSliderPercent('godrayOpacityPercentSlider', 'godrayOpacityPercentValue', DEFAULT_GODRAY_BEAM_OPACITY_PERCENT, godrayController.setOpacityPercent);
	setDebugSliderPercent('godrayGroundOpacityPercentSlider', 'godrayGroundOpacityPercentValue', DEFAULT_GODRAY_GROUND_OPACITY_PERCENT, godrayController.setGroundOpacityPercent);
	setDebugSliderValue('godrayLowerAmountSlider', 'godrayLowerAmountValue', DEFAULT_GODRAY_LOWER_AMOUNT, String, godrayController.setBeamLowerAmount);
	setDebugSliderPercent('godraySpreadPercentSlider', 'godraySpreadPercentValue', DEFAULT_GODRAY_SPREAD_PERCENT, godrayController.setSpreadPercent);
	setDebugSliderPercent('godrayConvergencePercentSlider', 'godrayConvergencePercentValue', DEFAULT_GODRAY_CONVERGENCE_PERCENT, godrayController.setConvergencePercent);
	const godrayGroundColorPicker = document.getElementById('godrayGroundColorPicker');
	const godrayGroundColorValue = document.getElementById('godrayGroundColorValue');
	if (godrayGroundColorPicker) godrayGroundColorPicker.value = DEFAULT_GODRAY_GROUND_COLOR;
	if (godrayGroundColorValue) godrayGroundColorValue.textContent = DEFAULT_GODRAY_GROUND_COLOR;
	godrayController.setGroundColor(DEFAULT_GODRAY_GROUND_COLOR);

	updateCelShadingHint();
	updateDebugHint();
	updateGradientHint();
	updateCloudCookieDebugHint();
	updateVisibilityHints();
	godrayController.updateEffectsHints();
	shadowController.updateShadowHint();
	shadowController.updateShadowSoftnessHint();
	updateGridHint();
	updateOrbitRotateHint();
	updateCameraSwayHint();
	console.log('[DEBUG] Menu defaults reset');
}

// Combo Tiles Logging
function logComboTilesInfo() {
	logComboTilesInfoFromModule(createComboTileContext());
}

function clearComboMeshes() {
	clearComboMeshesFromModule(createComboTileContext());
}

function updateCameraZoomDisplay() {
	const zoomDisplay = document.getElementById('cameraZoomDisplay');
	if (!zoomDisplay) return;

	if (currentView !== 'pieces' && !cameraDistanceDebugVisible && !cameraPositionDebugVisible) {
		zoomDisplay.style.display = 'none';
		return;
	}

	zoomDisplay.style.display = 'block';

	let zoomValue;
	let shouldHideLabels = false;

	if (cameraMode === 'orthographic') {
		// For orthographic camera, show zoom property directly
		zoomValue = orthoCamera.zoom.toFixed(2);
		shouldHideLabels = parseFloat(zoomValue) < 1.6;
	} else {
		// For perspective camera, show distance to target
		const distance = camera.position.distanceTo(controls.target);
		zoomValue = distance.toFixed(2);
		shouldHideLabels = parseFloat(zoomValue) > 30;
	}

	const readoutParts = [];
	if (currentView === 'pieces' || cameraDistanceDebugVisible) {
		readoutParts.push(cameraMode === 'orthographic' ? `Camera zoom: ${zoomValue}` : `Camera distance: ${zoomValue}`);
	}
	if (cameraPositionDebugVisible) {
		const activeCamera = getActiveCamera();
		readoutParts.push(`Position: ${activeCamera.position.x.toFixed(2)}, ${activeCamera.position.y.toFixed(2)}, ${activeCamera.position.z.toFixed(2)}`);
		readoutParts.push(`Target: ${controls.target.x.toFixed(2)}, ${controls.target.y.toFixed(2)}, ${controls.target.z.toFixed(2)}`);
	}
	zoomDisplay.textContent = readoutParts.join(' | ');

	if (piecesView) {
		piecesView.setLabelsVisible(!shouldHideLabels);
	}
}

// --- Three.js Visualization ---
let scene, camera, orthoCamera, renderer, controls;
let postPipeline = null;
let animationLoop = null;
let cloudLayer = null;
let celestialSky = null;
let birdFlocks = null;
let waveQuadController = null;
let giProbeController = null;
let staticAOMapController = null;
let dayNightController = null;
const DEFAULT_BIRD_HEIGHT_PERCENT = 30;
const DEFAULT_EXPOSURE_PERCENT = 300;
let baseExposurePercent = DEFAULT_EXPOSURE_PERCENT;
const DEFAULT_STATIC_AO_ALTITUDE_PERCENT = 100;
const DEFAULT_STATIC_AO_FADE_HEIGHT = 1;
const DEFAULT_STATIC_AO_STRENGTH_PERCENT = 70;
const DEFAULT_STATIC_AO_LIGHT_INFLUENCE_PERCENT = 40;
const MIN_CAMERA_PITCH_DEGREES = 7.831;
const MAX_CAMERA_PITCH_DEGREES = 55.625;
const MIN_GENERATION_CAMERA_ALTITUDE = 0.409;
const MAX_GENERATION_CAMERA_ALTITUDE = 20.159;
const MIN_GENERATION_CAMERA_DISTANCE = 2.272;
const MAX_GENERATION_CAMERA_DISTANCE = 35.317;
const GENERATION_CAMERA_LATERAL_MARGIN = CELL_SIZE * 2;
const cellMeshes = [];
const gridLines = [];
const axisArrows = [];
const wfc = new WFC(GRID_WIDTH, GRID_HEIGHT, { shouldLogCellInfo });
let generationController = null;
let piecesView = null;
let tileRenderer = null;
let cellVisuals = null;
let currentView = 'generation'; // 'generation' or 'pieces'
let cameraMode = 'perspective'; // 'perspective' or 'orthographic'
let pointerInteraction = null;
let thirdPersonMode = null;
let collectibleSystem = null;
let viewController = null;
let savedView = null; // Stores the last saved view from localStorage

const cameraStates = createCameraStates(GRID_WIDTH, GRID_HEIGHT);

// --- Camera Helper Functions ---

// Get the currently active camera
function getActiveCamera() {
	return cameraMode === 'orthographic' ? orthoCamera : camera;
}

function cameraPitchDegreesToPolarRadians(pitchDegrees) {
	return THREE.MathUtils.degToRad(90 - pitchDegrees);
}

function constrainGenerationCameraBounds() {
	if (currentView !== 'generation' || cameraMode !== 'perspective') return;
	camera.position.y = THREE.MathUtils.clamp(camera.position.y, MIN_GENERATION_CAMERA_ALTITUDE, MAX_GENERATION_CAMERA_ALTITUDE);

	const minTargetX = -GENERATION_CAMERA_LATERAL_MARGIN;
	const maxTargetX = (GRID_WIDTH - 1) * CELL_SIZE + GENERATION_CAMERA_LATERAL_MARGIN;
	const minTargetZ = -GENERATION_CAMERA_LATERAL_MARGIN;
	const maxTargetZ = (GRID_HEIGHT - 1) * CELL_SIZE + GENERATION_CAMERA_LATERAL_MARGIN;
	const clampedTargetX = THREE.MathUtils.clamp(controls.target.x, minTargetX, maxTargetX);
	const clampedTargetZ = THREE.MathUtils.clamp(controls.target.z, minTargetZ, maxTargetZ);
	const targetDeltaX = clampedTargetX - controls.target.x;
	const targetDeltaZ = clampedTargetZ - controls.target.z;
	if (targetDeltaX === 0 && targetDeltaZ === 0) return;

	controls.target.x = clampedTargetX;
	controls.target.z = clampedTargetZ;
	camera.position.x += targetDeltaX;
	camera.position.z += targetDeltaZ;
}

function initThree() {
	scene = new THREE.Scene();
	scene.background = new THREE.Color(0x8ec9e6);
	scene.fog = new THREE.Fog(0x8ec9e6, 60, 220);
	tileRenderer = createTileRenderer({
		cellSize: CELL_SIZE,
		tileModelCache,
		createRandom: (namespace) => {
			const seed = getCurrentSeed();
			if (seed === null) throw new Error('expected current seed');
			return createSeededRandom(seed, namespace);
		},
		getUsePrimitiveShapes: () => usePrimitiveShapes,
		convertToToonMaterial,
		collectedInstances
	});
	waveQuadController = createWaveQuadController({
		scene,
		gridWidth: GRID_WIDTH,
		cellSize: CELL_SIZE,
		getWaveQuadModel: () => waveQuadModel,
		createWaveQuadMaterial,
		buildWaveQuadInstances,
		createRandom: (namespace) => {
			const seed = getCurrentSeed();
			if (seed === null) throw new Error('expected current seed');
			return createSeededRandom(seed, namespace);
		}
	});
	piecesView = createPiecesViewSystem({
		scene,
		tileDefs: TILE_DEFS,
		allTiles: ALL_TILES,
		tileModelCache,
		cellSize: CELL_SIZE,
		createTileMesh: tileRenderer.createTileMesh,
		getCurrentView: () => currentView,
		getCameraMode: () => cameraMode,
		getCamera: () => camera,
		getOrthoCamera: () => orthoCamera
	});
	cellVisuals = createCellVisuals({
		document,
		scene,
		wfc,
		cellMeshes,
		gridWidth: GRID_WIDTH,
		gridHeight: GRID_HEIGHT,
		cellSize: CELL_SIZE,
		tileGap: TILE_GAP,
		tileRenderer,
		piecesView,
		getGenerationController: () => generationController,
		createInstancedMeshes,
		getShadowsEnabled: () => shadowController.getEnabled(),
		isBillboardObject,
		getUsePrimitiveShapes: () => usePrimitiveShapes,
		waveQuadController,
		applyComboPatterns,
		ensurePiecesViewVisibility,
		clearComboMeshes,
		getEdgeDebugVisible: () => edgeDebugVisible,
		createEdgeDebugMeshes
	});

	camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 1000);
	camera.position.set(GRID_WIDTH, 20, GRID_HEIGHT + 10);
	camera.lookAt(GRID_WIDTH, 0, GRID_HEIGHT);

	// Create orthographic camera for top-down view
	const aspect = window.innerWidth / window.innerHeight;
	const orthoHeight = 50;
	const orthoWidth = orthoHeight * aspect;
	orthoCamera = new THREE.OrthographicCamera(
		-orthoWidth / 2, orthoWidth / 2,
		orthoHeight / 2, -orthoHeight / 2,
		0.1, 1000
	);
	orthoCamera.position.set(0, 20, 0);
	orthoCamera.lookAt(0, 0, 0);
	orthoCamera.updateProjectionMatrix();
	updateCameraZoomDisplay();

	renderer = new THREE.WebGLRenderer({ antialias: true });
	renderer.setSize(window.innerWidth, window.innerHeight);
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
	renderer.shadowMap.enabled = true;
	shadowController.updateShadowMapType();
	renderer.outputColorSpace = THREE.SRGBColorSpace;
	renderer.toneMapping = THREE.LinearToneMapping;
	renderer.toneMappingExposure = DEFAULT_EXPOSURE_PERCENT / 100;
	document.getElementById('canvas-container').appendChild(renderer.domElement);
	postPipeline = createPostPipeline({
		renderer,
		scene,
		getCamera: () => camera,
		getVignetteVisible: () => vignetteOverlayVisible,
		mapBounds: {
			minX: -CELL_SIZE,
			maxX: GRID_WIDTH * CELL_SIZE,
			minZ: -CELL_SIZE,
			maxZ: GRID_HEIGHT * CELL_SIZE,
			height: 80
		}
	});
	postPipeline.setGTAOVisible(gtaoVisible);
	giProbeController = createGIProbeController({
		scene,
		renderer,
		gridWidth: GRID_WIDTH,
		gridHeight: GRID_HEIGHT,
		cellSize: CELL_SIZE,
		updateHint
	});
	giProbeController.updateHints();
	staticAOMapController = createStaticAOMapController({
		scene,
		renderer,
		updateHint,
		shouldLogCellInfo,
		options: {
			enabled: staticAOMapEnabled,
			minX: -CELL_SIZE,
			maxX: GRID_WIDTH * CELL_SIZE,
			minZ: -CELL_SIZE,
			maxZ: GRID_HEIGHT * CELL_SIZE
		},
		// Share only the GTAO top-down colour map + bounds; the heightmap AO owns its own
		// style/tint selection so the two AO passes can be tuned independently.
		tintProvider: {
			getTopDownColorTexture: () => postPipeline.getTopDownUnlitColorTexture(),
			getTopDownMin: () => postPipeline.getTopDownMin(),
			getTopDownSize: () => postPipeline.getTopDownSize(),
			// World-space direction from the surface toward the sun, for the N.L AO softening.
			getSunDirection: () => sun ? new THREE.Vector3().copy(sun.position).sub(sun.target.position) : null
		}
	});

	controls = new OrbitControls(camera, renderer.domElement);
	controls.target.set(GRID_WIDTH - 1, 0, GRID_HEIGHT - 1);
	controls.minDistance = MIN_GENERATION_CAMERA_DISTANCE;
	controls.maxDistance = MAX_GENERATION_CAMERA_DISTANCE;
	controls.minPolarAngle = cameraPitchDegreesToPolarRadians(MAX_CAMERA_PITCH_DEGREES);
	controls.maxPolarAngle = cameraPitchDegreesToPolarRadians(MIN_CAMERA_PITCH_DEGREES);
	controls.autoRotate = orbitRotationEnabled;
	controls.autoRotateSpeed = orbitRotationEnabled ? 0.5 : 0;
	controls.update();

	// Load camera states from localStorage
	savedView = loadCameraStates(cameraStates);

	// Restore camera state for the current view (generation by default)
	viewController.restoreCameraState();
	constrainGenerationCameraBounds();

	// Save camera state whenever controls change (user interaction)
	controls.addEventListener('change', () => {
		constrainGenerationCameraBounds();
		viewController.saveCameraState();
		// Ensure orthographic camera projection is updated
		if (cameraMode === 'orthographic') {
			orthoCamera.updateProjectionMatrix();
		}
		updateCameraZoomDisplay();
	});
	controls.addEventListener('end', copyCameraDebugSnapshotOnRelease);

	// Lighting setup - matching FortressBattle approach
	const ambient = new THREE.AmbientLight(0xffffff, 0.65);
	scene.add(ambient);

	sun = new THREE.DirectionalLight(0xffffff, 2.0);
	sun.position.set(19, 25, -15);
	sun.castShadow = true;
	sun.shadow.mapSize.width = 4096 / 2;
	sun.shadow.mapSize.height = 4096 / 2;
	sun.shadow.camera.near = 0.1;
	sun.shadow.camera.far = 150;

	sun.shadow.bias = -0.0001;
	sun.shadow.normalBias = 0.02; // Normal-based bias to reduce shadow acne
	scene.add(sun);
	shadowController.updateShadowCamera();
	godrayController.init(scene);
	godrayController.generateFromSun();

	gridLines.push(...createGridLinesFromModule({ scene, gridWidth: GRID_WIDTH, gridHeight: GRID_HEIGHT, cellSize: CELL_SIZE, tileGap: TILE_GAP }));
	axisArrows.push(...createAxisArrowsFromModule({ scene }));
	// Set initial grid visibility
	setGridOverlayVisible({ gridLines, axisArrows, visible: gridVisible });
	cellVisuals.createGridMeshes();
	pointerInteraction.createHoverLabel();
	const cloudTexture = new THREE.TextureLoader().load('Textures/Noise-Clouds.png');
	cloudTexture.colorSpace = THREE.NoColorSpace;
	const cloudNormalTexture = new THREE.TextureLoader().load('Textures/Noise-Clouds-Normals.png');
	cloudNormalTexture.colorSpace = THREE.NoColorSpace;
	const moonTexture = new THREE.TextureLoader().load('Textures/Moon.png');
	const sunStreaksTexture = new THREE.TextureLoader().load('Textures/Sun-Streaks.png');
	initCloudCookie(cloudTexture);
	giProbeController.setCloudTexture(cloudTexture);
	cloudLayer = createCloudShadowLayer(scene, { cloudTexture, cloudNormalTexture, cloudHeight: 16 });
	celestialSky = createCelestialSky({
		scene,
		center: new THREE.Vector3(GRID_WIDTH - 1, 0, GRID_HEIGHT - 1),
		moonTexture,
		sunStreaksTexture,
		directionalLight: sun
	});
	celestialSky.setStarsVisible(starsVisible);
	celestialSky.setCometVisible(cometVisible);
	birdFlocks = createBirdFlocks(scene, { flockCount: 3 });
	cloudLayer.setHeightPercent(DEFAULT_CLOUD_HEIGHT_PERCENT);
	birdFlocks.setHeightPercent(DEFAULT_BIRD_HEIGHT_PERCENT);
	dayNightController = createDayNightController({
		scene,
		sun,
		ambient,
		renderer,
		godrayController,
		cloudLayer,
		cellVisuals,
		celestialSky,
		shadowController,
		center: new THREE.Vector3(GRID_WIDTH - 1, 0, GRID_HEIGHT - 1),
		baseExposurePercent
	});
	dayNightController.setTransitionLogsEnabled(shouldLogDayNightTransitions());
	dayNightController.applyTimeOfDay(initialTimeOfDay);
	const dayNightTimeSlider = document.getElementById('dayNightTimeSlider');
	const dayNightTimeValue = document.getElementById('dayNightTimeValue');
	if (dayNightTimeSlider) dayNightTimeSlider.value = timeOfDayToSliderValue(initialTimeOfDay);
	if (dayNightTimeValue) dayNightTimeValue.textContent = formatTimeOfDay(initialTimeOfDay);
	collectibleSystem = createCollectibleSystem({
		scene,
		wfc,
		cellMeshes,
		instancedMeshes,
		gridWidth: GRID_WIDTH,
		gridHeight: GRID_HEIGHT,
		cellSize: CELL_SIZE,
		getCurrentSeed,
		createRandom: (namespace) => {
			const seed = getCurrentSeed();
			if (seed === null) throw new Error('expected current seed');
			return createSeededRandom(seed, namespace);
		},
		getTimeOfDay: () => dayNightController.getTimeOfDay(),
		getCurrentView: () => currentView,
		getPlayerPosition: () => thirdPersonMode.getPlayerPosition()
	});
	thirdPersonMode = createThirdPersonMode({
		scene,
		getCamera: () => camera,
		getControls: () => controls,
		getCanvas: () => renderer.domElement,
		cellMeshes,
		instancedMeshes,
		gridWidth: GRID_WIDTH,
		gridHeight: GRID_HEIGHT,
		cellSize: CELL_SIZE,
		getCurrentView: () => currentView,
		updateHint
	});
	// Debug handle for automated tests / console tinkering.
	window.__landscapeDebug = { collectibleSystem, thirdPersonMode };
	animationLoop = createAnimationLoop({
		controls,
		isThirdPersonActive: () => thirdPersonMode.isActive(),
		updateThirdPerson: (dt) => thirdPersonMode.update(dt),
		updateCollectibles: (dt, time) => collectibleSystem.update(dt, time),
		cloudLayer,
		birdFlocks,
		getActiveCamera: () => (cameraMode === 'orthographic' && currentView === 'pieces' ? orthoCamera : camera),
		updateBillboards: () => updateBillboards({ cameraMode, currentView, orthoCamera, camera }),
		updateLiquidTime: (time) => {
			if (sharedLiquidMaterial?.userData?.liquidUniforms) {
				sharedLiquidMaterial.userData.liquidUniforms.uTime.value = time;
			}
		},
		updateWaveTime: (time) => waveQuadController.updateTime(time),
		updateCloudCookie,
		updateWind,
		updateHeightFog,
		getTimeScale: () => visualTimeScale,
		updateDayNight: (dt) => dayNightController.update(dt),
		updateCelestialSky: (dt, time) => celestialSky.update(dt, time),
		updateShadowCamera: shadowController.updateShadowCamera,
		updateGodrays: (dt, time, activeCamera) => godrayController.update(dt, time, activeCamera),
		applyCameraSway,
		prepareRender: () => giProbeController.prepareContributionRender(),
		render: (activeCamera, measure) => {
			// Heightmap AO samples the top-down colour map in the forward pass, so make
			// sure it is baked even when the GTAO composite (which usually bakes it) is off.
			if (postPipeline && staticAOMapController && staticAOMapController.getEnabled()) {
				measure('ensureTopDownColorMap', () => postPipeline.ensureTopDownColorMap());
			}
			measure('postPipeline', () => postPipeline.render(activeCamera, measure));
		},
		getCurrentView: () => currentView,
		getTileHoverInfoVisible: () => tileHoverInfoVisible,
		getGridVisible: () => gridVisible,
		updatePieceLabels: () => piecesView.updatePieceLabels(),
		updateHoverLabel: () => pointerInteraction.updateHoverLabel(),
		updateAxisLabels: () => updateAxisLabelsFromModule({ axisArrows, camera }),
		shouldLogPerformance: shouldLogCellInfo
	});
	animationLoop.start();
}

bindAppEvents({
	regenerateRandomSeed: () => {
		seedSlotController.clearActiveSeedSlot();
		const newSeed = Math.floor(originalRandom() * 0xFFFFFFFF);
		setSeed(newSeed);
		generationController.runCurrentSeedAtSpeed(generationController.getSelectedGenerationMode());
	},
	applyTypedSeed,
	applyAdjacentSeed,
	runCurrentSeedAtSpeed: (speed) => generationController.runCurrentSeedAtSpeed(speed),
	toggleView: () => {
		if (thirdPersonMode?.isActive()) thirdPersonMode.exit();
		viewController.toggleView();
	},
	toggleCamera: () => viewController.toggleCamera(),
	destroyInstance,
	onPointerDown: (event) => {
		if (thirdPersonMode?.isActive()) return;
		if (event.button === 0) dismissTutorialHint('orbit');
		if (event.button === 2) dismissTutorialHint('pan');
		pointerInteraction.onPointerDown(event);
	},
	onPointerMove: (event) => pointerInteraction.onPointerMove(event),
	onWheel: () => dismissTutorialHint('zoom'),
	onResize: createResizeHandler({
		getCamera: () => camera,
		getOrthoCamera: () => orthoCamera,
		getRenderer: () => renderer,
		getPostPipeline: () => postPipeline,
		updateCameraZoomDisplay
	})
});

// Export the generated map as GLB (visual) + JSON (grid logic) for game engines like Godot
function downloadBlob(blob, filename) {
	const link = document.createElement('a');
	link.href = URL.createObjectURL(blob);
	link.download = filename;
	link.click();
	setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

async function exportMapForGodot() {
	if (!wfc.isDone) {
		console.warn('Map generation is not finished yet - export may be incomplete.');
	}

	const { GLTFExporter } = await import('./vendor/three/examples/jsm/exporters/GLTFExporter.js');

	const root = new THREE.Group();
	root.name = 'GeneratedMap';
	cellMeshes.forEach((meshData) => {
		if (!meshData.content) return;
		root.add(meshData.group.clone(true));
	});

	// grid spacing as actually rendered (cellSize + tileGap)
	const spacing = cellMeshes.length > 1
		? cellMeshes[1].group.position.x - cellMeshes[0].group.position.x
		: CELL_SIZE;

	const sites = {};
	wfc.grid.forEach(cell => {
		if (cell.tile?.name === 'SiteA') sites.A = { x: cell.x, y: cell.y };
		if (cell.tile?.name === 'SiteB') sites.B = { x: cell.x, y: cell.y };
	});

	const seed = getCurrentSeed();
	const mapData = {
		generator: 'little-landscapes',
		theme: wfc.layoutMode === 'dust2' ? 'cs2' : 'default',
		seed,
		gridWidth: GRID_WIDTH,
		gridHeight: GRID_HEIGHT,
		cellSize: CELL_SIZE,
		cellSpacing: spacing,
		axes: 'x = grid x * cellSpacing, z = grid y * cellSpacing, y = up',
		sites,
		cells: wfc.grid.map(cell => ({
			x: cell.x,
			y: cell.y,
			tile: cell.tile ? cell.tile.name : null,
			rotation: cell.tile ? cell.tile.rotation : 0
		}))
	};
	downloadBlob(new Blob([JSON.stringify(mapData, null, '\t')], { type: 'application/json' }), `map_${seed}.json`);

	const exporter = new GLTFExporter();
	exporter.parse(root, (result) => {
		downloadBlob(new Blob([result], { type: 'model/gltf-binary' }), `map_${seed}.glb`);
		console.log(`Exported map_${seed}.glb + map_${seed}.json`);
	}, (error) => {
		console.error('GLB export failed:', error);
	}, { binary: true });
}

// Start
async function init() {
	initThree();

	// Initialize toon materials (gradient map already created globally)
	updateCelShadingHint();
	updateGradientHint();
	updateCloudCookieDebugHint();
	updateVisibilityHints();
	godrayController.updateEffectsHints();
	shadowController.updateShadowHint();
	shadowController.updateShadowSoftnessHint();
	updateGridHint();
	updateOrbitRotateHint();
	updateCameraSwayHint();

	// Load tile models before first render (?theme=cs2 switches to the desert tile set)
	const isCs2Theme = new URLSearchParams(window.location.search).get('theme') === 'cs2';
	const tileTheme = isCs2Theme
		? { glbPath: 'CS2Tiles.glb', atlasPath: 'Textures/CS2-Atlas.png' }
		: {};
	if (isCs2Theme) {
		// The CS2 tile set has no combo (2x2 / seqN) models - placing combos would leave holes
		const comboToggle = document.getElementById('comboTilesToggle');
		if (comboToggle) comboToggle.checked = false;
		// The vertical gradient tint is tuned for green grass; on pale sand it reads as stains
		if (verticalGradientEnabled) toggleVerticalGradient();
		// Generate with the fixed Dust2-style skeleton (A/B sites, three lanes)
		wfc.layoutMode = 'dust2';
	}
	await loadTileModels({ applyLandscapeMaterial, shouldLogCellInfo, ...tileTheme });
	await collectibleSystem.loadModels();

	document.getElementById('exportMapButton')?.addEventListener('click', exportMapForGodot);

	piecesView.create();

	// If the saved view was pieces, switch to pieces view now that it's created
	if (savedView === 'pieces') {
		viewController.toggleView();
	}

	// Debug: Log tile statistics
	if (shouldLogCellInfo()) {
		console.log(`WFC initialized with ${ALL_TILES.length} tile variants from ${TILE_DEFS.length} base tiles`);
	}

	wfc.preseed();

	// Check if we should stop after pre-generation (read checkbox state directly)
	const stopAfterPreGen = document.getElementById('stopAfterPreGenToggle').checked;
	if (stopAfterPreGen) {
		wfc.isDone = true;
		console.log('Stopped after pre-generation phase');
	}

	if (stopAfterPreGen) {
		cellVisuals.updateVisuals();
		generationController.markGenerationDone();
	} else {
		generationController.runCurrentSeedAtSpeed(DEFAULT_GENERATION_MODE);
	}
	updateCameraZoomDisplay();
}

generationController = createGenerationController({
	wfc,
	gridWidth: GRID_WIDTH,
	gridHeight: GRID_HEIGHT,
	getCurrentSeed,
	setSeed,
	updateVisuals: () => cellVisuals.updateVisuals(),
	clearInstancedMeshes,
	resetPlacementLimits: () => tileRenderer.resetPlacementLimits(),
	getStopAfterPreGen: () => document.getElementById('stopAfterPreGenToggle').checked,
	resetCellMeshes: () => cellVisuals.resetCellMeshes(),
	onGenerationReset: () => {
		if (giProbeController) giProbeController.handleGenerationReset();
		if (postPipeline) postPipeline.markTopDownColorMapDirty();
		if (staticAOMapController) staticAOMapController.handleGenerationReset();
	},
	onGenerationDone: () => {
		applyWaterVisibility();
		if (collectibleSystem) collectibleSystem.rebuild();
		if (godrayController) godrayController.generateFromSun();
		if (dayNightController) dayNightController.applyTimeOfDay(dayNightController.getTimeOfDay(), { preserveStarTransition: true });
		if (giProbeController) giProbeController.handleGenerationDone();
		if (postPipeline) postPipeline.markTopDownColorMapDirty();
		if (staticAOMapController) staticAOMapController.handleGenerationDone();
	}
});

seedSlotController = createSeedSlotController({
	getCurrentSeed,
	setSeed,
	loadSeedSlots,
	saveSeedSlots,
	maxSeedSlots: MAX_SEED_SLOTS,
	defaultGenerationMode: DEFAULT_GENERATION_MODE,
	runCurrentSeedAtSpeed: generationController.runCurrentSeedAtSpeed
});

pointerInteraction = createPointerInteraction({
	wfc,
	allTiles: ALL_TILES,
	cellMeshes,
	getCamera: () => camera,
	getActiveCamera,
	getCurrentView: () => currentView,
	getTileHoverInfoVisible: () => tileHoverInfoVisible,
	updateVisuals: () => cellVisuals.updateVisuals()
});

viewController = createViewController({
	cameraStates,
	getCamera: () => camera,
	getOrthoCamera: () => orthoCamera,
	getControls: () => controls,
	cellMeshes,
	gridLines,
	axisArrows,
	getPiecesGroup: () => piecesView.getPiecesGroup(),
	getPieceLabels: () => piecesView.getPieceLabels(),
	getCurrentView: () => currentView,
	setCurrentView: (view) => { currentView = view; },
	getCameraMode: () => cameraMode,
	setCameraMode: (mode) => { cameraMode = mode; },
	getGridVisible: () => gridVisible,
	getUsePrimitiveShapes: () => usePrimitiveShapes,
	setTerrainSkirtVisible: (visible) => cellVisuals.setTerrainSkirtVisible(visible),
	hideInstancedMeshes,
	showInstancedMeshes: () => {
		showInstancedMeshes();
		applyWaterVisibility();
	},
	hideComboMeshes,
	showComboMeshes,
	hideHoverLabel: pointerInteraction.hideHoverLabel,
	updateCameraZoomDisplay,
	updateDeckStats: () => piecesView.updateDeckStats(wfc),
	ensurePiecesViewVisibility
});

bindGlobalKeyboardShortcuts({
	loadAdjacentSeed: seedSlotController.loadAdjacentSeed,
	clearActiveSeedSlot: seedSlotController.clearActiveSeedSlot,
	originalRandom,
	setSeed,
	getSelectedGenerationMode: generationController.getSelectedGenerationMode,
	runCurrentSeedAtSpeed: generationController.runCurrentSeedAtSpeed,
	toggleVisualTimeScale,
	toggleShadows: shadowController.toggleShadows,
	toggleShadowSoftness: shadowController.toggleShadowSoftness,
	toggleGrid,
	toggleDebugMode,
	toggleEdgeDebug,
	logComboTilesInfo
});

init();

bindDebugControlEvents({
	switchCelShadingMode,
	toggleShadows: shadowController.toggleShadows,
	toggleShadowSoftness: shadowController.toggleShadowSoftness,
	toggleGrid,
	toggleDebugMode,
	toggleEdgeDebug,
	toggleVerticalGradient,
	toggleCloudCookieDebug,
	toggleBirdsVisible,
	toggleSkyCloudVisible,
	toggleCloudShadowVisible,
	toggleWaterVisible,
	toggleGodraysVisible,
	toggleVignetteOverlayVisible,
	toggleStarsVisible,
	toggleCometVisible,
	toggleTileHoverInfoVisible,
	toggleCameraAngleToast,
	toggleCameraDistanceDebug,
	toggleCameraPositionDebug,
	toggleDefaultSeedLog,
	toggleWaterGlintsVisible,
	toggleTerrainSkirtMaterial,
	toggleGIProbes: () => giProbeController.toggleEnabled(),
	toggleGIProbeHelper: () => giProbeController.toggleHelper(),
	toggleGIContribution: () => giProbeController.toggleContribution(),
	toggleStaticAOMap,
	toggleStaticAOMapPreview: () => staticAOMapController.togglePreview(),
	bakeStaticAOMap: () => staticAOMapController.bake(),
	setStaticAOAltitudePercent,
	setStaticAOFadeHeight,
	setStaticAOStrengthPercent,
	setStaticAOLightInfluencePercent,
	setHeightFogMorningStrengthPercent: setHeightFogMorningStrengthPercentFromSlider,
	setHeightFogDayStrengthPercent: setHeightFogDayStrengthPercentFromSlider,
	setHeightFogEveningStrengthPercent: setHeightFogEveningStrengthPercentFromSlider,
	setHeightFogNightStrengthPercent: setHeightFogNightStrengthPercentFromSlider,
	setHeightFogBottomY: setHeightFogBottomYFromSlider,
	setHeightFogTopY: setHeightFogTopYFromSlider,
	setHeightFogNoiseAmountPercent: setHeightFogNoiseAmountPercentFromSlider,
	setHeightFogNoiseScalePercent: setHeightFogNoiseScalePercentFromSlider,
	setHeightFogDriftPercent: setHeightFogDriftPercentFromSlider,
	setDistanceFogDayIntensityPercent: setDistanceFogDayIntensityPercentFromSlider,
	setDistanceFogNightIntensityPercent: setDistanceFogNightIntensityPercentFromSlider,
	setDistanceFogDayFar: setDistanceFogDayFarFromSlider,
	setDistanceFogNightFar: setDistanceFogNightFarFromSlider,
	toggleGTAO,
	setGTAOStyle: mode => { if (postPipeline) postPipeline.setGTAOStyle(mode); },
	setGTAOStyleTint: (mode, tint) => { if (postPipeline) postPipeline.setGTAOStyleTint(mode, tint); },
	getGTAOStyle: () => postPipeline.getGTAOStyle(),
	setStaticAOStyle: mode => { if (staticAOMapController) staticAOMapController.setStyle(mode); },
	setStaticAOStyleTint: (mode, tint) => { if (staticAOMapController) staticAOMapController.setStyleTint(mode, tint); },
	getStaticAOStyle: () => staticAOMapController.getStyle(),
	cycleGTAODebugView: () => postPipeline ? postPipeline.cycleGTAODebugView() : 'off',
	toggleOrbitRotation,
	toggleCameraSway,
	logComboTilesInfo,
	runCurrentSeedAtSpeed: generationController.runCurrentSeedAtSpeed,
	toggleGodrayGroundVisible,
	toggleGodrayDebugVisible,
	toggleGodrayGroundNoiseOnly,
	resetDebugMenuDefaults,
	setExposurePercent,
	setBirdHeightPercent: percent => birdFlocks.setHeightPercent(percent),
	setCloudHeightPercent: percent => cloudLayer.setHeightPercent(percent),
	setSkyCloudOpacityPercent: percent => cloudLayer.setOpacityPercent(percent),
	setSkyCloudLayerCount: count => cloudLayer.setLayerCount(count),
	setSkyCloudLayerSpacingPercent: percent => cloudLayer.setLayerSpacingPercent(percent),
	setSkyCloudRimLightPercent: percent => cloudLayer.setRimLightPercent(percent),
	setSkyCloudBottomColor: color => cloudLayer.setBottomColor(color),
	setSkyCloudTopColor: color => cloudLayer.setTopColor(color),
	setCloudCookieIntensityPercent,
	setCloudScalePercent,
	setCloudCookieTintColor,
	setSunGlowIntensityPercent,
	setSunGlowColor,
	setSunStreaksIntensityPercent,
	setSunStreaksColor,
	setNightRimViewSidePercent: setNightRimViewSidePercentFromSlider,
	setNightRimViewUpPercent: setNightRimViewUpPercentFromSlider,
	setGodrayOpacityPercent: godrayController.setOpacityPercent,
	setGodrayGroundOpacityPercent: godrayController.setGroundOpacityPercent,
	setGodrayLowerAmount: godrayController.setBeamLowerAmount,
	setGodraySpreadPercent: godrayController.setSpreadPercent,
	setGodrayConvergencePercent: godrayController.setConvergencePercent,
	setGodrayGroundColor: godrayController.setGroundColor,
	setTimeOfDay: setTimeOfDayFromSliderValue,
	setDayNightAnimationEnabled,
	setDayNightTransitionLogsEnabled,
	toggleDayNightAnimation,
	toggleComboTiles
});

resetHeightFogDebugControls();
