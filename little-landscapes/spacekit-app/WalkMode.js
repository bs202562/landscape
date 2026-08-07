import * as THREE from 'three';

// Walk preview with a fixed 45-degree overhead camera (matches the 2D game's
// viewpoint): the camera sits south of the character looking north, pitched
// down 45 degrees, and only follows position. WASD moves in screen directions.
// Collision uses the generator's logical grid: crossing a cell boundary is
// allowed only where no wall was built (same room, or a door edge); cells
// outside the compound or holding a big structure block.

const WALK_SPEED = 9;
const RUN_SPEED = 18;
const CAMERA_PITCH = Math.PI / 4; // fixed 45 degrees
const MIN_DIST = 8;
const MAX_DIST = 40;
const DEFAULT_DIST = 20;

function isTypingTarget(event) {
	const t = event.target;
	return t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
}

export function createWalkMode({ scene, camera, controls, dom }) {
	let nav = null;
	let active = false;
	let player = null;
	let dist = DEFAULT_DIST;
	let walkCycle = 0;
	const keys = new Set();
	const savedCamera = new THREE.Vector3();
	const savedTarget = new THREE.Vector3();

	function createPlayer() {
		const group = new THREE.Group();
		const body = new THREE.Mesh(
			new THREE.BoxGeometry(1.1, 1.1, 1.1),
			new THREE.MeshToonMaterial({ color: 0xff7043 })
		);
		body.castShadow = true;
		body.position.y = 0.55;
		const eyeMat = new THREE.MeshBasicMaterial({ color: 0x26333f });
		const eyeGeo = new THREE.BoxGeometry(0.16, 0.24, 0.08);
		for (const sx of [-0.24, 0.24]) {
			const eye = new THREE.Mesh(eyeGeo, eyeMat);
			eye.position.set(sx, 0.14, 0.55);
			body.add(eye);
		}
		group.add(body);
		group.userData.body = body;
		return group;
	}

	function cellOf(px, pz) {
		return [
			Math.floor(px / nav.cellSize + nav.gridW / 2),
			Math.floor(pz / nav.cellSize + nav.gridH / 2)
		];
	}

	function cellWalkable(cx, cy) {
		if (cx < 0 || cx >= nav.gridW || cy < 0 || cy >= nav.gridH) return false;
		if (!nav.regionGrid[cy][cx]) return false;
		if (nav.structureCells.has(`${cx},${cy}`)) return false;
		return true;
	}

	function canMove(fromX, fromZ, toX, toZ) {
		const [fx, fy] = cellOf(fromX, fromZ);
		const [tx, ty] = cellOf(toX, toZ);
		if (fx === tx && fy === ty) return true;
		if (!cellWalkable(tx, ty)) return false;
		return !nav.blocked.has(`${fx},${fy}|${tx},${ty}`);
	}

	function onKeyDown(e) {
		if (isTypingTarget(e)) return;
		keys.add(e.code);
	}
	function onKeyUp(e) { keys.delete(e.code); }
	function onWheel(e) {
		if (!active) return;
		dist = Math.max(MIN_DIST, Math.min(MAX_DIST, dist + Math.sign(e.deltaY) * 2));
	}

	addEventListener('keydown', onKeyDown);
	addEventListener('keyup', onKeyUp);
	addEventListener('wheel', onWheel);

	function setNav(newNav) {
		nav = newNav;
		if (active && player) {
			player.position.set(nav.spawn[0], 0, nav.spawn[1]);
		}
	}

	function enter() {
		if (!nav) return;
		active = true;
		savedCamera.copy(camera.position);
		savedTarget.copy(controls.target);
		controls.enabled = false;
		player = createPlayer();
		player.position.set(nav.spawn[0], 0, nav.spawn[1]);
		scene.add(player);
	}

	function exit() {
		active = false;
		if (player) scene.remove(player);
		player = null;
		controls.enabled = true;
		camera.position.copy(savedCamera);
		controls.target.copy(savedTarget);
	}

	function toggle() { active ? exit() : enter(); return active; }

	function update(dt) {
		if (!active || !player || !nav) return;

		// screen-relative movement under the fixed camera: W = up (north/-z)
		let mx = 0, mz = 0;
		if (keys.has('KeyW') || keys.has('ArrowUp')) mz -= 1;
		if (keys.has('KeyS') || keys.has('ArrowDown')) mz += 1;
		if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
		if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;

		if (mx !== 0 || mz !== 0) {
			const speed = (keys.has('ShiftLeft') || keys.has('ShiftRight')) ? RUN_SPEED : WALK_SPEED;
			const len = Math.hypot(mx, mz);
			const stepX = mx / len * speed * dt;
			const stepZ = mz / len * speed * dt;
			const p = player.position;
			if (canMove(p.x, p.z, p.x + stepX, p.z)) p.x += stepX;
			if (canMove(p.x, p.z, p.x, p.z + stepZ)) p.z += stepZ;

			// character still turns to face where it walks
			const heading = Math.atan2(mx, mz);
			const body = player.userData.body;
			let delta = heading - body.rotation.y;
			delta = Math.atan2(Math.sin(delta), Math.cos(delta));
			body.rotation.y += delta * Math.min(1, dt * 12);
			walkCycle += dt * speed * 1.6;
			body.position.y = 0.55 + Math.abs(Math.sin(walkCycle)) * 0.12;
		} else {
			player.userData.body.position.y = 0.55;
		}

		// follow the room's floor height (smoothed so ramps read as slopes)
		if (nav.heightGrid) {
			const [ccx, ccy] = cellOf(player.position.x, player.position.z);
			if (ccx >= 0 && ccx < nav.gridW && ccy >= 0 && ccy < nav.gridH) {
				const targetY = nav.heightGrid[ccy][ccx];
				player.position.y += (targetY - player.position.y) * Math.min(1, dt * 8);
			}
		}

		// fixed 45-degree overhead camera, position-follow only
		const px = player.position.x, py = player.position.y, pz = player.position.z;
		const horiz = dist * Math.cos(CAMERA_PITCH);
		camera.position.set(px, py + dist * Math.sin(CAMERA_PITCH) + 1.2, pz + horiz);
		camera.lookAt(px, py + 0.8, pz);
	}

	return { toggle, update, setNav, isActive: () => active };
}
