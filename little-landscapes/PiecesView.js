import * as THREE from 'three';

const TILE_CONFIG_STORAGE_KEY = 'WFC_TILE_CONFIG';
const PIECES_COLUMNS = 5;

export function initializeTileWeights(tileDefs) {
	tileDefs.forEach(tileDef => {
		tileDef.defaultWeight = tileDef.weight;
		tileDef.customWeight = 0;
	});
}

export function loadTileConfig(tileDefs) {
	const stored = localStorage.getItem(TILE_CONFIG_STORAGE_KEY);
	if (!stored) return;

	try {
		const tileConfig = JSON.parse(stored);
		tileDefs.forEach(tileDef => {
			if (tileConfig[tileDef.name] && tileConfig[tileDef.name].customWeight !== undefined) {
				tileDef.customWeight = tileConfig[tileDef.name].customWeight;
			}
		});
	} catch (error) {
		console.error('Failed to load tile config', error);
	}
}

function saveTileConfig(tileDefs) {
	const tileConfig = {};
	tileDefs.forEach(tileDef => {
		tileConfig[tileDef.name] = { customWeight: tileDef.customWeight };
	});
	localStorage.setItem(TILE_CONFIG_STORAGE_KEY, JSON.stringify(tileConfig));
}

export function createPiecesViewSystem(dependencies) {
	const {
		scene,
		tileDefs,
		allTiles,
		tileModelCache,
		cellSize,
		createTileMesh,
		getCurrentView,
		getCameraMode,
		getCamera,
		getOrthoCamera
	} = dependencies;

	let piecesGroup = null;
	const pieceLabels = [];
	const labelWorldPosition = new THREE.Vector3();

	function create() {
		piecesGroup = new THREE.Group();
		piecesGroup.visible = false;
		scene.add(piecesGroup);

		tileDefs.forEach((tileDef, tileIndex) => {
			const baseTile = allTiles.find(tile => tile.name === tileDef.name && tile.rotation === 0);
			if (!baseTile) return;

			const position = getTilePosition(tileIndex, cellSize);
			const tileMesh = createTileMesh(baseTile, position.x, position.z, true, true);
			piecesGroup.add(tileMesh);

			const control = createPieceControl(tileDef, tileIndex, tileModelCache, tileDefs);
			document.body.appendChild(control);
			pieceLabels.push({ element: control, tileIndex, position });
		});

		centerPiecesGroup();
	}

	function rebuild() {
		if (!piecesGroup) return;

		while (piecesGroup.children.length > 0) {
			piecesGroup.remove(piecesGroup.children[0]);
		}

		piecesGroup.position.set(0, 0, 0);

		tileDefs.forEach((tileDef, tileIndex) => {
			const baseTile = allTiles.find(tile => tile.name === tileDef.name && tile.rotation === 0);
			if (!baseTile) return;

			const position = getTilePosition(tileIndex, cellSize);
			const tileMesh = createTileMesh(baseTile, position.x, position.z, true, true);
			piecesGroup.add(tileMesh);
		});

		centerPiecesGroup();
	}

	function updateDeckStats(wfc) {
		if (getCurrentView() !== 'generation') return;

		const counts = {};
		wfc.grid.forEach(cell => {
			if (cell.collapsed && cell.tile) {
				const name = cell.tile.name;
				counts[name] = (counts[name] || 0) + 1;
			}
		});

		const deckStatsContainer = document.getElementById('deckStats');
		if (!deckStatsContainer) return;
		deckStatsContainer.innerHTML = '';

		const sortedEntries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
		sortedEntries.forEach(([name, count]) => {
			const card = document.createElement('div');
			card.className = 'deck-card';
			card.innerHTML = `
				<div class="deck-card-name">${name}</div>
				<div class="deck-card-count">${count}</div>
			`;
			deckStatsContainer.appendChild(card);
		});

		deckStatsContainer.style.display = sortedEntries.length > 0 ? 'flex' : 'none';
	}

	function updatePieceLabels() {
		if (getCurrentView() !== 'pieces' || !piecesGroup) return;

		const activeCamera = getCameraMode() === 'orthographic' ? getOrthoCamera() : getCamera();

		pieceLabels.forEach(({ element, position }) => {
			labelWorldPosition.set(position.x, 0, position.z);
			labelWorldPosition.applyMatrix4(piecesGroup.matrixWorld);
			labelWorldPosition.z += 1.2;
			labelWorldPosition.project(activeCamera);

			const x = (labelWorldPosition.x * 0.5 + 0.5) * window.innerWidth;
			const y = (-labelWorldPosition.y * 0.5 + 0.5) * window.innerHeight;

			element.style.left = `${x}px`;
			element.style.top = `${y}px`;
			element.style.transform = 'translateX(-50%)';
		});
	}

	function setLabelsVisible(visible) {
		pieceLabels.forEach(({ element }) => {
			element.style.display = visible ? 'block' : 'none';
		});
	}

	function centerPiecesGroup() {
		const bounds = new THREE.Box3().setFromObject(piecesGroup);
		const center = bounds.getCenter(new THREE.Vector3());
		piecesGroup.position.sub(center);
	}

	return {
		create,
		rebuild,
		updateDeckStats,
		updatePieceLabels,
		setLabelsVisible,
		getPiecesGroup: () => piecesGroup,
		getPieceLabels: () => pieceLabels
	};
}

