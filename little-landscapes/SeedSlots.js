export function createSeedSlotController(dependencies) {
	let activeSeedSlot = null;

	function updateSeedSlotButtons() {
		const slots = dependencies.loadSeedSlots();
		for (let i = 0; i < dependencies.maxSeedSlots; i++) {
			const button = document.querySelector(`.seedSlotButton[data-slot="${i}"]`);
			if (button) {
				if (i === activeSeedSlot) {
					button.classList.add('active');
				} else {
					button.classList.remove('active');
				}

				if (i < slots.length && slots[i] !== null) {
					const seed = slots[i];
					button.classList.add('has-seed');
					button.title = `Slot ${i + 1} - Seed: ${seed} (Right-click to save)`;
				} else {
					button.classList.remove('has-seed');
					button.title = `Slot ${i + 1} - Empty (Right-click to save)`;
				}
			}
		}
	}

	function saveCurrentSeed(slotIndex) {
		const seed = dependencies.getCurrentSeed();
		if (seed === null) return;
		console.log('Saving seed:', seed, 'to slot', slotIndex + 1);
		const slots = dependencies.loadSeedSlots();
		while (slots.length <= slotIndex) slots.push(null);
		slots[slotIndex] = seed;
		dependencies.saveSeedSlots(slots);
		updateSeedSlotButtons();
	}

	function loadSeed(slotIndex) {
		const slots = dependencies.loadSeedSlots();
		if (slotIndex >= 0 && slotIndex < slots.length && slots[slotIndex] !== null && slots[slotIndex] !== undefined) {
			const seed = slots[slotIndex];
			console.log('Loading seed:', seed, 'from slot', slotIndex + 1);
			dependencies.setSeed(seed);
			activeSeedSlot = slotIndex;
			dependencies.runCurrentSeedAtSpeed(dependencies.defaultGenerationMode);
			updateSeedSlotButtons();
		}
	}

	function getSavedSeedSlotIndices() {
		const slots = dependencies.loadSeedSlots();
		const savedIndices = [];
		for (let i = 0; i < dependencies.maxSeedSlots; i++) {
			if (i < slots.length && slots[i] !== null && slots[i] !== undefined) {
				savedIndices.push(i);
			}
		}
		return savedIndices;
	}

	function loadAdjacentSeed(direction) {
		const savedIndices = getSavedSeedSlotIndices();
		if (savedIndices.length === 0) return;

		const currentPosition = savedIndices.indexOf(activeSeedSlot);
		const nextPosition = currentPosition === -1
			? (direction > 0 ? 0 : savedIndices.length - 1)
			: (currentPosition + direction + savedIndices.length) % savedIndices.length;
		loadSeed(savedIndices[nextPosition]);
	}

	function clearActiveSeedSlot() {
		activeSeedSlot = null;
		updateSeedSlotButtons();
	}

	return {
		saveCurrentSeed,
		loadSeed,
		loadAdjacentSeed,
		updateSeedSlotButtons,
		clearActiveSeedSlot
	};
}
