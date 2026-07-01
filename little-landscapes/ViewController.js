import * as THREE from 'three';
import { captureCameraState, restoreCameraState as restoreCameraStateFromStorage, applyOrthoBounds } from './CameraState.js';

export function createViewController(dependencies) {
	const getPiecesGroup = () => dependencies.getPiecesGroup();
	const getPieceLabels = () => dependencies.getPieceLabels();

	function saveCameraState() {
		captureCameraState({
			cameraStates: dependencies.cameraStates,
			currentView: dependencies.getCurrentView(),
			cameraMode: dependencies.getCameraMode(),
			camera: dependencies.getCamera(),
			orthoCamera: dependencies.getOrthoCamera(),
			controls: dependencies.getControls()
		});
	}

	function restoreCameraState() {
		const cameraMode = restoreCameraStateFromStorage({
			cameraStates: dependencies.cameraStates,
			currentView: dependencies.getCurrentView(),
			camera: dependencies.getCamera(),
			orthoCamera: dependencies.getOrthoCamera(),
			controls: dependencies.getControls(),
			updatePiecesCameraPosition,
			updateCameraZoomDisplay: dependencies.updateCameraZoomDisplay,
			setCameraButtonText: (text) => {
				document.getElementById('cameraToggleButton').innerText = text;
			}
		});
		dependencies.setCameraMode(cameraMode);
	}

	function toggleView() {
		saveCameraState();
		const viewToggleHint = document.getElementById('view-toggle-hint');

		if (dependencies.getCurrentView() === 'generation') {
			dependencies.setCurrentView('pieces');
			if (viewToggleHint) viewToggleHint.innerText = 'Grid view';
			dependencies.updateCameraZoomDisplay();

			dependencies.cellMeshes.forEach(cellMesh => {
				cellMesh.group.visible = false;
			});
			const baseCellMesh = dependencies.cellMeshes[0]?.base?.mesh;
			if (baseCellMesh) baseCellMesh.visible = false;
			dependencies.setTerrainSkirtVisible(false);
			const deckStats = document.getElementById('deckStats');
			if (deckStats) deckStats.style.display = 'none';

			const timelineContainer = document.querySelector('.fixed.bottom-0');
			if (timelineContainer) timelineContainer.style.display = 'none';

			const statusContainer = document.querySelector('.fixed.top-0.right-0');
			if (statusContainer) statusContainer.style.display = 'none';

			const piecesGroup = getPiecesGroup();
			if (piecesGroup) {
				piecesGroup.visible = true;
			}

			dependencies.gridLines.forEach(line => {
				line.visible = false;
			});

			dependencies.axisArrows.forEach(arrow => {
				if (arrow.element) {
					arrow.element.style.display = 'none';
				} else {
					arrow.visible = false;
				}
			});

			dependencies.hideInstancedMeshes();
			dependencies.hideComboMeshes();
			restoreCameraState();
			dependencies.updateCameraZoomDisplay();
			document.getElementById('cameraToggleButton').classList.remove('hidden');
		} else {
			dependencies.setCurrentView('generation');
			if (viewToggleHint) viewToggleHint.innerText = 'Pieces view';
			dependencies.updateCameraZoomDisplay();

			dependencies.cellMeshes.forEach(cellMesh => {
				cellMesh.group.visible = true;
			});
			const baseCellMesh = dependencies.cellMeshes[0]?.base?.mesh;
			if (baseCellMesh) baseCellMesh.visible = true;
			dependencies.setTerrainSkirtVisible(true);

			dependencies.gridLines.forEach(line => {
				line.visible = dependencies.getGridVisible();
			});

			dependencies.axisArrows.forEach(arrow => {
				if (arrow.element) {
					arrow.element.style.display = dependencies.getGridVisible() ? 'block' : 'none';
				} else {
					arrow.visible = dependencies.getGridVisible();
				}
			});

			if (!dependencies.getUsePrimitiveShapes()) {
				dependencies.showInstancedMeshes();
				dependencies.showComboMeshes();
			}

			const piecesGroup = getPiecesGroup();
			if (piecesGroup) {
				piecesGroup.visible = false;
			}

			getPieceLabels().forEach(({ element }) => {
				element.style.display = 'none';
			});

			dependencies.hideHoverLabel();
			restoreCameraState();
			document.getElementById('cameraToggleButton').classList.add('hidden');

			const timelineContainer = document.querySelector('.fixed.bottom-0');
			if (timelineContainer) timelineContainer.style.display = 'block';

			const statusContainer = document.querySelector('.fixed.top-0.right-0');
			if (statusContainer) statusContainer.style.display = 'block';

			dependencies.updateDeckStats();
		}
	}

	function updatePiecesCameraPosition() {
		if (dependencies.getCurrentView() !== 'pieces') return;

		const controls = dependencies.getControls();
		const camera = dependencies.getCamera();
		const bounds = new THREE.Box3().setFromObject(getPiecesGroup());
		const center = bounds.getCenter(new THREE.Vector3());
		const distance = 31;

		camera.position.set(center.x, distance * 0.8, center.z + distance);
		controls.target.copy(center);
		controls.update();
		saveCameraState();
	}

	function toggleCamera() {
		if (dependencies.getCurrentView() !== 'pieces') return;

		saveCameraState();
		const cameraButton = document.getElementById('cameraToggleButton');

		if (dependencies.getCameraMode() === 'perspective') {
			dependencies.setCameraMode('orthographic');
			cameraButton.innerText = 'Perspective';

			getPieceLabels().forEach(({ element }) => {
				const sliderContainer = element.querySelector('.w-full.flex.flex-col.gap-1');
				if (sliderContainer) sliderContainer.style.display = 'none';
			});

			const controls = dependencies.getControls();
			const orthoCamera = dependencies.getOrthoCamera();
			controls.object = orthoCamera;

			if (dependencies.cameraStates.pieces.orthographic.position) {
				orthoCamera.position.copy(dependencies.cameraStates.pieces.orthographic.position);
				controls.target.copy(dependencies.cameraStates.pieces.orthographic.target);
				orthoCamera.left = dependencies.cameraStates.pieces.orthographic.left;
				orthoCamera.right = dependencies.cameraStates.pieces.orthographic.right;
				orthoCamera.top = dependencies.cameraStates.pieces.orthographic.top;
				orthoCamera.bottom = dependencies.cameraStates.pieces.orthographic.bottom;
				orthoCamera.updateProjectionMatrix();
			} else {
				const bounds = new THREE.Box3().setFromObject(getPiecesGroup());
				applyOrthoBounds(bounds, orthoCamera, controls);
			}
			controls.update();
			dependencies.updateCameraZoomDisplay();
		} else {
			dependencies.setCameraMode('perspective');
			cameraButton.innerText = 'Top Down';

			getPieceLabels().forEach(({ element }) => {
				const sliderContainer = element.querySelector('.w-full.flex.flex-col.gap-1');
				if (sliderContainer) sliderContainer.style.display = 'block';
			});

			const controls = dependencies.getControls();
			const camera = dependencies.getCamera();
			controls.object = camera;
			if (dependencies.cameraStates.pieces.perspective.position) {
				camera.position.copy(dependencies.cameraStates.pieces.perspective.position);
				controls.target.copy(dependencies.cameraStates.pieces.perspective.target);
			} else {
				updatePiecesCameraPosition();
			}
			controls.update();
			dependencies.updateCameraZoomDisplay();
		}

		saveCameraState();
		dependencies.ensurePiecesViewVisibility();
	}

	return {
		saveCameraState,
		restoreCameraState,
		toggleView,
		updatePiecesCameraPosition,
		toggleCamera
	};
}
