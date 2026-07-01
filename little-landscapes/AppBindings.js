import { GLYPHS } from './Mojibake.js';

export function bindAppEvents(handlers) {
	document.getElementById('resetButton').onclick = handlers.regenerateRandomSeed;
	const previousSeedButton = document.getElementById('previousSeedButton');
	const nextSeedButton = document.getElementById('nextSeedButton');
	previousSeedButton.textContent = GLYPHS.leftArrow;
	nextSeedButton.textContent = GLYPHS.rightArrow;
	previousSeedButton.onclick = () => handlers.applyAdjacentSeed(-1);
	nextSeedButton.onclick = () => handlers.applyAdjacentSeed(1);

	const seedInput = document.getElementById('currentSeedDisplay');
	seedInput.addEventListener('keydown', (event) => {
		if (event.key === 'Enter') {
			event.preventDefault();
			seedInput.blur();
			handlers.applyTypedSeed(seedInput.value);
		}
	});
	seedInput.addEventListener('change', () => handlers.applyTypedSeed(seedInput.value));
	document.getElementById('slowGenerationButton').onclick = () => handlers.runCurrentSeedAtSpeed('slow');
	document.getElementById('normalGenerationButton').onclick = () => handlers.runCurrentSeedAtSpeed('normal');
	document.getElementById('viewToggleButton').onclick = handlers.toggleView;
	document.getElementById('cameraToggleButton').onclick = handlers.toggleCamera;

	window.destroyInstance = handlers.destroyInstance;
	window.addEventListener('pointerdown', handlers.onPointerDown);
	window.addEventListener('pointermove', handlers.onPointerMove);
	window.addEventListener('wheel', handlers.onWheel, { passive: true });
	window.addEventListener('resize', handlers.onResize);
}
