import { GTAO_STYLES } from './PostPipeline.js';
import { HEIGHTMAP_AO_STYLES } from './StaticAOMapController.js';

const UI_STORAGE_KEY = 'WFC_UI_SETTINGS';
const DEBUG_SECTION_STORAGE_KEY = 'WFC_DEBUG_SECTION_COLLAPSE';
const DEBUG_TWEAKABLE_GROUP_STORAGE_KEY = 'WFC_DEBUG_TWEAKABLE_GROUP_COLLAPSE';

function loadStoredUISettings() {
	const stored = localStorage.getItem(UI_STORAGE_KEY);
	if (!stored) return {};
	try {
		const settings = JSON.parse(stored);
		if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return {};
		return settings;
	} catch (error) {
		console.error('Failed to load UI settings', error);
		return {};
	}
}

export function updateHint(hintId, text, color = 'var(--text-cream)') {
	const hintElement = document.getElementById(hintId);
	if (hintElement) {
		const stateMatch = text.match(/^(.*) (on|off)$/i);
		if (stateMatch) {
			const stateColor = stateMatch[2].toLowerCase() === 'on' ? 'var(--state-on)' : 'var(--state-off)';
			hintElement.innerHTML = `<span style='color:var(--text-cream); font-weight:bold'>${stateMatch[1]} <span style='color:${stateColor}'>${stateMatch[2]}</span></span>`;
		} else {
			hintElement.innerHTML = `<span style='color:${color}; font-weight:bold'>${text}</span>`;
		}
	}
}

function colorComponentToHex(component) {
	return Math.round(component * 255).toString(16).padStart(2, '0');
}

function tintToHex(tint) {
	return `#${tint.map(colorComponentToHex).join('')}`;
}

function hexToTint(hex) {
	const red = parseInt(hex.slice(1, 3), 16) / 255;
	const green = parseInt(hex.slice(3, 5), 16) / 255;
	const blue = parseInt(hex.slice(5, 7), 16) / 255;
	return [red, green, blue];
}

function updateAOStyleSelection(buttonDefinitions, mode) {
	buttonDefinitions.forEach((buttonDefinition) => {
		document.getElementById(buttonDefinition.id).classList.toggle('active', buttonDefinition.mode === mode);
	});
}

export function loadUISettings() {
	const settings = loadStoredUISettings();
	if (Object.hasOwn(settings, 'stopAfterPreGen')) {
		document.getElementById('stopAfterPreGenToggle').checked = settings.stopAfterPreGen;
	}
	if (Object.hasOwn(settings, 'logCellInfo')) {
		document.getElementById('logCellInfoToggle').checked = settings.logCellInfo;
	}
	if (Object.hasOwn(settings, 'dayNightLogs')) {
		document.getElementById('dayNightLogsToggle').checked = settings.dayNightLogs;
	}
	return settings;
}

export function saveUISettings(overrides = {}) {
	const previousSettings = loadStoredUISettings();
	const settings = {
		...previousSettings,
		stopAfterPreGen: document.getElementById('stopAfterPreGenToggle').checked,
		logCellInfo: document.getElementById('logCellInfoToggle').checked,
		dayNightLogs: document.getElementById('dayNightLogsToggle').checked,
		...overrides
	};
	localStorage.setItem(UI_STORAGE_KEY, JSON.stringify(settings));
}

export function shouldLogCellInfo() {
	return document.getElementById('logCellInfoToggle').checked;
}

function updateExtraLogsHint() {
	const enabled = shouldLogCellInfo();
	updateHint('extra-logs-hint', `Extra logs ${enabled ? 'on' : 'off'}`);
}

export function shouldLogDayNightTransitions() {
	return document.getElementById('dayNightLogsToggle').checked;
}

function updateDayNightLogsHint() {
	const enabled = shouldLogDayNightTransitions();
	updateHint('day-night-logs-hint', `Day night logs ${enabled ? 'on' : 'off'}`);
}

