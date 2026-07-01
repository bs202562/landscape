import * as THREE from 'three';

const CAMERA_STORAGE_KEY = 'WFC_CAMERA_STATE';

function ensureVector3(object, property) {
	if (!object[property]) {
		object[property] = new THREE.Vector3();
	}
	return object[property];
}

export function createCameraStates(gridWidth, gridHeight) {
	return {
		generation: {
			position: new THREE.Vector3(-8.238, 8.005, 31.76),
			target: new THREE.Vector3(10.508, 0.14, 8.268)
		},
		pieces: {
			cameraMode: 'perspective',
			perspective: {
				position: null,
				target: null
			},
			orthographic: {
				position: null,
				target: null,
				zoom: 1.0
			}
		}
	};
}

export function resetCameraStates(cameraStates, gridWidth, gridHeight, currentView) {
	const defaults = createCameraStates(gridWidth, gridHeight);
	cameraStates.generation.position.copy(defaults.generation.position);
	cameraStates.generation.target.copy(defaults.generation.target);
	cameraStates.pieces.cameraMode = defaults.pieces.cameraMode;
	cameraStates.pieces.perspective.position = null;
	cameraStates.pieces.perspective.target = null;
	cameraStates.pieces.orthographic.position = null;
	cameraStates.pieces.orthographic.target = null;
	cameraStates.pieces.orthographic.zoom = defaults.pieces.orthographic.zoom;
	delete cameraStates.pieces.orthographic.left;
	delete cameraStates.pieces.orthographic.right;
	delete cameraStates.pieces.orthographic.top;
	delete cameraStates.pieces.orthographic.bottom;
	saveCameraStatesToStorage(cameraStates, currentView);
}

export function loadCameraStates(cameraStates) {
	const stored = localStorage.getItem(CAMERA_STORAGE_KEY);
	if (stored) {
		try {
			const savedStates = JSON.parse(stored);
			if (savedStates.generation) {
				if (savedStates.generation.position) {
					ensureVector3(cameraStates.generation, 'position').copy(
						new THREE.Vector3().fromArray(savedStates.generation.position)
					);
				}
				if (savedStates.generation.target) {
					ensureVector3(cameraStates.generation, 'target').copy(
						new THREE.Vector3().fromArray(savedStates.generation.target)
					);
				}
			}
			if (savedStates.pieces) {
				if (savedStates.pieces.cameraMode) {
					cameraStates.pieces.cameraMode = savedStates.pieces.cameraMode;
				}
				if (savedStates.pieces.perspective) {
					if (savedStates.pieces.perspective.position) {
						ensureVector3(cameraStates.pieces.perspective, 'position').copy(
							new THREE.Vector3().fromArray(savedStates.pieces.perspective.position)
						);
					}
					if (savedStates.pieces.perspective.target) {
						ensureVector3(cameraStates.pieces.perspective, 'target').copy(
							new THREE.Vector3().fromArray(savedStates.pieces.perspective.target)
						);
					}
				}
				if (savedStates.pieces.orthographic) {
					if (savedStates.pieces.orthographic.position) {
						ensureVector3(cameraStates.pieces.orthographic, 'position').copy(
							new THREE.Vector3().fromArray(savedStates.pieces.orthographic.position)
						);
					}
					if (savedStates.pieces.orthographic.target) {
						ensureVector3(cameraStates.pieces.orthographic, 'target').copy(
							new THREE.Vector3().fromArray(savedStates.pieces.orthographic.target)
						);
					}
					if (savedStates.pieces.orthographic.zoom !== undefined) {
						cameraStates.pieces.orthographic.zoom = savedStates.pieces.orthographic.zoom;
					}
					if (savedStates.pieces.orthographic.left !== undefined) {
						cameraStates.pieces.orthographic.left = savedStates.pieces.orthographic.left;
					}
					if (savedStates.pieces.orthographic.right !== undefined) {
						cameraStates.pieces.orthographic.right = savedStates.pieces.orthographic.right;
					}
					if (savedStates.pieces.orthographic.top !== undefined) {
						cameraStates.pieces.orthographic.top = savedStates.pieces.orthographic.top;
					}
					if (savedStates.pieces.orthographic.bottom !== undefined) {
						cameraStates.pieces.orthographic.bottom = savedStates.pieces.orthographic.bottom;
					}
				}
			}

			return savedStates.currentView;
		} catch (error) {
			console.error("Failed to load camera states", error);
		}
	}
	return null;
}

