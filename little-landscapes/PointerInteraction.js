import * as THREE from 'three';

export function createPointerInteraction(dependencies) {
	const raycaster = new THREE.Raycaster();
	const mouse = new THREE.Vector2();
	const hoverWorldPosition = new THREE.Vector3();
	let hoverLabel = null;
	let hoveredCellIndex = -1;

	function createHoverLabel() {
		hoverLabel = document.createElement('div');
		hoverLabel.className = 'piece-label';
		hoverLabel.style.display = 'none';
		document.body.appendChild(hoverLabel);
	}

	function hideHoverLabel() {
		hoveredCellIndex = -1;
		if (hoverLabel) hoverLabel.style.display = 'none';
	}

	function onPointerMove(event) {
		if (!dependencies.getTileHoverInfoVisible() || dependencies.getCurrentView() !== 'generation') {
			hideHoverLabel();
			return;
		}

		mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
		mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
		raycaster.setFromCamera(mouse, dependencies.getCamera());

		const objectsToCheck = [];
		const baseCellMesh = dependencies.cellMeshes[0]?.base?.mesh || null;
		if (baseCellMesh?.visible) objectsToCheck.push({ object: baseCellMesh, index: -1 });
		dependencies.cellMeshes.forEach((cellMesh, index) => {
			if (!cellMesh.base.userData?.baseCellGridProxy && cellMesh.base.visible) {
				objectsToCheck.push({ object: cellMesh.base, index });
			}
			if (cellMesh.content) {
				objectsToCheck.push({ object: cellMesh.content, index });
			}
		});

		const intersects = raycaster.intersectObjects(objectsToCheck.map(item => item.object), true);
		if (intersects.length === 0) {
			hideHoverLabel();
			return;
		}

		const hitObject = intersects[0].object;
		let foundIndex = hitObject.userData.baseCellGrid && Number.isInteger(intersects[0].instanceId) ? intersects[0].instanceId : -1;
		for (let i = 0; i < dependencies.cellMeshes.length; i++) {
			if (foundIndex !== -1) break;
			const cellMesh = dependencies.cellMeshes[i];
			if (cellMesh.base === hitObject || cellMesh.content === hitObject) {
				foundIndex = i;
				break;
			}
			if (cellMesh.content) {
				cellMesh.content.traverse((child) => {
					if (child === hitObject) {
						foundIndex = i;
					}
				});
				if (foundIndex !== -1) break;
			}
		}

		if (foundIndex === -1) {
			hideHoverLabel();
			return;
		}

		const cell = dependencies.wfc.grid[foundIndex];
		if (cell.collapsed && cell.tile) {
			hoveredCellIndex = foundIndex;
			if (hoverLabel) {
				hoverLabel.textContent = cell.tile.name;
				hoverLabel.style.display = 'block';
			}
		} else {
			hideHoverLabel();
		}
	}

	function updateHoverLabel() {
		if (!dependencies.getTileHoverInfoVisible() || hoveredCellIndex < 0 || !hoverLabel || dependencies.getCurrentView() !== 'generation') {
			if (hoverLabel) hoverLabel.style.display = 'none';
			return;
		}

		const cell = dependencies.wfc.grid[hoveredCellIndex];
		if (!cell.collapsed || !cell.tile) {
			hoverLabel.style.display = 'none';
			return;
		}

		const meshData = dependencies.cellMeshes[hoveredCellIndex];
		meshData.group.getWorldPosition(hoverWorldPosition);
		hoverWorldPosition.y += 0.5;
		hoverWorldPosition.project(dependencies.getCamera());

		const x = (hoverWorldPosition.x * 0.5 + 0.5) * window.innerWidth;
		const y = (-hoverWorldPosition.y * 0.5 + 0.5) * window.innerHeight;

		hoverLabel.style.left = `${x}px`;
		hoverLabel.style.top = `${y}px`;
		hoverLabel.style.transform = 'translate(-50%, -50%)';
	}

	function onPointerDown(event) {
		mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
		mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
		raycaster.setFromCamera(mouse, dependencies.getActiveCamera());

		const baseCellMesh = dependencies.cellMeshes[0]?.base?.mesh || null;
		if (!baseCellMesh) return;
		const intersects = raycaster.intersectObject(baseCellMesh);
		if (intersects.length === 0) return;

		const index = intersects[0].instanceId;
		if (!Number.isInteger(index)) return;
		if (index !== -1 && !dependencies.wfc.grid[index].collapsed) {
			collapseSpecificCell(index);
		}
	}

	function collapseSpecificCell(index) {
		const cell = dependencies.wfc.grid[index];
		if (cell.options.length === 0) return;
		const pick = cell.options[Math.floor(Math.random() * cell.options.length)];
		cell.options = [pick];
		cell.collapsed = true;
		cell.tile = dependencies.allTiles[pick];

		const tileName = cell.tile.name;
		dependencies.wfc.tileCounts[tileName] = (dependencies.wfc.tileCounts[tileName] || 0) + 1;

		dependencies.wfc.propagate(cell);
		dependencies.updateVisuals();
	}

	return {
		createHoverLabel,
		hideHoverLabel,
		onPointerMove,
		onPointerDown,
		updateHoverLabel
	};
}