function loadStoredCollapseStates(storageKey, label) {
	const stored = localStorage.getItem(storageKey);
	if (!stored) return {};
	try {
		return JSON.parse(stored);
	} catch (error) {
		console.error(`Failed to load ${label} states`, error);
		return {};
	}
}

function saveStoredCollapseStates(storageKey, states) {
	localStorage.setItem(storageKey, JSON.stringify(states));
}

function loadDebugSectionStates() {
	return loadStoredCollapseStates(DEBUG_SECTION_STORAGE_KEY, 'debug section');
}

function saveDebugSectionStates(states) {
	saveStoredCollapseStates(DEBUG_SECTION_STORAGE_KEY, states);
}

function loadDebugTweakableGroupStates() {
	return loadStoredCollapseStates(DEBUG_TWEAKABLE_GROUP_STORAGE_KEY, 'debug tweakable group');
}

function saveDebugTweakableGroupStates(states) {
	saveStoredCollapseStates(DEBUG_TWEAKABLE_GROUP_STORAGE_KEY, states);
}

function bindDebugSectionCollapse() {
	const states = loadDebugSectionStates();
	document.querySelectorAll('#debugToolkitPanel .debug-toolkit-section').forEach((section, index) => {
		const title = section.querySelector(':scope > .debug-toolkit-section-title');
		if (!title || title.querySelector('.debug-toolkit-section-collapse')) return;
		const titleText = title.textContent.trim();
		const sectionKey = titleText || `section-${index}`;
		const label = document.createElement('span');
		label.textContent = titleText;
		const button = document.createElement('button');
		button.type = 'button';
		button.className = 'debug-toolkit-section-collapse';
		button.setAttribute('aria-label', `Collapse ${titleText}`);
		title.textContent = '';
		title.append(label, button);

		function setCollapsed(collapsed) {
			section.classList.toggle('collapsed', collapsed);
			button.textContent = collapsed ? '+' : '-';
			button.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
		}

		const collapsedByDefault = sectionKey === 'Logging' || sectionKey === 'Tweakables';
		const collapsed = Object.hasOwn(states, sectionKey) ? Boolean(states[sectionKey]) : collapsedByDefault;
		setCollapsed(collapsed);
		button.addEventListener('click', () => {
			const collapsed = !section.classList.contains('collapsed');
			states[sectionKey] = collapsed;
			saveDebugSectionStates(states);
			setCollapsed(collapsed);
		});
	});
}

function bindDebugTweakableGroupCollapse() {
	const states = loadDebugTweakableGroupStates();
	document.querySelectorAll('#debugToolkitPanel .tw-group').forEach((group, index) => {
		const title = group.querySelector(':scope > .debug-toolkit-subtitle');
		if (!title || title.querySelector('.debug-toolkit-section-collapse')) return;
		const titleText = title.textContent.trim();
		const groupKey = titleText || `tweakable-group-${index}`;
		const label = document.createElement('span');
		label.textContent = titleText;
		const button = document.createElement('button');
		button.type = 'button';
		button.className = 'debug-toolkit-section-collapse';
		button.setAttribute('aria-label', `Collapse ${titleText}`);
		title.textContent = '';
		title.append(label, button);

		function setCollapsed(collapsed) {
			group.classList.toggle('collapsed', collapsed);
			button.textContent = collapsed ? '+' : '-';
			button.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
		}

		const collapsed = Object.hasOwn(states, groupKey) ? Boolean(states[groupKey]) : false;
		setCollapsed(collapsed);
		button.addEventListener('click', () => {
			const collapsed = !group.classList.contains('collapsed');
			states[groupKey] = collapsed;
			saveDebugTweakableGroupStates(states);
			setCollapsed(collapsed);
		});
	});
}