function getTilePosition(tileIndex, cellSize) {
	const spacing = cellSize * 1.5;
	const column = tileIndex % PIECES_COLUMNS;
	const row = Math.floor(tileIndex / PIECES_COLUMNS);
	return {
		x: column * spacing,
		z: row * spacing
	};
}

function createPieceControl(tileDef, tileIndex, tileModelCache, tileDefs) {
	const control = document.createElement('div');
	control.className = 'piece-control';

	const header = document.createElement('div');
	header.className = 'flex justify-between w-full items-center mb-1';

	const nameLabel = document.createElement('div');
	nameLabel.className = 'text-xs font-bold text-white leading-tight mr-2';

	const hasModel = tileModelCache[tileDef.name] && tileModelCache[tileDef.name].length > 0;
	if (!hasModel) {
		const indicator = document.createElement('span');
		indicator.textContent = '3D ';
		indicator.style.color = '#ef4444';
		indicator.style.marginRight = '4px';
		nameLabel.appendChild(indicator);
	}

	nameLabel.appendChild(document.createTextNode(tileDef.name.replace(/_/g, ' ')));

	const valueDisplay = document.createElement('div');
	valueDisplay.className = 'text-xs font-mono text-blue-400 font-bold';
	valueDisplay.id = `val-${tileIndex}`;
	valueDisplay.textContent = tileDef.customWeight === 0 ? String(tileDef.defaultWeight) : String(tileDef.customWeight);

	header.append(nameLabel, valueDisplay);

	const sliderContainer = document.createElement('div');
	sliderContainer.className = 'w-full flex flex-col gap-1';

	const labelRow = document.createElement('div');
	labelRow.className = 'flex justify-between text-[10px] text-gray-400';
	labelRow.innerHTML = '<span>Weight</span>';

	const slider = document.createElement('input');
	slider.type = 'range';
	slider.min = '0';
	slider.max = '50';
	slider.step = '1';
	slider.value = String(tileDef.customWeight);
	slider.className = 'w-full h-1 bg-gray-600 rounded-lg appearance-none cursor-pointer';

	slider.oninput = (event) => {
		const value = parseInt(event.target.value);
		tileDef.customWeight = value;
		const currentValueDisplay = document.getElementById(`val-${tileIndex}`);
		if (currentValueDisplay) {
			currentValueDisplay.textContent = value === 0 ? String(tileDef.defaultWeight) : String(value);
		}
		saveTileConfig(tileDefs);
	};

	sliderContainer.append(labelRow, slider);
	control.append(header, sliderContainer);
	control.style.display = 'none';

	return control;
}
