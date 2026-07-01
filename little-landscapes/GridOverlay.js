import * as THREE from 'three';

const EDGE_COLORS = {
	GRASS: 0x4CAF50,
	ROAD: 0x795548,
	WATER: 0x1565C0,
	CITY: 0x9E9E9E,
	FOREST: 0x2E7D32,
	RIVER: 0x42A5F5
};

const edgeDebugMeshes = [];
const axisLabelScreenPosition = new THREE.Vector3();
const edgeDebugMatrix = new THREE.Matrix4();
const edgeDebugPosition = new THREE.Vector3();
const edgeDebugQuaternion = new THREE.Quaternion();
const edgeDebugScale = new THREE.Vector3(1, 1, 1);
const edgeDebugEuler = new THREE.Euler();

export function createGridLines({ scene, gridWidth, gridHeight, cellSize, tileGap }) {
	const lineMaterial = new THREE.LineBasicMaterial({ color: 0x00ff00, transparent: true, opacity: 0.5 });
	const halfCell = cellSize / 2;
	const gridLineHeight = 0.22;
	const vertices = [];

	for (let z = 0; z <= gridHeight; z++) {
		const zPosition = z * (cellSize + tileGap) - halfCell;
		vertices.push(
			-halfCell, gridLineHeight, zPosition,
			gridWidth * (cellSize + tileGap) - halfCell - tileGap, gridLineHeight, zPosition
		);
	}

	for (let x = 0; x <= gridWidth; x++) {
		const xPosition = x * (cellSize + tileGap) - halfCell;
		vertices.push(
			xPosition, gridLineHeight, -halfCell,
			xPosition, gridLineHeight, gridHeight * (cellSize + tileGap) - halfCell - tileGap
		);
	}

	const lineGeometry = new THREE.BufferGeometry();
	lineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
	const lineSegments = new THREE.LineSegments(lineGeometry, lineMaterial);
	scene.add(lineSegments);
	return [lineSegments];
}

export function createAxisArrows({ scene }) {
	const axisArrows = [];
	const arrowLength = 2;
	const arrowHeadLength = 0.3;
	const arrowHeadWidth = 0.2;
	const gridHeight = 0.22;

	const xArrow = new THREE.ArrowHelper(
		new THREE.Vector3(1, 0, 0),
		new THREE.Vector3(0, gridHeight, 0),
		arrowLength,
		0x00ff00,
		arrowHeadLength,
		arrowHeadWidth
	);
	scene.add(xArrow);
	axisArrows.push(xArrow);

	const zArrow = new THREE.ArrowHelper(
		new THREE.Vector3(0, 0, 1),
		new THREE.Vector3(0, gridHeight, 0),
		arrowLength,
		0x0080ff,
		arrowHeadLength,
		arrowHeadWidth
	);
	scene.add(zArrow);
	axisArrows.push(zArrow);

	createAxisLabel(axisArrows, 'X axis', new THREE.Vector3(arrowLength + 0.5, gridHeight, 0), '#00ff00');
	createAxisLabel(axisArrows, 'Z axis', new THREE.Vector3(0, gridHeight, arrowLength + 0.5), '#0080ff');

	return axisArrows;
}

export function setGridOverlayVisible({ gridLines, axisArrows, visible }) {
	gridLines.forEach(line => {
		line.visible = visible;
	});
	axisArrows.forEach(arrow => {
		if (arrow.element) {
			arrow.element.style.display = visible ? 'block' : 'none';
		} else {
			arrow.visible = visible;
		}
	});
}

export function updateAxisLabels({ axisArrows, camera }) {
	axisArrows.forEach(arrow => {
		if (arrow.element && arrow.worldPosition) {
			axisLabelScreenPosition.copy(arrow.worldPosition);
			axisLabelScreenPosition.project(camera);

			const x = (axisLabelScreenPosition.x * 0.5 + 0.5) * window.innerWidth;
			const y = (-axisLabelScreenPosition.y * 0.5 + 0.5) * window.innerHeight;

			arrow.element.style.left = `${x}px`;
			arrow.element.style.top = `${y}px`;
			arrow.element.style.transform = 'translate(-50%, -50%)';
		}
	});
}

