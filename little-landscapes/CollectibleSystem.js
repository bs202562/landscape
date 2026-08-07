import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Collectible definitions. Models are CC0 assets from Kenney's Nature Kit (kenney.nl).
const COLLECTIBLE_TYPES = [
	{
		key: 'mushroom',
		label: 'Mushrooms',
		icon: String.fromCodePoint(0x1F344),
		count: 8,
		model: 'Models/Collectibles/mushroom_red.glb',
		scale: 0.35,
		timeWindow: null, // always visible
		tileMatch: (name) => name.startsWith('Forest')
	},
	{
		key: 'flower',
		label: 'Flowers',
		icon: String.fromCodePoint(0x1F33C),
		count: 8,
		model: 'Models/Collectibles/flower_yellowA.glb',
		scale: 0.4,
		timeWindow: null,
		tileMatch: (name) => name === 'Grass' || name === 'GrassWaterEdge' || name === 'ForestEdge'
	},
	{
		key: 'firefly',
		label: 'Fireflies',
		icon: String.fromCodePoint(0x2728),
		count: 6,
		model: null, // procedural glowing sprite
		scale: 1,
		timeWindow: 'night', // only appears at night
		tileMatch: (name) => name === 'Grass' || name.startsWith('Forest') || name.startsWith('River')
	}
];

const PICKUP_RADIUS = 0.5;
const PICKUP_HEIGHT = 0.9;
const STORAGE_PREFIX = 'WFC_COLLECTED_';
// Ignore raycast hits above this height so treetops / roofs don't count as ground.
const MAX_GROUND_HEIGHT = 1.35;

function nightFactor(timeOfDay) {
	// timeOfDay: 0=midnight, 0.25=sunrise, 0.5=noon, 0.75=sunset.
	if (timeOfDay <= 0.2) return 1;
	if (timeOfDay < 0.27) return 1 - (timeOfDay - 0.2) / 0.07;
	if (timeOfDay < 0.73) return 0;
	if (timeOfDay < 0.8) return (timeOfDay - 0.73) / 0.07;
	return 1;
}

function createFireflyTexture() {
	const size = 64;
	const canvas = document.createElement('canvas');
	canvas.width = size;
	canvas.height = size;
	const context = canvas.getContext('2d');
	const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
	gradient.addColorStop(0, 'rgba(255, 250, 200, 1)');
	gradient.addColorStop(0.25, 'rgba(255, 235, 130, 0.9)');
	gradient.addColorStop(0.6, 'rgba(200, 255, 120, 0.25)');
	gradient.addColorStop(1, 'rgba(180, 255, 120, 0)');
	context.fillStyle = gradient;
	context.fillRect(0, 0, size, size);
	const texture = new THREE.CanvasTexture(canvas);
	texture.colorSpace = THREE.SRGBColorSpace;
	return texture;
}

