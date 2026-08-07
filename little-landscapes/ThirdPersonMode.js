import * as THREE from 'three';

const PLAYER_SIZE = 0.22;
const WALK_SPEED = 1.6;
const RUN_SPEED = 3.2;
const JUMP_VELOCITY = 3.2;
const GRAVITY = 15;
const MOUSE_SENSITIVITY = 0.0032;
const MIN_PITCH = -0.1;
const MAX_PITCH = 1.25;
const MIN_CAMERA_DISTANCE = 0.8;
const MAX_CAMERA_DISTANCE = 4;
const DEFAULT_CAMERA_DISTANCE = 1.8;
const CAMERA_LOOK_HEIGHT = 0.3;
// Ignore raycast hits above this height so treetops / roofs don't count as ground.
const MAX_WALKABLE_HEIGHT = 1.35;
const FALL_START_DROP = 0.15;

const MOVEMENT_KEY_CODES = new Set([
	'KeyW', 'KeyA', 'KeyS', 'KeyD',
	'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
	'Space', 'ShiftLeft', 'ShiftRight'
]);

function isTypingTarget(event) {
	const target = event.target;
	return target instanceof HTMLElement
		&& (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
}

function wrapAngle(angle) {
	return Math.atan2(Math.sin(angle), Math.cos(angle));
}

export function createThirdPersonMode(dependencies) {
	const raycaster = new THREE.Raycaster();
	const downDirection = new THREE.Vector3(0, -1, 0);
	const rayOrigin = new THREE.Vector3();
	const moveDirection = new THREE.Vector3();
	const cameraOffset = new THREE.Vector3();
	const lookTarget = new THREE.Vector3();
	const savedCameraPosition = new THREE.Vector3();
	const savedControlsTarget = new THREE.Vector3();
	const pressedKeys = new Set();

	const minX = -dependencies.cellSize / 2 + PLAYER_SIZE / 2;
	const maxX = (dependencies.gridWidth - 1) * dependencies.cellSize + dependencies.cellSize / 2 - PLAYER_SIZE / 2;
	const minZ = -dependencies.cellSize / 2 + PLAYER_SIZE / 2;
	const maxZ = (dependencies.gridHeight - 1) * dependencies.cellSize + dependencies.cellSize / 2 - PLAYER_SIZE / 2;

	let active = false;
	let player = null;
	let yaw = Math.PI * 0.85;
	let pitch = 0.42;
	let cameraDistance = DEFAULT_CAMERA_DISTANCE;
	let verticalVelocity = 0;
	let grounded = true;
	let groundHeight = 0;
	let walkBob = 0;
	let walkCycleTime = 0;

	function createPlayer() {
		const group = new THREE.Group();
		const bodyMaterial = new THREE.MeshToonMaterial({ color: 0xff7043 });
		const body = new THREE.Mesh(new THREE.BoxGeometry(PLAYER_SIZE, PLAYER_SIZE, PLAYER_SIZE), bodyMaterial);
		body.castShadow = true;
		body.receiveShadow = true;
		body.position.y = PLAYER_SIZE / 2;

		const eyeMaterial = new THREE.MeshBasicMaterial({ color: 0x26333f });
		const eyeGeometry = new THREE.BoxGeometry(PLAYER_SIZE * 0.15, PLAYER_SIZE * 0.22, PLAYER_SIZE * 0.07);
		const leftEye = new THREE.Mesh(eyeGeometry, eyeMaterial);
		leftEye.position.set(-PLAYER_SIZE * 0.22, PLAYER_SIZE * 0.13, PLAYER_SIZE / 2);
		const rightEye = new THREE.Mesh(eyeGeometry, eyeMaterial);
		rightEye.position.set(PLAYER_SIZE * 0.22, PLAYER_SIZE * 0.13, PLAYER_SIZE / 2);
		body.add(leftEye);
		body.add(rightEye);

		group.add(body);
		group.position.set(
			(dependencies.gridWidth - 1) * dependencies.cellSize / 2,
			0,
			(dependencies.gridHeight - 1) * dependencies.cellSize / 2
		);
		return { group, body };
	}

	function collectGroundObjects() {
		const objects = [];
		const baseCellMesh = dependencies.cellMeshes[0]?.base?.mesh;
		if (baseCellMesh) objects.push(baseCellMesh);
		dependencies.cellMeshes.forEach((cellMesh) => {
			if (cellMesh.content && cellMesh.group.visible) objects.push(cellMesh.content);
		});
		Object.values(dependencies.instancedMeshes).forEach((mesh) => {
			if (mesh.visible) objects.push(mesh);
		});
		return objects;
	}

	function sampleGroundHeight(x, z, fallback) {
		rayOrigin.set(x, 25, z);
		raycaster.set(rayOrigin, downDirection);
		const intersects = raycaster.intersectObjects(collectGroundObjects(), true);
		// Hits are sorted near-to-far from above, so the first walkable hit is the highest surface.
		for (const hit of intersects) {
			if (hit.object === player?.body) continue;
			if (hit.point.y <= MAX_WALKABLE_HEIGHT) return hit.point.y;
		}
		return fallback;
	}

	function getCanvas() {
		return dependencies.getCanvas();
	}

	function isPointerLocked() {
		return document.pointerLockElement === getCanvas();
	}

	function showHelp(visible) {
		const help = document.getElementById('walkModeHelp');
		if (help) help.style.display = visible ? 'block' : 'none';
		const tutorialToast = document.getElementById('orbitPanHintToast');
		if (visible && tutorialToast) tutorialToast.style.display = 'none';
	}

	function updateModeHint() {
		dependencies.updateHint('third-person-hint', `Walk mode ${active ? 'on' : 'off'}`);
	}

	function enter() {
		if (active) return;
		if (dependencies.getCurrentView() !== 'generation') return;
		active = true;

		const camera = dependencies.getCamera();
		const controls = dependencies.getControls();
		savedCameraPosition.copy(camera.position);
		savedControlsTarget.copy(controls.target);
		controls.enabled = false;

		if (!player) player = createPlayer();
		groundHeight = sampleGroundHeight(player.group.position.x, player.group.position.z, 0);
		player.group.position.y = groundHeight;
		verticalVelocity = 0;
		grounded = true;
		dependencies.scene.add(player.group);

		getCanvas().requestPointerLock?.();
		showHelp(true);
		updateModeHint();
	}

	function exit() {
		if (!active) return;
		active = false;
		pressedKeys.clear();

		if (player) dependencies.scene.remove(player.group);
		if (isPointerLocked()) document.exitPointerLock();

		const camera = dependencies.getCamera();
		const controls = dependencies.getControls();
		controls.enabled = true;
		camera.position.copy(savedCameraPosition);
		controls.target.copy(savedControlsTarget);
		controls.update();

		showHelp(false);
		updateModeHint();
	}

	function toggle() {
		if (active) {
			exit();
		} else {
			enter();
		}
	}

	function onKeyDown(event) {
		if (isTypingTarget(event)) return;

		if (event.code === 'KeyP' && !event.repeat) {
			toggle();
			event.preventDefault();
			event.stopImmediatePropagation();
			return;
		}

		if (!active) return;

		if (event.code === 'Escape' && !isPointerLocked()) {
			exit();
			return;
		}

		if (MOVEMENT_KEY_CODES.has(event.code)) {
			pressedKeys.add(event.code);
			event.preventDefault();
			event.stopImmediatePropagation();
		}
	}

	function onKeyUp(event) {
		if (!active) return;
		if (MOVEMENT_KEY_CODES.has(event.code)) {
			pressedKeys.delete(event.code);
			event.stopImmediatePropagation();
		}
	}

	function onMouseMove(event) {
		if (!active || !isPointerLocked()) return;
		yaw = wrapAngle(yaw - event.movementX * MOUSE_SENSITIVITY);
		pitch = THREE.MathUtils.clamp(pitch + event.movementY * MOUSE_SENSITIVITY, MIN_PITCH, MAX_PITCH);
	}

	function onMouseDown() {
		if (!active || isPointerLocked()) return;
		getCanvas().requestPointerLock?.();
	}

	function onWheel(event) {
		if (!active) return;
		cameraDistance = THREE.MathUtils.clamp(
			cameraDistance + event.deltaY * 0.0015,
			MIN_CAMERA_DISTANCE,
			MAX_CAMERA_DISTANCE
		);
	}

	function onWindowBlur() {
		pressedKeys.clear();
	}

	function bind() {
		window.addEventListener('keydown', onKeyDown, true);
		window.addEventListener('keyup', onKeyUp, true);
		window.addEventListener('blur', onWindowBlur);
		document.addEventListener('mousemove', onMouseMove);
		document.addEventListener('wheel', onWheel, { passive: true });
		getCanvas().addEventListener('mousedown', onMouseDown);
		document.getElementById('thirdPersonButton')?.addEventListener('click', toggle);
		updateModeHint();
	}

	function readMovementInput() {
		const forwardInput =
			(pressedKeys.has('KeyW') || pressedKeys.has('ArrowUp') ? 1 : 0)
			- (pressedKeys.has('KeyS') || pressedKeys.has('ArrowDown') ? 1 : 0);
		const strafeInput =
			(pressedKeys.has('KeyD') || pressedKeys.has('ArrowRight') ? 1 : 0)
			- (pressedKeys.has('KeyA') || pressedKeys.has('ArrowLeft') ? 1 : 0);
		const forwardX = -Math.sin(yaw);
		const forwardZ = -Math.cos(yaw);
		moveDirection.set(
			forwardX * forwardInput + -forwardZ * strafeInput,
			0,
			forwardZ * forwardInput + forwardX * strafeInput
		);
		if (moveDirection.lengthSq() > 1) moveDirection.normalize();
		return moveDirection;
	}

	function update(dt) {
		if (!active) return;
		if (dependencies.getCurrentView() !== 'generation') {
			exit();
			return;
		}

		const clampedDt = Math.min(dt, 0.05);
		const position = player.group.position;

		const movement = readMovementInput();
		const moving = movement.lengthSq() > 0.0001;
		if (moving) {
			const running = pressedKeys.has('ShiftLeft') || pressedKeys.has('ShiftRight');
			const speed = running ? RUN_SPEED : WALK_SPEED;
			position.x = THREE.MathUtils.clamp(position.x + movement.x * speed * clampedDt, minX, maxX);
			position.z = THREE.MathUtils.clamp(position.z + movement.z * speed * clampedDt, minZ, maxZ);

			const targetRotation = Math.atan2(movement.x, movement.z);
			const rotationDelta = wrapAngle(targetRotation - player.group.rotation.y);
			player.group.rotation.y = wrapAngle(player.group.rotation.y + rotationDelta * Math.min(1, clampedDt * 12));
		}

		groundHeight = sampleGroundHeight(position.x, position.z, groundHeight);

		if (grounded && pressedKeys.has('Space')) {
			verticalVelocity = JUMP_VELOCITY;
			grounded = false;
		}

		if (!grounded) {
			verticalVelocity -= GRAVITY * clampedDt;
			position.y += verticalVelocity * clampedDt;
			if (verticalVelocity <= 0 && position.y <= groundHeight) {
				position.y = groundHeight;
				verticalVelocity = 0;
				grounded = true;
			}
		} else if (groundHeight < position.y - FALL_START_DROP) {
			// Walked off a ledge: start falling instead of snapping down.
			grounded = false;
			verticalVelocity = 0;
		} else {
			position.y = THREE.MathUtils.lerp(position.y, groundHeight, Math.min(1, clampedDt * 14));
		}

		if (moving && grounded) {
			walkCycleTime += clampedDt * 13;
			walkBob = Math.abs(Math.sin(walkCycleTime)) * PLAYER_SIZE * 0.12;
		} else {
			walkBob = THREE.MathUtils.lerp(walkBob, 0, Math.min(1, clampedDt * 10));
		}
		player.body.position.y = PLAYER_SIZE / 2 + walkBob;

		const camera = dependencies.getCamera();
		const controls = dependencies.getControls();
		lookTarget.copy(position);
		lookTarget.y += CAMERA_LOOK_HEIGHT;
		cameraOffset.set(
			Math.sin(yaw) * Math.cos(pitch),
			Math.sin(pitch),
			Math.cos(yaw) * Math.cos(pitch)
		).multiplyScalar(cameraDistance);
		camera.position.copy(lookTarget).add(cameraOffset);
		camera.position.y = Math.max(camera.position.y, groundHeight + 0.12);
		camera.lookAt(lookTarget);
		// Keep the orbit target on the player so the shadow camera stays focused on it.
		controls.target.copy(lookTarget);
	}

	bind();

	function teleport(x, z) {
		if (!active || !player) return;
		player.group.position.x = THREE.MathUtils.clamp(x, minX, maxX);
		player.group.position.z = THREE.MathUtils.clamp(z, minZ, maxZ);
		groundHeight = sampleGroundHeight(player.group.position.x, player.group.position.z, groundHeight);
		player.group.position.y = groundHeight;
		verticalVelocity = 0;
		grounded = true;
	}

	return {
		isActive: () => active,
		getPlayerPosition: () => (active && player ? player.group.position : null),
		teleport,
		enter,
		exit,
		toggle,
		update
	};
}