export function saveCameraStatesToStorage(cameraStates, currentView) {
	const statesToSave = {
		currentView,
		generation: {
			position: cameraStates.generation.position.toArray(),
			target: cameraStates.generation.target.toArray()
		},
		pieces: {
			cameraMode: cameraStates.pieces.cameraMode,
			perspective: {
				position: cameraStates.pieces.perspective.position ? cameraStates.pieces.perspective.position.toArray() : null,
				target: cameraStates.pieces.perspective.target ? cameraStates.pieces.perspective.target.toArray() : null
			},
			orthographic: {
				position: cameraStates.pieces.orthographic.position ? cameraStates.pieces.orthographic.position.toArray() : null,
				target: cameraStates.pieces.orthographic.target ? cameraStates.pieces.orthographic.target.toArray() : null,
				zoom: cameraStates.pieces.orthographic.zoom,
				left: cameraStates.pieces.orthographic.left,
				right: cameraStates.pieces.orthographic.right,
				top: cameraStates.pieces.orthographic.top,
				bottom: cameraStates.pieces.orthographic.bottom
			}
		}
	};
	localStorage.setItem(CAMERA_STORAGE_KEY, JSON.stringify(statesToSave));
}

export function captureCameraState({ cameraStates, currentView, cameraMode, camera, orthoCamera, controls }) {
	if (currentView === 'generation') {
		cameraStates.generation.position.copy(camera.position);
		cameraStates.generation.target.copy(controls.target);
	} else if (currentView === 'pieces') {
		cameraStates.pieces.cameraMode = cameraMode;

		if (cameraMode === 'perspective') {
			ensureVector3(cameraStates.pieces.perspective, 'position').copy(camera.position);
			ensureVector3(cameraStates.pieces.perspective, 'target').copy(controls.target);
		} else {
			ensureVector3(cameraStates.pieces.orthographic, 'position').copy(orthoCamera.position);
			ensureVector3(cameraStates.pieces.orthographic, 'target').copy(controls.target);
			cameraStates.pieces.orthographic.zoom = orthoCamera.zoom;
			cameraStates.pieces.orthographic.left = orthoCamera.left;
			cameraStates.pieces.orthographic.right = orthoCamera.right;
			cameraStates.pieces.orthographic.top = orthoCamera.top;
			cameraStates.pieces.orthographic.bottom = orthoCamera.bottom;
		}
	}
	saveCameraStatesToStorage(cameraStates, currentView);
}

export function restoreCameraState({
	cameraStates,
	currentView,
	camera,
	orthoCamera,
	controls,
	updatePiecesCameraPosition,
	updateCameraZoomDisplay,
	setCameraButtonText
}) {
	if (currentView === 'generation') {
		camera.position.copy(cameraStates.generation.position);
		controls.target.copy(cameraStates.generation.target);
		controls.object = camera;
		controls.update();
		return 'perspective';
	}

	let cameraMode = cameraStates.pieces.cameraMode || 'perspective';
	if (cameraMode === 'perspective') {
		controls.object = camera;
		const perspectivePosition = cameraStates.pieces.perspective.position;
		const perspectiveTarget = cameraStates.pieces.perspective.target;
		if (perspectivePosition) {
			camera.position.copy(perspectivePosition);
		} else {
			updatePiecesCameraPosition();
		}
		if (perspectiveTarget) {
			controls.target.copy(perspectiveTarget);
		}
		controls.update();
		setCameraButtonText('Top Down');
	} else {
		controls.object = orthoCamera;
		const orthographicPosition = cameraStates.pieces.orthographic.position;
		const orthographicTarget = cameraStates.pieces.orthographic.target;
		if (orthographicPosition) {
			orthoCamera.position.copy(orthographicPosition);
		}
		if (orthographicTarget) {
			controls.target.copy(orthographicTarget);
		}
		if (cameraStates.pieces.orthographic.zoom !== undefined) {
			orthoCamera.zoom = cameraStates.pieces.orthographic.zoom;
		} else if (cameraStates.pieces.orthographic.left !== null) {
			orthoCamera.left = cameraStates.pieces.orthographic.left;
			orthoCamera.right = cameraStates.pieces.orthographic.right;
			orthoCamera.top = cameraStates.pieces.orthographic.top;
			orthoCamera.bottom = cameraStates.pieces.orthographic.bottom;
		}
		orthoCamera.updateProjectionMatrix();
		updateCameraZoomDisplay();
		controls.update();
		setCameraButtonText('Perspective');
	}
	return cameraMode;
}

export function calculateOrthoBounds(bounds) {
	const center = bounds.getCenter(new THREE.Vector3());
	const size = bounds.getSize(new THREE.Vector3());
	const aspect = window.innerWidth / window.innerHeight;
	const orthoHeight = Math.max(size.z, size.x / aspect) * 1.2;
	const orthoWidth = orthoHeight * aspect;

	return {
		left: -orthoWidth / 2,
		right: orthoWidth / 2,
		top: orthoHeight / 2,
		bottom: -orthoHeight / 2,
		height: orthoHeight,
		center
	};
}

export function applyOrthoBounds(bounds, orthoCamera, controls) {
	const orthoBounds = calculateOrthoBounds(bounds);
	orthoCamera.left = orthoBounds.left;
	orthoCamera.right = orthoBounds.right;
	orthoCamera.top = orthoBounds.top;
	orthoCamera.bottom = orthoBounds.bottom;
	orthoCamera.position.set(orthoBounds.center.x, orthoBounds.height / 2, orthoBounds.center.z);
	controls.target.copy(orthoBounds.center);
	orthoCamera.updateProjectionMatrix();
}