export function createEdgeDebugMeshes({ scene, wfc, gridWidth, gridHeight, cellSize }) {
	clearEdgeDebugMeshes({ scene });
	if (!wfc || !wfc.grid) return;

	const indicatorSize = cellSize * 0.15 * 0.5 * 0.5;
	const indicatorLength = cellSize * 0.4 * 0.5 * 0.5;
	const height = 0.25;
	const edgeInstancesByColor = new Map();
	const rotationInstances = [];

	for (let y = 0; y < gridHeight; y++) {
		for (let x = 0; x < gridWidth; x++) {
			const cell = wfc.grid[y * gridWidth + x];
			if (!cell.collapsed || !cell.tile) continue;

			const worldX = x * cellSize;
			const worldZ = y * cellSize;
			const edgePositions = [
				{ dx: 0, dz: -cellSize / 2 + indicatorSize / 2, rotY: 0 },
				{ dx: cellSize / 2 - indicatorSize / 2, dz: 0, rotY: Math.PI / 2 },
				{ dx: 0, dz: cellSize / 2 - indicatorSize / 2, rotY: 0 },
				{ dx: -cellSize / 2 + indicatorSize / 2, dz: 0, rotY: Math.PI / 2 }
			];

			cell.tile.edges.forEach((edge, i) => {
				const color = EDGE_COLORS[edge] || 0xFFFFFF;
				const position = edgePositions[i];
				if (!edgeInstancesByColor.has(color)) edgeInstancesByColor.set(color, []);
				edgeInstancesByColor.get(color).push({
					x: worldX + position.dx,
					y: height,
					z: worldZ + position.dz,
					rotationY: position.rotY
				});
			});

			rotationInstances.push({
				x: worldX,
				y: height + 0.1,
				z: worldZ,
				rotationZ: -cell.tile.rotation * Math.PI / 2
			});
		}
	}
	edgeInstancesByColor.forEach((instances, color) => {
		const edgeGeometry = new THREE.BoxGeometry(indicatorLength, 0.1, indicatorSize);
		const material = new THREE.MeshBasicMaterial({ color });
		const mesh = new THREE.InstancedMesh(edgeGeometry, material, instances.length);
		instances.forEach((instance, index) => {
			edgeDebugPosition.set(instance.x, instance.y, instance.z);
			edgeDebugEuler.set(0, instance.rotationY, 0);
			edgeDebugQuaternion.setFromEuler(edgeDebugEuler);
			edgeDebugMatrix.compose(edgeDebugPosition, edgeDebugQuaternion, edgeDebugScale);
			mesh.setMatrixAt(index, edgeDebugMatrix);
		});
		mesh.instanceMatrix.needsUpdate = true;
		scene.add(mesh);
		edgeDebugMeshes.push(mesh);
	});

	if (rotationInstances.length > 0) {
		const rotationGeometry = new THREE.ConeGeometry(0.15 * 0.5, 0.3 * 0.5, 4);
		const rotationMaterial = new THREE.MeshBasicMaterial({ color: 0xFFFF00 });
		const rotationMesh = new THREE.InstancedMesh(rotationGeometry, rotationMaterial, rotationInstances.length);
		rotationInstances.forEach((instance, index) => {
			edgeDebugPosition.set(instance.x, instance.y, instance.z);
			edgeDebugEuler.set(Math.PI / 2, 0, instance.rotationZ);
			edgeDebugQuaternion.setFromEuler(edgeDebugEuler);
			edgeDebugMatrix.compose(edgeDebugPosition, edgeDebugQuaternion, edgeDebugScale);
			rotationMesh.setMatrixAt(index, edgeDebugMatrix);
		});
		rotationMesh.instanceMatrix.needsUpdate = true;
		scene.add(rotationMesh);
		edgeDebugMeshes.push(rotationMesh);
	}
}

export function clearEdgeDebugMeshes({ scene }) {
	edgeDebugMeshes.forEach(mesh => {
		scene.remove(mesh);
		if (mesh.geometry) mesh.geometry.dispose();
		if (mesh.material) mesh.material.dispose();
	});
	edgeDebugMeshes.length = 0;
}

function createAxisLabel(axisArrows, text, position, color) {
	const label = document.createElement('div');
	label.className = 'axis-label';
	label.textContent = text;
	label.style.position = 'absolute';
	label.style.color = color;
	label.style.fontSize = '12px';
	label.style.fontWeight = 'bold';
	label.style.fontFamily = 'monospace';
	label.style.textShadow = '1px 1px 1px rgba(0,0,0,0.8)';
	label.style.pointerEvents = 'none';
	label.style.zIndex = '1000';

	document.body.appendChild(label);
	axisArrows.push({ element: label, worldPosition: position });
}
