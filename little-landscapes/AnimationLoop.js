export function createAnimationLoop(dependencies) {
	const longFrameThresholdMilliseconds = 120;
	const longFrameLogCooldownMilliseconds = 250;
	let previousAnimationTime = performance.now() * 0.001;
	let scaledAnimationTime = previousAnimationTime;
	let lastLongFrameLogTime = 0;

	function animate() {
		const performanceLoggingEnabled = dependencies.shouldLogPerformance();
		const frameStartTime = performanceLoggingEnabled ? performance.now() : 0;
		const frameTimings = performanceLoggingEnabled ? [] : null;
		requestAnimationFrame(animate);
		const currentAnimationTime = performance.now() * 0.001;
		const dt = currentAnimationTime - previousAnimationTime;
		previousAnimationTime = currentAnimationTime;
		const scaledDt = dt * dependencies.getTimeScale();
		scaledAnimationTime += scaledDt;

		const thirdPersonActive = dependencies.isThirdPersonActive ? dependencies.isThirdPersonActive() : false;
		if (!thirdPersonActive) {
			measureFrameStep(frameTimings, 'controls', () => dependencies.controls.update());
		}
		if (dependencies.updateThirdPerson) {
			measureFrameStep(frameTimings, 'thirdPerson', () => dependencies.updateThirdPerson(dt));
		}
		if (dependencies.updateCollectibles) {
			measureFrameStep(frameTimings, 'collectibles', () => dependencies.updateCollectibles(scaledDt, scaledAnimationTime));
		}
		const activeCamera = measureFrameStep(frameTimings, 'activeCamera', () => dependencies.getActiveCamera());

		measureFrameStep(frameTimings, 'billboards', () => dependencies.updateBillboards());
		measureFrameStep(frameTimings, 'liquidTime', () => dependencies.updateLiquidTime(scaledAnimationTime));
		measureFrameStep(frameTimings, 'waveTime', () => dependencies.updateWaveTime(scaledAnimationTime));
		measureFrameStep(frameTimings, 'cloudLayer', () => dependencies.cloudLayer.update(scaledDt));
		measureFrameStep(frameTimings, 'cloudCookie', () => dependencies.updateCloudCookie(scaledDt));
		measureFrameStep(frameTimings, 'wind', () => dependencies.updateWind(scaledDt));
		measureFrameStep(frameTimings, 'heightFog', () => dependencies.updateHeightFog(scaledDt));
		measureFrameStep(frameTimings, 'dayNight', () => dependencies.updateDayNight(scaledDt));
		measureFrameStep(frameTimings, 'celestialSky', () => dependencies.updateCelestialSky(scaledDt, scaledAnimationTime));
		measureFrameStep(frameTimings, 'shadowCamera', () => dependencies.updateShadowCamera(activeCamera));
		measureFrameStep(frameTimings, 'godrays', () => dependencies.updateGodrays(scaledDt, scaledAnimationTime, activeCamera));
		measureFrameStep(frameTimings, 'birds', () => dependencies.birdFlocks.update(scaledDt));
		const restoreCameraSway = measureFrameStep(frameTimings, 'cameraSwayApply', () => dependencies.applyCameraSway(activeCamera, scaledAnimationTime));
		try {
			measureFrameStep(frameTimings, 'prepareRender', () => dependencies.prepareRender());
			measureFrameStep(frameTimings, 'render', () => dependencies.render(activeCamera, (name, callback) => measureFrameStep(frameTimings, `render.${name}`, callback)));
		} finally {
			measureFrameStep(frameTimings, 'cameraSwayRestore', () => restoreCameraSway());
		}

		if (dependencies.getCurrentView() === 'pieces') {
			measureFrameStep(frameTimings, 'pieceLabels', () => dependencies.updatePieceLabels());
		}

		if (dependencies.getTileHoverInfoVisible() && dependencies.getCurrentView() === 'generation') {
			measureFrameStep(frameTimings, 'hoverLabel', () => dependencies.updateHoverLabel());
		}

		if (dependencies.getGridVisible()) {
			measureFrameStep(frameTimings, 'axisLabels', () => dependencies.updateAxisLabels());
		}

		if (!performanceLoggingEnabled) return;
		const frameEndTime = performance.now();
		const frameMilliseconds = frameEndTime - frameStartTime;
		if (frameMilliseconds >= longFrameThresholdMilliseconds && frameEndTime - lastLongFrameLogTime >= longFrameLogCooldownMilliseconds) {
			lastLongFrameLogTime = frameEndTime;
			logLongFrame({
				frameMilliseconds,
				dtMilliseconds: dt * 1000,
				scaledDtMilliseconds: scaledDt * 1000,
				timeScale: dependencies.getTimeScale(),
				view: dependencies.getCurrentView(),
				timings: frameTimings
			});
		}
	}

	return {
		start: animate
	};
}

function measureFrameStep(frameTimings, name, callback) {
	if (!frameTimings) return callback();
	const startTime = performance.now();
	try {
		return callback();
	} finally {
		frameTimings.push({ name, milliseconds: performance.now() - startTime });
	}
}

function logLongFrame({ frameMilliseconds, dtMilliseconds, scaledDtMilliseconds, timeScale, view, timings }) {
	const sortedTimings = [...timings].sort((a, b) => b.milliseconds - a.milliseconds);
	const topTimings = sortedTimings
		.slice(0, 8)
		.map(timing => `${timing.name} ${timing.milliseconds.toFixed(1)}ms`)
		.join(', ');
	console.log(`[PERF] Long frame ${frameMilliseconds.toFixed(1)}ms, dt ${dtMilliseconds.toFixed(1)}ms, scaled ${scaledDtMilliseconds.toFixed(1)}ms, timeScale ${timeScale.toFixed(2)}, view ${view}: ${topTimings}`);
}
