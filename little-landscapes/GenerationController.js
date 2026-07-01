export const DEFAULT_GENERATION_MODE = 'instant';

export function createGenerationController(dependencies) {
	let autoPlay = false;
	let playInterval = null;
	let generationPlaybackMode = 'manual';
	let selectedGenerationMode = DEFAULT_GENERATION_MODE;
	let generationId = 0;

	function updateGenerationControls() {
		const slowButton = document.getElementById('slowGenerationButton');
		const normalButton = document.getElementById('normalGenerationButton');
		const instantButton = document.getElementById('instantButton');

		slowButton.disabled = false;
		normalButton.disabled = false;
		instantButton.disabled = false;

		slowButton.classList.toggle('active', selectedGenerationMode === 'slow');
		normalButton.classList.toggle('active', selectedGenerationMode === 'normal');
		instantButton.classList.toggle('active', selectedGenerationMode === 'instant');
	}

	function markGenerationDone() {
		autoPlay = false;
		generationPlaybackMode = 'done';
		generationId++;
		if (playInterval) {
			clearTimeout(playInterval);
			playInterval = null;
		}
		updateGenerationControls();
		dependencies.onGenerationDone();
	}

	function stepWFC() {
		if (dependencies.wfc.isDone) {
			updateGenerationControls();
			return false;
		}
		const success = dependencies.wfc.step();
		dependencies.updateVisuals();
		if (!success || dependencies.wfc.isDone) {
			markGenerationDone();
		}
		return success;
	}

	function stopAutoPlay() {
		autoPlay = false;
		if (generationPlaybackMode !== 'done') generationPlaybackMode = 'manual';
		generationId++;
		if (playInterval) {
			clearTimeout(playInterval);
			playInterval = null;
		}
		updateGenerationControls();
	}

	function resetWFC({ keepSelectedMode = false } = {}) {
		stopAutoPlay();
		generationPlaybackMode = 'manual';
		dependencies.onGenerationReset();
		if (!keepSelectedMode) selectedGenerationMode = DEFAULT_GENERATION_MODE;
		dependencies.wfc.reset();
		dependencies.wfc.preseed();
		dependencies.clearInstancedMeshes();
		dependencies.resetPlacementLimits();

		const stopAfterPreGen = dependencies.getStopAfterPreGen();
		if (stopAfterPreGen) {
			dependencies.wfc.isDone = true;
			console.log('Stopped after pre-generation phase');
		}

		dependencies.resetCellMeshes();
		dependencies.updateVisuals();
		if (stopAfterPreGen) {
			generationPlaybackMode = 'done';
			dependencies.onGenerationDone();
		}
		updateGenerationControls();
	}

	function finishGenerationInstantly() {
		if (dependencies.wfc.isDone) {
			selectedGenerationMode = 'instant';
			markGenerationDone();
			return;
		}

		stopAutoPlay();
		generationPlaybackMode = 'instant';
		selectedGenerationMode = 'instant';
		let guard = dependencies.gridWidth * dependencies.gridHeight * 4;
		while (!dependencies.wfc.isDone && guard > 0) {
			if (!dependencies.wfc.step()) break;
			guard--;
		}
		dependencies.updateVisuals();
		markGenerationDone();
	}

	function startAutoPlay(mode) {
		if (dependencies.wfc.isDone) return;
		if (mode !== 'slow' && mode !== 'normal') throw new Error(`invalid generation mode: ${mode}`);
		stopAutoPlay();
		autoPlay = true;
		generationPlaybackMode = mode;
		selectedGenerationMode = mode;
		const currentLoopId = ++generationId;
		updateGenerationControls();

		const runStep = () => {
			if (!autoPlay || currentLoopId !== generationId) return;

			if (!stepWFC()) {
				markGenerationDone();
				return;
			}

			const interval = mode === 'slow' ? 220 : 10;

			if (autoPlay && !dependencies.wfc.isDone) {
				playInterval = setTimeout(runStep, interval);
			}
		};

		runStep();
	}

	function runCurrentSeedAtSpeed(mode) {
		if (mode !== 'slow' && mode !== 'normal' && mode !== 'instant') throw new Error(`invalid generation mode: ${mode}`);
		const seed = dependencies.getCurrentSeed();
		if (seed === null) throw new Error('expected current seed');
		selectedGenerationMode = mode;
		dependencies.setSeed(seed);
		resetWFC({ keepSelectedMode: true });
		if (mode === 'instant') {
			finishGenerationInstantly();
		} else {
			startAutoPlay(mode);
		}
	}

	function getSelectedGenerationMode() {
		return selectedGenerationMode;
	}

	return {
		stepWFC,
		resetWFC,
		updateGenerationControls,
		runCurrentSeedAtSpeed,
		getSelectedGenerationMode,
		markGenerationDone,
		startAutoPlay,
		stopAutoPlay,
		finishGenerationInstantly
	};
}