export function bindDebugControlEvents(handlers) {
	bindDebugSectionCollapse();
	bindDebugTweakableGroupCollapse();
	updateExtraLogsHint();
	updateDayNightLogsHint();
	document.getElementById('celShadingButton').addEventListener('click', handlers.switchCelShadingMode);
	document.getElementById('shadowButton').addEventListener('click', handlers.toggleShadows);
	document.getElementById('shadowSoftnessButton').addEventListener('click', handlers.toggleShadowSoftness);
	document.getElementById('gridToggleButton').addEventListener('click', handlers.toggleGrid);
	document.getElementById('debugToggleButton').addEventListener('click', handlers.toggleDebugMode);
	document.getElementById('edgeDebugButton').addEventListener('click', handlers.toggleEdgeDebug);
	document.getElementById('gradientToggleButton').addEventListener('click', handlers.toggleVerticalGradient);
	document.getElementById('cloudCookieDebugButton').addEventListener('click', handlers.toggleCloudCookieDebug);
	document.getElementById('birdsVisibilityButton').addEventListener('click', handlers.toggleBirdsVisible);
	document.getElementById('cloudVisibilityButton').addEventListener('click', handlers.toggleSkyCloudVisible);
	document.getElementById('cloudShadowVisibilityButton').addEventListener('click', handlers.toggleCloudShadowVisible);
	document.getElementById('waterVisibilityButton').addEventListener('click', handlers.toggleWaterVisible);
	document.getElementById('godraysVisibilityButton').addEventListener('click', handlers.toggleGodraysVisible);
	document.getElementById('vignetteVisibilityButton').addEventListener('click', handlers.toggleVignetteOverlayVisible);
	document.getElementById('starsVisibilityButton').addEventListener('click', handlers.toggleStarsVisible);
	document.getElementById('cometVisibilityButton').addEventListener('click', handlers.toggleCometVisible);
	document.getElementById('tileHoverInfoButton').addEventListener('click', handlers.toggleTileHoverInfoVisible);
	document.getElementById('cameraAngleToastButton').addEventListener('click', handlers.toggleCameraAngleToast);
	document.getElementById('cameraDistanceDebugButton').addEventListener('click', handlers.toggleCameraDistanceDebug);
	document.getElementById('cameraPositionDebugButton').addEventListener('click', handlers.toggleCameraPositionDebug);
	document.getElementById('defaultSeedLogButton').addEventListener('click', handlers.toggleDefaultSeedLog);
	document.getElementById('orbitRotateButton').addEventListener('click', handlers.toggleOrbitRotation);
	document.getElementById('cameraSwayButton').addEventListener('click', handlers.toggleCameraSway);
	document.getElementById('logCombosButton').addEventListener('click', handlers.logComboTilesInfo);
	document.getElementById('instantButton').addEventListener('click', () => handlers.runCurrentSeedAtSpeed('instant'));
	document.getElementById('godrayGroundButton').addEventListener('click', handlers.toggleGodrayGroundVisible);
	document.getElementById('godrayDebugButton').addEventListener('click', handlers.toggleGodrayDebugVisible);
	document.getElementById('godrayNoiseButton').addEventListener('click', handlers.toggleGodrayGroundNoiseOnly);
	document.getElementById('waterGlintsButton').addEventListener('click', handlers.toggleWaterGlintsVisible);
	document.getElementById('terrainSkirtMaterialButton').addEventListener('click', handlers.toggleTerrainSkirtMaterial);
	document.getElementById('staticAOMapButton').addEventListener('click', handlers.toggleStaticAOMap);
	document.getElementById('staticAOPreviewButton').addEventListener('click', handlers.toggleStaticAOMapPreview);
	document.getElementById('staticAOBakeButton').addEventListener('click', handlers.bakeStaticAOMap);
	document.getElementById('staticAOAltitudePercentSlider').addEventListener('input', function () {
		const percent = Number(this.value);
		document.getElementById('staticAOAltitudePercentValue').textContent = `${percent}%`;
		handlers.setStaticAOAltitudePercent(percent);
	});
	document.getElementById('staticAOFadeHeightSlider').addEventListener('input', function () {
		const fadeHeight = Number(this.value);
		document.getElementById('staticAOFadeHeightValue').textContent = `${fadeHeight}`;
		handlers.setStaticAOFadeHeight(fadeHeight);
	});
	document.getElementById('staticAOStrengthPercentSlider').addEventListener('input', function () {
		const percent = Number(this.value);
		document.getElementById('staticAOStrengthPercentValue').textContent = `${percent}%`;
		handlers.setStaticAOStrengthPercent(percent);
	});
	document.getElementById('staticAOLightInfluencePercentSlider').addEventListener('input', function () {
		const percent = Number(this.value);
		document.getElementById('staticAOLightInfluencePercentValue').textContent = `${percent}%`;
		handlers.setStaticAOLightInfluencePercent(percent);
	});
	document.getElementById('giProbesButton').addEventListener('click', handlers.toggleGIProbes);
	document.getElementById('giProbeHelperButton').addEventListener('click', handlers.toggleGIProbeHelper);
	document.getElementById('giContributionButton').addEventListener('click', handlers.toggleGIContribution);
	document.getElementById('gtaoButton').addEventListener('click', handlers.toggleGTAO);
	document.getElementById('topGtaoButton').addEventListener('click', handlers.toggleGTAO);
	document.getElementById('topStaticAOButton').addEventListener('click', handlers.toggleStaticAOMap);
	const setupAOStyleGroup = (buttonDefs, styles, onSelect, onTint, getCurrentMode, titlePrefix) => {
		buttonDefs.forEach(({ id, mode }) => {
			const button = document.getElementById(id);
			if (!button) return;
			const style = styles[mode];
			button.title = `${titlePrefix}: ${style.label}`;
			let colorInput = null;
			if (style.editableTint) {
				colorInput = document.createElement('input');
				colorInput.type = 'color';
				colorInput.value = tintToHex(style.tint);
				colorInput.style.display = 'none';
				button.style.backgroundColor = colorInput.value;
				button.insertAdjacentElement('afterend', colorInput);

				colorInput.addEventListener('input', () => {
					const tint = hexToTint(colorInput.value);
					button.style.backgroundColor = colorInput.value;
					onTint(mode, tint);
					onSelect(mode);
					updateAOStyleSelection(buttonDefs, mode);
				});
			} else if (mode === 0) {
				button.style.backgroundColor = tintToHex(style.tint);
			}

			button.addEventListener('click', () => {
				onSelect(mode);
				updateAOStyleSelection(buttonDefs, mode);
				if (colorInput) colorInput.click();
			});
		});
		updateAOStyleSelection(buttonDefs, getCurrentMode());
	};
	setupAOStyleGroup(
		[
			{ id: 'gtaoStyleMultiplyButton', mode: 0 },
			{ id: 'gtaoStyleColoredButton', mode: 1 },
			{ id: 'gtaoStyleArtisticButton', mode: 2 }
		],
		GTAO_STYLES, handlers.setGTAOStyle, handlers.setGTAOStyleTint, handlers.getGTAOStyle, 'GTAO style'
	);
	setupAOStyleGroup(
		[
			{ id: 'staticAOStyleMultiplyButton', mode: 0 },
			{ id: 'staticAOStyleColoredButton', mode: 1 },
			{ id: 'staticAOStyleArtisticButton', mode: 2 }
		],
		HEIGHTMAP_AO_STYLES, handlers.setStaticAOStyle, handlers.setStaticAOStyleTint, handlers.getStaticAOStyle, 'Heightmap AO style'
	);
	document.getElementById('gtaoDebugViewButton').addEventListener('click', () => {
		const label = handlers.cycleGTAODebugView();
		const off = label === 'off';
		document.getElementById('gtao-debug-hint').innerHTML =
			`AO buffer <span style="color:${off ? 'var(--state-off)' : 'var(--state-on)'}">${label}</span>`;
		document.getElementById('topDownDebugLegend').classList.toggle('visible', label.startsWith('Topdown'));
	});
	document.getElementById('debugDefaultsResetButton').addEventListener('click', handlers.resetDebugMenuDefaults);
	document.getElementById('logCellInfoButton').addEventListener('click', () => {
		const toggle = document.getElementById('logCellInfoToggle');
		toggle.checked = !toggle.checked;
		saveUISettings();
		updateExtraLogsHint();
	});
	document.getElementById('dayNightLogsButton').addEventListener('click', () => {
		const toggle = document.getElementById('dayNightLogsToggle');
		toggle.checked = !toggle.checked;
		saveUISettings();
		updateDayNightLogsHint();
		handlers.setDayNightTransitionLogsEnabled(toggle.checked);
	});
	document.getElementById('exposurePercentSlider').addEventListener('input', function () {
		const percent = Number(this.value);
		document.getElementById('exposurePercentValue').textContent = `${percent}%`;
		handlers.setExposurePercent(percent);
	});
	document.getElementById('dayNightTimeSlider').addEventListener('input', function () {
		const value = Number(this.value);
		handlers.setDayNightAnimationEnabled(false);
		document.getElementById('dayNightTimeValue').textContent = handlers.setTimeOfDay(value);
		saveUISettings({ timeOfDay: value / 1000 });
	});
	document.getElementById('dayNightAnimateButton').addEventListener('click', function () {
		handlers.toggleDayNightAnimation();
	});
	document.getElementById('birdHeightPercentSlider').addEventListener('input', function () {
		const percent = Number(this.value);
		document.getElementById('birdHeightPercentValue').textContent = `${percent}%`;
		handlers.setBirdHeightPercent(percent);
	});
	document.getElementById('cloudHeightPercentSlider').addEventListener('input', function () {
		const percent = Number(this.value);
		document.getElementById('cloudHeightPercentValue').textContent = `${percent}%`;
		handlers.setCloudHeightPercent(percent);
	});
	document.getElementById('skyCloudOpacityPercentSlider').addEventListener('input', function () {
		const percent = Number(this.value);
		document.getElementById('skyCloudOpacityPercentValue').textContent = `${percent}%`;
		handlers.setSkyCloudOpacityPercent(percent);
	});
	document.getElementById('skyCloudLayerCountSlider').addEventListener('input', function () {
		const count = Number(this.value);
		document.getElementById('skyCloudLayerCountValue').textContent = String(count);
		handlers.setSkyCloudLayerCount(count);
	});
	document.getElementById('skyCloudLayerSpacingPercentSlider').addEventListener('input', function () {
		const percent = Number(this.value);
		document.getElementById('skyCloudLayerSpacingPercentValue').textContent = `${percent}%`;
		handlers.setSkyCloudLayerSpacingPercent(percent);
	});
	document.getElementById('skyCloudRimLightPercentSlider').addEventListener('input', function () {
		const percent = Number(this.value);
		document.getElementById('skyCloudRimLightPercentValue').textContent = `${percent}%`;
		handlers.setSkyCloudRimLightPercent(percent);
	});
	document.getElementById('skyCloudBottomColorPicker').addEventListener('input', function () {
		document.getElementById('skyCloudBottomColorValue').textContent = this.value;
		handlers.setSkyCloudBottomColor(this.value);
	});
	document.getElementById('skyCloudTopColorPicker').addEventListener('input', function () {
		document.getElementById('skyCloudTopColorValue').textContent = this.value;
		handlers.setSkyCloudTopColor(this.value);
	});
	document.getElementById('cloudMaskIntensityPercentSlider').addEventListener('input', function () {
		const percent = Number(this.value);
		document.getElementById('cloudMaskIntensityPercentValue').textContent = `${percent}%`;
		handlers.setCloudCookieIntensityPercent(percent);
	});
	document.getElementById('cloudScalePercentSlider').addEventListener('input', function () {
		const percent = Number(this.value);
		document.getElementById('cloudScalePercentValue').textContent = `${percent}%`;
		handlers.setCloudScalePercent(percent);
	});
	document.getElementById('cloudShadowTintPicker').addEventListener('input', function () {
		document.getElementById('cloudShadowTintValue').textContent = this.value;
		handlers.setCloudCookieTintColor(this.value);
	});
	document.getElementById('sunGlowIntensityPercentSlider').addEventListener('input', function () {
		const percent = Number(this.value);
		document.getElementById('sunGlowIntensityPercentValue').textContent = `${percent}%`;
		handlers.setSunGlowIntensityPercent(percent);
	});
	document.getElementById('sunGlowColorPicker').addEventListener('input', function () {
		document.getElementById('sunGlowColorValue').textContent = this.value;
		handlers.setSunGlowColor(this.value);
	});
	document.getElementById('sunStreaksIntensityPercentSlider').addEventListener('input', function () {
		const percent = Number(this.value);
		document.getElementById('sunStreaksIntensityPercentValue').textContent = `${percent}%`;
		handlers.setSunStreaksIntensityPercent(percent);
	});
	document.getElementById('sunStreaksColorPicker').addEventListener('input', function () {
		document.getElementById('sunStreaksColorValue').textContent = this.value;
		handlers.setSunStreaksColor(this.value);
	});
	document.getElementById('nightRimViewSidePercentSlider').addEventListener('input', function () {
		const percent = Number(this.value);
		document.getElementById('nightRimViewSidePercentValue').textContent = `${percent}%`;
		handlers.setNightRimViewSidePercent(percent);
	});
	document.getElementById('nightRimViewUpPercentSlider').addEventListener('input', function () {
		const percent = Number(this.value);
		document.getElementById('nightRimViewUpPercentValue').textContent = `${percent}%`;
		handlers.setNightRimViewUpPercent(percent);
	});
	document.getElementById('heightFogMorningStrengthPercentSlider').addEventListener('input', function () {
		const percent = Number(this.value);
		document.getElementById('heightFogMorningStrengthPercentValue').textContent = `${percent}%`;
		handlers.setHeightFogMorningStrengthPercent(percent);
	});
	document.getElementById('heightFogDayStrengthPercentSlider').addEventListener('input', function () {
		const percent = Number(this.value);
		document.getElementById('heightFogDayStrengthPercentValue').textContent = `${percent}%`;
		handlers.setHeightFogDayStrengthPercent(percent);
	});
	document.getElementById('heightFogEveningStrengthPercentSlider').addEventListener('input', function () {
		const percent = Number(this.value);
		document.getElementById('heightFogEveningStrengthPercentValue').textContent = `${percent}%`;
		handlers.setHeightFogEveningStrengthPercent(percent);
	});
	document.getElementById('heightFogNightStrengthPercentSlider').addEventListener('input', function () {
		const percent = Number(this.value);
		document.getElementById('heightFogNightStrengthPercentValue').textContent = `${percent}%`;
		handlers.setHeightFogNightStrengthPercent(percent);
	});
	document.getElementById('heightFogBottomYSlider').addEventListener('input', function () {
		const value = Number(this.value);
		document.getElementById('heightFogBottomYValue').textContent = String(value);
		handlers.setHeightFogBottomY(value);
	});
	document.getElementById('heightFogTopYSlider').addEventListener('input', function () {
		const value = Number(this.value);
		document.getElementById('heightFogTopYValue').textContent = String(value);
		handlers.setHeightFogTopY(value);
	});
	document.getElementById('heightFogNoiseAmountPercentSlider').addEventListener('input', function () {
		const percent = Number(this.value);
		document.getElementById('heightFogNoiseAmountPercentValue').textContent = `${percent}%`;
		handlers.setHeightFogNoiseAmountPercent(percent);
	});
	document.getElementById('heightFogNoiseScalePercentSlider').addEventListener('input', function () {
		const percent = Number(this.value);
		document.getElementById('heightFogNoiseScalePercentValue').textContent = `${percent}%`;
		handlers.setHeightFogNoiseScalePercent(percent);
	});
	document.getElementById('heightFogDriftPercentSlider').addEventListener('input', function () {
		const percent = Number(this.value);
		document.getElementById('heightFogDriftPercentValue').textContent = `${percent}%`;
		handlers.setHeightFogDriftPercent(percent);
	});
	document.getElementById('distanceFogDayIntensityPercentSlider').addEventListener('input', function () {
		const percent = Number(this.value);
		document.getElementById('distanceFogDayIntensityPercentValue').textContent = `${percent}%`;
		handlers.setDistanceFogDayIntensityPercent(percent);
	});
	document.getElementById('distanceFogNightIntensityPercentSlider').addEventListener('input', function () {
		const percent = Number(this.value);
		document.getElementById('distanceFogNightIntensityPercentValue').textContent = `${percent}%`;
		handlers.setDistanceFogNightIntensityPercent(percent);
	});
	document.getElementById('distanceFogDayFarSlider').addEventListener('input', function () {
		const value = Number(this.value);
		document.getElementById('distanceFogDayFarValue').textContent = String(value);
		handlers.setDistanceFogDayFar(value);
	});
	document.getElementById('distanceFogNightFarSlider').addEventListener('input', function () {
		const value = Number(this.value);
		document.getElementById('distanceFogNightFarValue').textContent = String(value);
		handlers.setDistanceFogNightFar(value);
	});
	document.getElementById('godrayOpacityPercentSlider').addEventListener('input', function () {
		const percent = Number(this.value);
		document.getElementById('godrayOpacityPercentValue').textContent = `${percent}%`;
		handlers.setGodrayOpacityPercent(percent);
	});
	document.getElementById('godrayGroundOpacityPercentSlider').addEventListener('input', function () {
		const percent = Number(this.value);
		document.getElementById('godrayGroundOpacityPercentValue').textContent = `${percent}%`;
		handlers.setGodrayGroundOpacityPercent(percent);
	});
	document.getElementById('godrayLowerAmountSlider').addEventListener('input', function () {
		const amount = Number(this.value);
		document.getElementById('godrayLowerAmountValue').textContent = String(amount);
		handlers.setGodrayLowerAmount(amount);
	});
	document.getElementById('godraySpreadPercentSlider').addEventListener('input', function () {
		const percent = Number(this.value);
		document.getElementById('godraySpreadPercentValue').textContent = `${percent}%`;
		handlers.setGodraySpreadPercent(percent);
	});
	document.getElementById('godrayConvergencePercentSlider').addEventListener('input', function () {
		const percent = Number(this.value);
		document.getElementById('godrayConvergencePercentValue').textContent = `${percent}%`;
		handlers.setGodrayConvergencePercent(percent);
	});
	document.getElementById('godrayGroundColorPicker').addEventListener('input', function () {
		document.getElementById('godrayGroundColorValue').textContent = this.value;
		handlers.setGodrayGroundColor(this.value);
	});
	document.getElementById('comboTilesToggle').addEventListener('change', handlers.toggleComboTiles);
	document.getElementById('stopAfterPreGenToggle').addEventListener('change', saveUISettings);
	document.getElementById('wfcPanelCollapse').addEventListener('click', function () {
		const panel = document.getElementById('wfcPanel');
		const titleBlock = document.getElementById('wfcPanelTitleBlock');
		const body = document.getElementById('wfcPanelBody');
		const collapsed = this.getAttribute('aria-expanded') === 'true';

		if (collapsed) {
			titleBlock.style.display = 'none';
			body.style.display = 'none';
			panel.classList.add('w-fit');
		} else {
			titleBlock.style.display = 'block';
			body.style.display = 'block';
			panel.classList.remove('w-fit');
		}
		this.textContent = collapsed ? '+' : 'X';
		this.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
		this.setAttribute('aria-label', collapsed ? 'Expand generation panel' : 'Collapse generation panel');
	});
}