export function createCollectibleSystem(dependencies) {
	const raycaster = new THREE.Raycaster();
	const downDirection = new THREE.Vector3(0, -1, 0);
	const rayOrigin = new THREE.Vector3();

	const group = new THREE.Group();
	group.name = 'Collectibles';
	dependencies.scene.add(group);

	const modelTemplates = {};
	let fireflyTexture = null;
	let items = [];
	let activeSeed = null;
	let audioContext = null;
	let toastTimer = null;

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

	function sampleGroundHeight(x, z) {
		rayOrigin.set(x, 25, z);
		raycaster.set(rayOrigin, downDirection);
		const intersects = raycaster.intersectObjects(collectGroundObjects(), true);
		for (const hit of intersects) {
			if (hit.point.y <= MAX_GROUND_HEIGHT) return hit.point.y;
		}
		return null;
	}

	async function loadModels() {
		const loader = new GLTFLoader();
		const loads = COLLECTIBLE_TYPES.filter((type) => type.model).map((type) =>
			new Promise((resolve) => {
				loader.load(type.model, (gltf) => {
					gltf.scene.traverse((child) => {
						if (child.isMesh) {
							child.castShadow = true;
							child.receiveShadow = false;
						}
					});
					modelTemplates[type.key] = gltf.scene;
					resolve();
				}, undefined, (error) => {
					console.error(`Failed to load collectible model ${type.model}`, error);
					resolve();
				});
			})
		);
		await Promise.all(loads);
	}

	function loadCollectedIds(seed) {
		try {
			const stored = localStorage.getItem(`${STORAGE_PREFIX}${seed}`);
			if (stored) return new Set(JSON.parse(stored));
		} catch (error) {
			console.error('Failed to load collectible progress', error);
		}
		return new Set();
	}

	function saveCollectedIds(seed, collectedIds) {
		localStorage.setItem(`${STORAGE_PREFIX}${seed}`, JSON.stringify([...collectedIds]));
	}

	function createFireflyObject() {
		if (!fireflyTexture) fireflyTexture = createFireflyTexture();
		const material = new THREE.SpriteMaterial({
			map: fireflyTexture,
			transparent: true,
			depthWrite: false,
			blending: THREE.AdditiveBlending
		});
		const sprite = new THREE.Sprite(material);
		sprite.scale.setScalar(0.22);
		return sprite;
	}

	function createItemObject(type) {
		if (type.key === 'firefly') return createFireflyObject();
		const template = modelTemplates[type.key];
		if (!template) return null;
		const object = template.clone(true);
		object.scale.setScalar(type.scale);
		return object;
	}

	function disposeItems() {
		items.forEach((item) => group.remove(item.object));
		items = [];
	}

	function rebuild() {
		disposeItems();
		const seed = dependencies.getCurrentSeed();
		if (seed === null) return;
		activeSeed = seed;
		const collectedIds = loadCollectedIds(seed);
		const random = dependencies.createRandom('collectibles');

		COLLECTIBLE_TYPES.forEach((type) => {
			// Candidate cells whose collapsed tile matches this collectible type.
			const candidates = [];
			dependencies.wfc.grid.forEach((cell, index) => {
				if (cell.collapsed && cell.tile && type.tileMatch(cell.tile.name)) candidates.push(index);
			});
			// Seeded shuffle.
			for (let i = candidates.length - 1; i > 0; i--) {
				const j = Math.floor(random() * (i + 1));
				[candidates[i], candidates[j]] = [candidates[j], candidates[i]];
			}

			let placed = 0;
			for (const cellIndex of candidates) {
				if (placed >= type.count) break;
				const gridX = cellIndex % dependencies.gridWidth;
				const gridZ = Math.floor(cellIndex / dependencies.gridWidth);
				const worldX = gridX * dependencies.cellSize + (random() - 0.5) * dependencies.cellSize * 0.6;
				const worldZ = gridZ * dependencies.cellSize + (random() - 0.5) * dependencies.cellSize * 0.6;
				const phase = random() * Math.PI * 2;
				const groundY = sampleGroundHeight(worldX, worldZ);
				if (groundY === null || groundY < -0.1) continue; // skip water / holes

				const id = `${type.key}:${placed}`;
				const collected = collectedIds.has(id);
				const object = createItemObject(type);
				if (!object) break;
				const hoverHeight = type.key === 'firefly' ? 0.45 + random() * 0.35 : 0;
				object.position.set(worldX, groundY + hoverHeight, worldZ);
				object.visible = !collected;
				group.add(object);
				items.push({
					id,
					type,
					object,
					baseY: groundY + hoverHeight,
					phase,
					collected
				});
				placed++;
			}
		});

		updatePanel();
	}

	function playPickupSound() {
		try {
			if (!audioContext) audioContext = new (window.AudioContext || window.webkitAudioContext)();
			const now = audioContext.currentTime;
			const oscillator = audioContext.createOscillator();
			const gain = audioContext.createGain();
			oscillator.type = 'sine';
			oscillator.frequency.setValueAtTime(880, now);
			oscillator.frequency.exponentialRampToValueAtTime(1480, now + 0.09);
			gain.gain.setValueAtTime(0.12, now);
			gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
			oscillator.connect(gain).connect(audioContext.destination);
			oscillator.start(now);
			oscillator.stop(now + 0.2);
		} catch (error) {
			// Audio is a nicety; never let it break the game loop.
		}
	}

	function showToast(text) {
		const toast = document.getElementById('collectibleToast');
		if (!toast) return;
		toast.textContent = text;
		toast.classList.add('visible');
		if (toastTimer) clearTimeout(toastTimer);
		toastTimer = setTimeout(() => toast.classList.remove('visible'), 2200);
	}

	function counts() {
		const byType = {};
		COLLECTIBLE_TYPES.forEach((type) => {
			byType[type.key] = { collected: 0, total: 0, label: type.label, icon: type.icon };
		});
		items.forEach((item) => {
			byType[item.type.key].total++;
			if (item.collected) byType[item.type.key].collected++;
		});
		return byType;
	}

	function updatePanel() {
		const panel = document.getElementById('collectiblePanel');
		if (!panel) return;
		if (items.length === 0) {
			panel.style.display = 'none';
			return;
		}
		panel.style.display = 'flex';
		const byType = counts();
		panel.innerHTML = COLLECTIBLE_TYPES
			.filter((type) => byType[type.key].total > 0)
			.map((type) => {
				const entry = byType[type.key];
				const done = entry.collected >= entry.total;
				return `<span class="collectibleEntry${done ? ' done' : ''}">${entry.icon} ${entry.collected}/${entry.total}</span>`;
			})
			.join('');
	}

	function collect(item) {
		item.collected = true;
		item.object.visible = false;
		const collectedIds = loadCollectedIds(activeSeed);
		collectedIds.add(item.id);
		saveCollectedIds(activeSeed, collectedIds);
		playPickupSound();
		updatePanel();

		const byType = counts();
		const entry = byType[item.type.key];
		showToast(`${item.type.icon} ${item.type.label} ${entry.collected}/${entry.total}`);

		const allDone = Object.values(byType).every((typeEntry) => typeEntry.collected >= typeEntry.total);
		if (allDone) {
			setTimeout(() => showToast('Island complete! Try another seed for a new island.'), 1200);
		}
	}

	function isItemVisible(item, timeOfDay) {
		if (item.type.timeWindow === 'night') return nightFactor(timeOfDay) > 0.5;
		return true;
	}

	function update(dt, time) {
		if (items.length === 0) return;
		const inGenerationView = dependencies.getCurrentView() === 'generation';
		group.visible = inGenerationView;
		if (!inGenerationView) return;

		const timeOfDay = dependencies.getTimeOfDay();
		const night = nightFactor(timeOfDay);
		const playerPosition = dependencies.getPlayerPosition();

		items.forEach((item) => {
			if (item.collected) return;
			const object = item.object;

			if (item.type.key === 'firefly') {
				// Fade with nightfall, wander gently, pulse.
				const visible = night > 0.02;
				object.visible = visible;
				if (!visible) return;
				object.material.opacity = night * (0.55 + 0.45 * Math.sin(time * 2.4 + item.phase));
				object.position.x += Math.sin(time * 0.7 + item.phase) * dt * 0.18;
				object.position.z += Math.cos(time * 0.55 + item.phase * 1.7) * dt * 0.18;
				object.position.y = item.baseY + Math.sin(time * 1.3 + item.phase) * 0.08;
			} else {
				// Gentle idle bob + spin so items read as pickups.
				object.rotation.y = time * 0.8 + item.phase;
				object.position.y = item.baseY + (Math.sin(time * 1.6 + item.phase) * 0.5 + 0.5) * 0.04;
			}

			if (playerPosition && isItemVisible(item, timeOfDay)) {
				const dx = object.position.x - playerPosition.x;
				const dz = object.position.z - playerPosition.z;
				const dy = object.position.y - playerPosition.y;
				if (dx * dx + dz * dz < PICKUP_RADIUS * PICKUP_RADIUS && Math.abs(dy) < PICKUP_HEIGHT) {
					collect(item);
				}
			}
		});
	}

	return {
		loadModels,
		rebuild,
		update,
		getItems: () => items.map((item) => ({
			id: item.id,
			type: item.type.key,
			collected: item.collected,
			x: item.object.position.x,
			y: item.object.position.y,
			z: item.object.position.z
		}))
	};
}