function shouldIgnoreGlobalKeyboardShortcut(event) {
	const target = event.target;
	if (!(target instanceof HTMLElement)) return false;
	return target.isContentEditable
		|| target.tagName === 'INPUT'
		|| target.tagName === 'TEXTAREA'
		|| target.tagName === 'SELECT'
		|| target.tagName === 'BUTTON';
}

export function bindGlobalKeyboardShortcuts(handlers) {
	const keyboardPhrases = [
		{ phrase: 'extradebug', action: unlockDebugToolkit },
		{ phrase: 'mobile', action: toggleMobileDebugUi }
	];
	const longestKeyboardPhraseLength = Math.max(...keyboardPhrases.map(entry => entry.phrase.length));
	let keyboardPhraseBuffer = '';

	function unlockDebugToolkit() {
		document.body.classList.add('debug-toolkit-unlocked');
		const debugToolkitPanel = document.getElementById('debugToolkitPanel');
		const debugToolkitButton = document.getElementById('debugToolkitButton');
		if (debugToolkitPanel) debugToolkitPanel.classList.add('open');
		if (debugToolkitButton) {
			debugToolkitButton.style.display = 'none';
			debugToolkitButton.setAttribute('aria-expanded', 'true');
		}
		console.log('[DEBUG] Toolkit unlocked');
	}

	function toggleMobileDebugUi() {
		const mobileEnabled = document.body.classList.toggle('ios-ui-disabled');
		console.log(`[DEBUG] Mobile UI preview: ${mobileEnabled ? 'on' : 'off'}`);
	}

	function findActiveKeyboardPhrasePrefix(buffer) {
		for (let i = 0; i < buffer.length; i++) {
			const suffix = buffer.slice(i);
			if (keyboardPhrases.some(entry => entry.phrase.startsWith(suffix))) return suffix;
		}
		return '';
	}

	function trackKeyboardPhrase(event) {
		if (event.key.length !== 1) return false;

		keyboardPhraseBuffer = `${keyboardPhraseBuffer}${event.key.toLowerCase()}`.slice(-longestKeyboardPhraseLength);
		keyboardPhraseBuffer = findActiveKeyboardPhrasePrefix(keyboardPhraseBuffer);
		const matchedEntry = keyboardPhrases.find(entry => entry.phrase === keyboardPhraseBuffer);
		if (matchedEntry) {
			matchedEntry.action();
			keyboardPhraseBuffer = '';
			return true;
		}
		return keyboardPhraseBuffer.length > 0;
	}

	window.addEventListener('keydown', (event) => {
		if (shouldIgnoreGlobalKeyboardShortcut(event)) return;
		if (trackKeyboardPhrase(event)) return;

		if (event.key === 'ArrowLeft') {
			event.preventDefault();
			handlers.loadAdjacentSeed(-1);
		}
		if (event.key === 'ArrowRight') {
			event.preventDefault();
			handlers.loadAdjacentSeed(1);
		}
		if (event.key === 'r' || event.key === 'R') {
			handlers.clearActiveSeedSlot();
			const newSeed = Math.floor(handlers.originalRandom() * 0xFFFFFFFF);
			handlers.setSeed(newSeed);
			handlers.runCurrentSeedAtSpeed(handlers.getSelectedGenerationMode());
		}
		if (event.key.toLowerCase() === 'x') {
			handlers.toggleVisualTimeScale();
		}
		if (event.key.toLowerCase() === 's') {
			handlers.toggleShadows();
		}
		if (event.key.toLowerCase() === 'f') {
			handlers.toggleShadowSoftness();
		}
		if (event.key.toLowerCase() === 'g') {
			handlers.toggleGrid();
		}
		if (event.key.toLowerCase() === 'd') {
			handlers.toggleDebugMode();
		}
		if (event.key.toLowerCase() === 'e') {
			handlers.toggleEdgeDebug();
		}
		if (event.key.toLowerCase() === 'l') {
			handlers.logComboTilesInfo();
		}
	});
}
