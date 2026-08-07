import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createWalkMode } from './WalkMode.js';

// Reproduces the 2D party-game map design from
// D:/work_mine/godparty/GodClient/assets/maps/Desert/Desert.tscn.
// The layout (13 location polygons + 19 entrance doors + spawn point) was
// extracted into desert_layout.json. Cells are rasterized onto an 8-unit grid:
// every cell inside a location gets a floor plate, walls rise wherever two
// different locations (or a location and the outside desert) meet, and door
// gaps open at the entrance positions from the design.

const KIT_PATH = './3dassets/space-kit/';
const PROP_PATH = './3dassets/props/';
const CELL_SIZE = 8;

// display names + per-room prop pools, keyed by location name in the design
const ROOM_INFO = {
	MainHall: { label: 'Main Hall', color: '#ffd24a', props: [['Sofa', 1], ['Sofa_Small', 1], ['CardboardBoxes_2', 1], ['Crate', 1], ['Pallet', 0.8], ['Health', 0.5]], density: 0.45 },
	FountainPlaza: { label: 'Fountain', color: '#7fd4ff', center: 'WaterTank_Floor', props: [['Barrier_Single', 1], ['TrafficCone', 1], ['Debris_Papers_1', 1], ['Crate', 1], ['GasCan', 0.8], ['Sign', 0.8]], density: 0.5 },
	BellCorridor: { label: 'Bell', color: '#ffd24a', props: [['TrafficCone', 1], ['Debris_Papers_2', 1], ['Barrier_Single', 0.6]], density: 0.2 },
	BlueCanopy: { label: 'Canopy', color: '#7fb2ff', props: [['Sofa_Small', 1], ['Pallet', 1], ['CardboardBoxes_1', 1], ['Crate', 0.8], ['GasTank', 0.6]], density: 0.45 },
	MummyCoffin: { label: 'Mummy', color: '#ff9a2e', props: [['WoodPlanks', 1.5], ['Crate', 1], ['BearTrap_Open', 0.5], ['Debris_Pile', 0.7], ['ExplodingBarrel', 0.6], ['Sign', 0.6]], density: 0.55 },
	CentralAltar: { label: 'Altar', color: '#ff9a2e', center: 'WaterTank_Platform', props: [['ExplodingBarrel', 0.8], ['Crate', 1.2], ['Sign', 0.8], ['Pipes', 0.8], ['Barrier_Single', 0.8], ['Pallet', 0.8], ['Debris_Pile', 0.6]], density: 0.5 },
	Library: { label: 'Library', color: '#ffd24a', props: [['Sofa', 1], ['CardboardBoxes_3', 1.5], ['CardboardBoxes_4', 1.5], ['Pallet', 0.8], ['Crate', 0.8]], density: 0.55 },
	TravelerCamp: { label: 'Camp', color: '#a8e06b', props: [['Fence', 1.5], ['Fence_Long', 1], ['GasCan', 1], ['Pallet', 1], ['Crate', 1], ['Debris_Tires', 0.8]], density: 0.45 },
	OasisCourtyard: { label: 'Oasis', color: '#6be0a8', props: [['Tree_1', 2], ['Tree_2', 2], ['Tree_4', 1.5], ['Crate', 0.6], ['Debris_Papers_3', 0.5]], density: 0.45 },
	Storage: { label: 'Storage', color: '#ffd24a', props: [['Crate', 2], ['CardboardBoxes_2', 1.5], ['CardboardBoxes_3', 1.5], ['Pallet', 1.5], ['GasTank', 0.8]], density: 0.55 },
	DetentionRoom: { label: 'Jail', color: '#ff6b6b', props: [['MetalFence', 2], ['Barrier_Fixed', 0.8], ['Crate', 0.6]], density: 0.45 },
	ContainerArea: { label: 'Containers', color: '#ffd24a', props: [['Container_Long', 2], ['Container_Small', 2], ['Pallet', 1], ['Crate', 1]], density: 0.6 },
	StairCorridor: { label: 'Stairs', color: '#ffd24a', props: [['TrafficCone', 1], ['Barrier_Single', 0.8], ['Debris_Papers_1', 1]], density: 0.2 }
};

const OUTSIDE_PROPS = [
	['Barrier_Large', 1], ['SackTrench', 1], ['Debris_BrokenCar', 0.8],
	['Debris_Tires', 0.8], ['Tank', 0.4], ['StreetLight', 0.6],
	['Tree_3', 0.4], ['Debris_Pile', 0.8], ['BrickWall_1', 0.6]
];
// ruined buildings, ~8-10 units — about one full grid cell
const STRUCTURES = ['Structure_1', 'Structure_2', 'Structure_3', 'Structure_4'];

function mulberry32(seed) {
	let a = seed >>> 0;
	return function () {
		a |= 0; a = a + 0x6D2B79F5 | 0;
		let t = Math.imul(a ^ a >>> 15, 1 | a);
		t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	};
}

function weightedName(pool, rng) {
	let total = 0;
	for (const [, w] of pool) total += w;
	let r = rng() * total;
	for (const [name, w] of pool) {
		r -= w;
		if (r <= 0) return name;
	}
	return pool[pool.length - 1][0];
}

function pointInPoly(px, py, poly) {
	let inside = false;
	for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
		const [xi, yi] = poly[i], [xj, yj] = poly[j];
		if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) {
			inside = !inside;
		}
	}
	return inside;
}

class SpaceKitApp {
	constructor() {
		this.models = {};
		this.mapGroup = null;
		this.labelMaterials = {};
		this.layout = null;
		this.initScene();
	}

	initScene() {
		this.scene = new THREE.Scene();
		this.scene.background = new THREE.Color(0xd9c39a);
		this.scene.fog = new THREE.Fog(0xd9c39a, 160, 420);

		this.camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.5, 800);
		this.camera.position.set(90, 110, 115);

		this.renderer = new THREE.WebGLRenderer({ antialias: true });
		this.renderer.setSize(innerWidth, innerHeight);
		this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
		this.renderer.shadowMap.enabled = true;
		this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
		document.body.appendChild(this.renderer.domElement);

		this.controls = new OrbitControls(this.camera, this.renderer.domElement);
		this.controls.target.set(0, 0, 0);
		this.controls.maxPolarAngle = Math.PI / 2.05;

		const hemi = new THREE.HemisphereLight(0xfff3d8, 0x9a7b4f, 1.0);
		this.scene.add(hemi);

		const sun = new THREE.DirectionalLight(0xffe7bd, 2.4);
		sun.position.set(90, 130, 60);
		sun.castShadow = true;
		sun.shadow.mapSize.set(4096, 4096);
		const s = 160;
		sun.shadow.camera.left = -s; sun.shadow.camera.right = s;
		sun.shadow.camera.top = s; sun.shadow.camera.bottom = -s;
		sun.shadow.camera.far = 400;
		sun.shadow.bias = -0.0005;
		this.scene.add(sun);

		const ground = new THREE.Mesh(
			new THREE.PlaneGeometry(1200, 1200),
			new THREE.MeshLambertMaterial({ color: 0xc9a96e })
		);
		ground.rotation.x = -Math.PI / 2;
		ground.position.y = -0.05;
		ground.receiveShadow = true;
		this.scene.add(ground);

		addEventListener('resize', () => {
			this.camera.aspect = innerWidth / innerHeight;
			this.camera.updateProjectionMatrix();
			this.renderer.setSize(innerWidth, innerHeight);
		});

		this.walkMode = createWalkMode({
			scene: this.scene,
			camera: this.camera,
			controls: this.controls,
			dom: this.renderer.domElement
		});

		const clock = new THREE.Clock();
		this.renderer.setAnimationLoop(() => {
			const dt = Math.min(clock.getDelta(), 0.1);
			if (this.walkMode.isActive()) {
				this.walkMode.update(dt);
			} else {
				this.controls.update();
			}
			this.renderer.render(this.scene, this.camera);
		});
	}

	async loadModels(statusEl) {
		const loader = new GLTFLoader();
		const jobs = [];
		const addJob = (name, url) => {
			jobs.push(loader.loadAsync(url).then(gltf => {
				gltf.scene.traverse(o => {
					if (o.isMesh) {
						o.castShadow = true;
						o.receiveShadow = true;
						if (o.material && o.material.map) {
							o.material.map.colorSpace = THREE.SRGBColorSpace;
						}
					}
				});
				this.models[name] = gltf.scene;
			}).catch(err => console.warn(`Failed to load ${url}:`, err)));
		};

		addJob('Floor', KIT_PATH + 'template-floor.glb');
		addJob('WallStrip', KIT_PATH + 'template-wall.glb');
		addJob('WallPost', KIT_PATH + 'template-wall-corner.glb');
		const propNames = new Set([...OUTSIDE_PROPS.map(p => p[0]), ...STRUCTURES]);
		for (const info of Object.values(ROOM_INFO)) {
			for (const [name] of info.props) propNames.add(name);
			if (info.center) propNames.add(info.center);
		}
		for (const name of propNames) addJob(name, `${PROP_PATH}${name}.gltf`);

		statusEl.textContent = `loading ${jobs.length} models...`;
		const layoutJob = fetch('./desert_layout.json').then(r => r.json()).then(j => { this.layout = j; });
		await Promise.all([...jobs, layoutJob]);
		statusEl.textContent = '';
	}

	spawn(name, x, z, rotY, parent, scale = 1, y = 0) {
		const template = this.models[name];
		if (!template) return null;
		const obj = template.clone(true);
		obj.name = name; // stable node names in the scene tree and exported GLB
		obj.position.set(x, y, z);
		obj.rotation.y = rotY;
		if (scale !== 1) obj.scale.setScalar(scale);
		parent.add(obj);
		return obj;
	}

	labelMaterial(text, color) {
		const key = text + color;
		if (!this.labelMaterials[key]) {
			const canvas = document.createElement('canvas');
			const square = text.length <= 2; // single letters go on square planes
			canvas.width = square ? 256 : 512;
			canvas.height = square ? 256 : 128;
			const ctx = canvas.getContext('2d');
			ctx.font = `bold ${square ? 170 : 72}px system-ui, sans-serif`;
			ctx.textAlign = 'center';
			ctx.textBaseline = 'middle';
			ctx.lineWidth = square ? 14 : 8;
			ctx.strokeStyle = 'rgba(40,30,10,0.6)';
			ctx.fillStyle = color;
			ctx.strokeText(text, canvas.width / 2, canvas.height / 2 + 6);
			ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 6);
			const tex = new THREE.CanvasTexture(canvas);
			tex.colorSpace = THREE.SRGBColorSpace;
			this.labelMaterials[key] = new THREE.MeshBasicMaterial({
				map: tex, transparent: true, depthWrite: false
			});
		}
		return this.labelMaterials[key];
	}

	generate(seed, gridW, heightTerrain = false) {
		const rng = mulberry32(seed);
		const layout = this.layout;

		// optional height terrain: some rooms sit 2 units higher, doors get ramps.
		// Heights are drawn per location in a fixed order so they are seed-stable.
		const ROOM_RAISE = 2;
		const heights = {};
		for (const loc of this.layout.locations) {
			heights[loc.name] = (heightTerrain && rng() < 0.4) ? ROOM_RAISE : 0;
		}

		// --- world bounds of the 2D design (pixels) ---
		let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
		for (const loc of layout.locations) {
			for (const [x, y] of loc.poly) {
				minX = Math.min(minX, x); maxX = Math.max(maxX, x);
				minY = Math.min(minY, y); maxY = Math.max(maxY, y);
			}
		}
		const pxPerCell = (maxX - minX) / gridW;
		const gridH = Math.ceil((maxY - minY) / pxPerCell);

		// design pixel -> 3D world unit
		const toWorld = (px, py) => [
			(px - (minX + maxX) / 2) / pxPerCell * CELL_SIZE,
			(py - (minY + maxY) / 2) / pxPerCell * CELL_SIZE
		];

		// --- rasterize: which location owns each cell ---
		const region = []; // region[y][x] = location name or null
		for (let cy = 0; cy < gridH; cy++) {
			region.push([]);
			for (let cx = 0; cx < gridW; cx++) {
				const px = minX + (cx + 0.5) * pxPerCell;
				const py = minY + (cy + 0.5) * pxPerCell;
				let owner = null;
				for (const loc of layout.locations) {
					if (pointInPoly(px, py, loc.poly)) { owner = loc.name; break; }
				}
				region[cy].push(owner);
			}
		}

		if (this.mapGroup) this.scene.remove(this.mapGroup);
		this.mapGroup = new THREE.Group();
		// base terrain (floors/walls/ramps) and decoration split into two groups
		// so the export can optionally leave the props out
		this.baseGroup = new THREE.Group();
		this.baseGroup.name = 'BaseTerrain';
		this.decorGroup = new THREE.Group();
		this.decorGroup.name = 'Decoration';
		this.mapGroup.add(this.baseGroup, this.decorGroup);
		this.scene.add(this.mapGroup);
		const base = this.baseGroup;
		const decor = this.decorGroup;

		const cellCenter = (cx, cy) => [
			(cx + 0.5 - gridW / 2) * CELL_SIZE,
			(cy + 0.5 - gridH / 2) * CELL_SIZE
		];
		const heightOf = (cx, cy) => {
			const r = at(cx, cy);
			return r ? heights[r] : 0;
		};

		// --- collect boundary edges (between two cells of different ownership) ---
		// edge = { x, z, vertical, a, b } where a/b are region names (null = outside)
		const edges = [];
		const at = (cx, cy) => (cx < 0 || cx >= gridW || cy < 0 || cy >= gridH) ? null : region[cy][cx];
		for (let cy = 0; cy < gridH; cy++) {
			for (let cx = 0; cx < gridW; cx++) {
				const here = at(cx, cy);
				const east = at(cx + 1, cy);
				const south = at(cx, cy + 1);
				const [wx, wz] = cellCenter(cx, cy);
				if (here !== east && (here || east)) {
					edges.push({ x: wx + CELL_SIZE / 2, z: wz, vertical: true, a: here, b: east, c1: [cx, cy], c2: [cx + 1, cy] });
				}
				if (here !== south && (here || south)) {
					edges.push({ x: wx, z: wz + CELL_SIZE / 2, vertical: false, a: here, b: south, c1: [cx, cy], c2: [cx, cy + 1] });
				}
				// west/north grid borders are nobody's east/south neighbor —
				// check them explicitly or the outer wall is missing on those sides
				if (cx === 0 && here) {
					edges.push({ x: wx - CELL_SIZE / 2, z: wz, vertical: true, a: null, b: here, c1: [-1, cy], c2: [cx, cy] });
				}
				if (cy === 0 && here) {
					edges.push({ x: wx, z: wz - CELL_SIZE / 2, vertical: false, a: null, b: here, c1: [cx, -1], c2: [cx, cy] });
				}
			}
		}

		// --- open door gaps at the entrance positions from the design ---
		const doorEdges = new Set();
		for (const ent of layout.entrances) {
			const a = ent.a.replace(/\d+$/, '');
			const b = ent.b.replace(/\d+$/, '');
			const [ex, ez] = toWorld(ent.mid[0], ent.mid[1]);
			// candidate edges: separate exactly these two regions.
			// Edges touching the outside (null side) are never door candidates —
			// the outer perimeter stays fully walled.
			let candidates = edges.filter(e =>
				e.a && e.b && ((e.a === a && e.b === b) || (e.a === b && e.b === a)));
			if (candidates.length === 0) {
				// raster too coarse here: fall back to any interior edge of either region
				candidates = edges.filter(e =>
					e.a && e.b && (e.a === a || e.b === a || e.a === b || e.b === b));
				console.warn(`Entrance ${a}<->${b}: no exact boundary edge, using fallback`);
			}
			candidates.sort((e1, e2) =>
				Math.hypot(e1.x - ex, e1.z - ez) - Math.hypot(e2.x - ex, e2.z - ez));
			const doorCells = ent.len > pxPerCell * 1.5 ? 2 : 1;
			for (let i = 0; i < Math.min(doorCells, candidates.length); i++) {
				doorEdges.add(candidates[i]);
			}
		}

		// --- floors ---
		for (let cy = 0; cy < gridH; cy++) {
			for (let cx = 0; cx < gridW; cx++) {
				if (!region[cy][cx]) continue;
				const [wx, wz] = cellCenter(cx, cy);
				const fy = heightOf(cx, cy);
				// template-floor is a flat 4x4 plate; four of them pave one 8x8 cell
				for (const ox of [-2, 2]) {
					for (const oz of [-2, 2]) {
						this.spawn('Floor', wx + ox, wz + oz, 0, base, 1, fy);
					}
				}
				// skirt so raised floors don't float above the sand
				if (fy > 0) {
					// top sits 0.25 below the floor plates: far enough that distant
					// top-down views can't z-fight the two surfaces into stripes
					const skirt = new THREE.Mesh(
						new THREE.BoxGeometry(CELL_SIZE, fy - 0.25, CELL_SIZE),
						new THREE.MeshLambertMaterial({ color: 0xa08a5f })
					);
					skirt.position.set(wx, (fy - 0.25) / 2, wz);
					skirt.receiveShadow = true;
					base.add(skirt);
				}
			}
		}

		// --- walls (two 4-unit strips per closed edge, straddling the boundary) ---
		const postPoints = new Map(); // lattice corner -> lowest wall base height
		const notePost = (px, pz, y) => {
			const key = `${px},${pz}`;
			postPoints.set(key, Math.min(postPoints.has(key) ? postPoints.get(key) : Infinity, y));
		};
		const edgeBaseY = (e) => Math.min(
			heightOf(e.c1[0], e.c1[1]),
			heightOf(e.c2[0], e.c2[1])
		);
		for (const e of edges) {
			if (doorEdges.has(e)) continue;
			const wy = edgeBaseY(e); // wall grows from the lower floor, covers the step
			if (e.vertical) {
				this.spawn('WallStrip', e.x + 0.5, e.z - 2, Math.PI / 2, base, 1, wy);
				this.spawn('WallStrip', e.x + 0.5, e.z + 2, Math.PI / 2, base, 1, wy);
				notePost(e.x, e.z - CELL_SIZE / 2, wy);
				notePost(e.x, e.z + CELL_SIZE / 2, wy);
			} else {
				this.spawn('WallStrip', e.x - 2, e.z + 0.5, 0, base, 1, wy);
				this.spawn('WallStrip', e.x + 2, e.z + 0.5, 0, base, 1, wy);
				notePost(e.x - CELL_SIZE / 2, e.z, wy);
				notePost(e.x + CELL_SIZE / 2, e.z, wy);
			}
		}
		// corner pillars at every wall endpoint: seals the 1-unit hole where wall
		// lines turn at raster steps, doubles as door frames, and gives the outer
		// rampart the pillar rhythm of the 2D design
		for (const [key, py] of postPoints) {
			const [px, pz] = key.split(',').map(Number);
			this.spawn('WallPost', px + 0.5, pz + 0.5, 0, base, 1, py);
		}

		// ramps at doors that connect rooms of different heights
		for (const e of doorEdges) {
			const h1 = heightOf(e.c1[0], e.c1[1]);
			const h2 = heightOf(e.c2[0], e.c2[1]);
			if (h1 === h2) continue;
			const dh = h2 - h1;
			const L = 6; // ramp run across the boundary
			const geom = e.vertical
				? new THREE.BoxGeometry(L, 0.4, CELL_SIZE)
				: new THREE.BoxGeometry(CELL_SIZE, 0.4, L);
			const ramp = new THREE.Mesh(geom, new THREE.MeshLambertMaterial({ color: 0x6b7078 }));
			ramp.position.set(e.x, (h1 + h2) / 2 - 0.12, e.z);
			if (e.vertical) {
				ramp.rotation.z = Math.atan2(dh, L); // rises toward +x when c2 is higher
			} else {
				ramp.rotation.x = -Math.atan2(dh, L); // rises toward +z when c2 is higher
			}
			ramp.castShadow = true;
			ramp.receiveShadow = true;
			base.add(ramp);
		}

		// --- per-room labels, centerpieces and props ---
		const roomCells = {};
		for (let cy = 0; cy < gridH; cy++) {
			for (let cx = 0; cx < gridW; cx++) {
				const r = region[cy][cx];
				if (!r) continue;
				(roomCells[r] = roomCells[r] || []).push([cx, cy]);
			}
		}
		const structureCells = new Set(); // cells occupied by a big structure

		// --- showcase: every non-tree asset appears exactly ONCE, all of them
		// arranged in the map's central room. Trees are exempt and still scatter. ---
		const TREES = new Set(['Tree_1', 'Tree_2', 'Tree_3', 'Tree_4']);
		const uniqueProps = [];
		const seenProp = new Set();
		const addUnique = (n) => {
			if (!TREES.has(n) && !seenProp.has(n)) { seenProp.add(n); uniqueProps.push(n); }
		};
		for (const info of Object.values(ROOM_INFO)) {
			for (const [n] of info.props) addUnique(n);
			if (info.center) addUnique(info.center);
		}
		for (const [n] of OUTSIDE_PROPS) addUnique(n);
		for (const n of STRUCTURES) addUnique(n);

		// central room = the one owning the map's middle cell (falls back to the largest)
		let centerRoom = at(Math.floor(gridW / 2), Math.floor(gridH / 2));
		if (!centerRoom || !roomCells[centerRoom]) {
			centerRoom = Object.entries(roomCells).sort((a, b) => b[1].length - a[1].length)[0][0];
		}
		{
			const cells = roomCells[centerRoom];
			const roomY = heights[centerRoom];
			let sx = 0, sz = 0;
			for (const [cx, cy] of cells) {
				const [wx, wz] = cellCenter(cx, cy);
				sx += wx; sz += wz;
			}
			const cx0 = sx / cells.length, cz0 = sz / cells.length;
			const [spawnWx, spawnWz] = toWorld(layout.spawn[0], layout.spawn[1]);

			// big structures get a full interior cell each
			const interior = cells.filter(([cx, cy]) =>
				at(cx + 1, cy) === centerRoom && at(cx - 1, cy) === centerRoom &&
				at(cx, cy + 1) === centerRoom && at(cx, cy - 1) === centerRoom);
			const bigProps = uniqueProps.filter(n => STRUCTURES.includes(n));
			const smallProps = uniqueProps.filter(n => !STRUCTURES.includes(n));
			for (const name of bigProps) {
				const spot = interior.find(([cx, cy]) => {
					if (structureCells.has(`${cx},${cy}`)) return false;
					for (const key of structureCells) {
						const [ox, oy] = key.split(',').map(Number);
						if (Math.abs(ox - cx) < 2 && Math.abs(oy - cy) < 2) return false;
					}
					return true;
				});
				if (!spot) { console.warn(`no room for ${name} in ${centerRoom}`); continue; }
				const [wx, wz] = cellCenter(spot[0], spot[1]);
				this.spawn(name, wx, wz, Math.floor(rng() * 4) * Math.PI / 2, decor, 1, roomY);
				structureCells.add(`${spot[0]},${spot[1]}`);
			}

			// small props: four quarter-slots per remaining cell, keeping the room
			// label and the spawn star clear
			const slots = [];
			for (const [cx, cy] of cells) {
				if (structureCells.has(`${cx},${cy}`)) continue;
				const [wx, wz] = cellCenter(cx, cy);
				for (const ox of [-2, 2]) {
					for (const oz of [-2, 2]) {
						const px = wx + ox, pz = wz + oz;
						if (Math.abs(px - cx0) < 8 && Math.abs(pz - cz0) < 3) continue;
						if (Math.hypot(px - spawnWx, pz - spawnWz) < 4) continue;
						slots.push([px, pz]);
					}
				}
			}
			// seeded shuffle so the arrangement varies per seed
			for (let i = slots.length - 1; i > 0; i--) {
				const j = Math.floor(rng() * (i + 1));
				[slots[i], slots[j]] = [slots[j], slots[i]];
			}
			smallProps.forEach((name, i) => {
				if (i >= slots.length) { console.warn(`showcase out of slots at ${name}`); return; }
				const [px, pz] = slots[i];
				const jx = (rng() - 0.5) * 1.2, jz = (rng() - 0.5) * 1.2;
				this.spawn(name, px + jx, pz + jz, rng() * Math.PI * 2, decor, 1, roomY);
			});
		}

		// --- room labels + tree scatter (trees are the only repeating prop) ---
		for (const [name, cells] of Object.entries(roomCells)) {
			const info = ROOM_INFO[name];
			if (!info) continue;
			let sx = 0, sz = 0;
			for (const [cx, cy] of cells) {
				const [wx, wz] = cellCenter(cx, cy);
				sx += wx; sz += wz;
			}
			const cx0 = sx / cells.length, cz0 = sz / cells.length;

			const roomY = heights[name];
			const label = new THREE.Mesh(
				new THREE.PlaneGeometry(14, 3.5),
				this.labelMaterial(info.label, info.color)
			);
			label.rotation.x = -Math.PI / 2;
			label.position.set(cx0, roomY + 0.07, cz0);
			decor.add(label);

			const treePool = info.props.filter(([n]) => TREES.has(n));
			if (treePool.length === 0) continue;
			const count = Math.round(cells.length * info.density) + 1;
			for (let i = 0; i < count; i++) {
				const [ccx, ccy] = cells[Math.floor(rng() * cells.length)];
				if (structureCells.has(`${ccx},${ccy}`)) continue;
				const [wx, wz] = cellCenter(ccx, ccy);
				const px = wx + (rng() - 0.5) * (CELL_SIZE - 3);
				const pz = wz + (rng() - 0.5) * (CELL_SIZE - 3);
				if (Math.abs(px - cx0) < 7 && Math.abs(pz - cz0) < 2.5) continue;
				this.spawn(weightedName(treePool, rng), px, pz, rng() * Math.PI * 2, decor, 1, roomY);
			}
		}

		// --- A / B point markers from the design (Region_A top-left, Region_B bottom-right) ---
		const heightAtWorld = (wx, wz) => heightOf(
			Math.floor(wx / CELL_SIZE + gridW / 2),
			Math.floor(wz / CELL_SIZE + gridH / 2)
		);
		if (layout.markers) {
			for (const [letter, pos] of Object.entries(layout.markers)) {
				const [mx, mz] = toWorld(pos[0], pos[1]);
				const my = heightAtWorld(mx, mz);
				const ring = new THREE.Mesh(
					new THREE.RingGeometry(4.6, 5.4, 48),
					new THREE.MeshBasicMaterial({ color: 0xff9a2e, transparent: true, opacity: 0.85 })
				);
				ring.rotation.x = -Math.PI / 2;
				ring.position.set(mx, my + 0.07, mz);
				decor.add(ring);
				const letterMesh = new THREE.Mesh(
					new THREE.PlaneGeometry(6, 6),
					this.labelMaterial(letter, '#ff9a2e')
				);
				letterMesh.rotation.x = -Math.PI / 2;
				letterMesh.position.set(mx, my + 0.08, mz);
				decor.add(letterMesh);
			}
		}

		// --- spawn point marker from the design ---
		const [spx, spz] = toWorld(layout.spawn[0], layout.spawn[1]);
		const marker = new THREE.Mesh(
			new THREE.PlaneGeometry(6, 6),
			this.labelMaterial('★', '#ffffff')
		);
		marker.rotation.x = -Math.PI / 2;
		marker.position.set(spx, heightAtWorld(spx, spz) + 0.08, spz);
		decor.add(marker);

		// --- sparse desert props outside the compound ---
		const margin = 4;
		for (let cy = -margin; cy < gridH + margin; cy++) {
			for (let cx = -margin; cx < gridW + margin; cx++) {
				if (at(cx, cy)) continue;
				// skip cells adjacent to the compound so walls stay clean
				if (at(cx + 1, cy) || at(cx - 1, cy) || at(cx, cy + 1) || at(cx, cy - 1)) continue;
				// only trees may repeat, so the desert gets sparse trees and nothing else
				if (rng() < 0.12) {
					const [wx, wz] = cellCenter(cx, cy);
					const px = wx + (rng() - 0.5) * (CELL_SIZE - 2);
					const pz = wz + (rng() - 0.5) * (CELL_SIZE - 2);
					const tree = ['Tree_1', 'Tree_2', 'Tree_3', 'Tree_4'][Math.floor(rng() * 4)];
					this.spawn(tree, px, pz, rng() * Math.PI * 2, decor);
				}
			}
		}

		// --- navigation data for the walk preview + export metadata ---
		const blocked = new Set();
		for (const e of edges) {
			if (doorEdges.has(e)) continue;
			blocked.add(`${e.c1[0]},${e.c1[1]}|${e.c2[0]},${e.c2[1]}`);
			blocked.add(`${e.c2[0]},${e.c2[1]}|${e.c1[0]},${e.c1[1]}`);
		}
		const heightGrid = [];
		for (let cy = 0; cy < gridH; cy++) {
			heightGrid.push([]);
			for (let cx = 0; cx < gridW; cx++) heightGrid[cy].push(heightOf(cx, cy));
		}
		this.nav = {
			gridW, gridH, cellSize: CELL_SIZE,
			regionGrid: region, blocked, structureCells, heightGrid,
			spawn: [spx, spz]
		};
		this.walkMode.setNav(this.nav);
		this.exportInfo = {
			seed, gridW, gridH,
			heightTerrain,
			roomHeights: heights,
			cells: region,
			doors: [...doorEdges].map(e => ({ x: e.x, z: e.z, vertical: e.vertical, between: [e.a, e.b] })),
			spawn: [spx, spz],
			markers: layout.markers || {}
		};

		// frame the whole compound
		const radius = Math.max(gridW, gridH) * CELL_SIZE * 0.62;
		if (new URLSearchParams(location.search).has('top')) {
			this.camera.position.set(0, radius * 1.9, 0.01); // straight overhead debug view
		} else {
			this.camera.position.set(radius * 0.75, radius * 0.85, radius * 0.95);
		}
		this.controls.target.set(0, 0, 0);
	}

	async exportMap(baseOnly = false) {
		if (!this.mapGroup || !this.exportInfo) return;
		const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
		const download = (blob, name) => {
			const a = document.createElement('a');
			a.href = URL.createObjectURL(blob);
			a.download = name;
			a.click();
			URL.revokeObjectURL(a.href);
		};
		const meta = {
			generator: 'spacekit-desert',
			source: 'GodClient/assets/maps/Desert/Desert.tscn',
			cellSize: CELL_SIZE,
			axes: 'x = east, z = south (matches the 2D design), y = up',
			baseOnly,
			...this.exportInfo
		};
		const suffix = baseOnly ? '_base' : '';
		download(
			new Blob([JSON.stringify(meta, null, '\t')], { type: 'application/json' }),
			`desert_${this.exportInfo.seed}${suffix}.json`
		);
		const exportRoot = baseOnly ? this.baseGroup : this.mapGroup;
		new GLTFExporter().parse(exportRoot, (result) => {
			download(new Blob([result], { type: 'model/gltf-binary' }), `desert_${this.exportInfo.seed}${suffix}.glb`);
		}, (err) => console.error('GLB export failed:', err), { binary: true });
	}
}

// --- boot ---
const app = new SpaceKitApp();
const statusEl = document.getElementById('status');
const seedInput = document.getElementById('seed');
const sizeInput = document.getElementById('size');

const heightToggle = document.getElementById('heightToggle');
const baseOnlyToggle = document.getElementById('baseOnly');
if (new URLSearchParams(location.search).has('height')) heightToggle.checked = true;

function regenerate() {
	const seed = parseInt(seedInput.value, 10) || 1;
	const size = Math.max(16, Math.min(40, parseInt(sizeInput.value, 10) || 26));
	app.generate(seed, size, heightToggle.checked);
}

app.loadModels(statusEl).then(async () => {
	regenerate();
	// ?exporttest=1: report scene + exported-GLB object counts in the status bar
	if (new URLSearchParams(location.search).has('exporttest')) {
		let sceneMeshes = 0;
		const perProp = {};
		app.decorGroup.traverse(o => { if (o.isMesh) sceneMeshes++; });
		for (const child of app.decorGroup.children) {
			const key = child.name || child.type;
			perProp[key] = (perProp[key] || 0) + 1;
		}
		statusEl.textContent = `EXPORTTEST decorChildren=${app.decorGroup.children.length} sceneMeshes=${sceneMeshes} sample=${JSON.stringify(perProp).slice(0, 400)}`;
		const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
		new GLTFExporter().parse(app.mapGroup, (result) => {
			const dv = new DataView(result);
			const jsonLen = dv.getUint32(12, true);
			const json = JSON.parse(new TextDecoder().decode(new Uint8Array(result, 20, jsonLen)));
			statusEl.textContent = `EXPORTTEST decorChildren=${app.decorGroup.children.length} sceneMeshes=${sceneMeshes} glbNodes=${json.nodes.length} glbMeshes=${(json.meshes || []).length}`;
		}, (e) => { statusEl.textContent = 'EXPORTTEST failed ' + e; }, { binary: true });
	}
});

document.getElementById('regen').addEventListener('click', () => {
	seedInput.value = String((Math.random() * 100000) | 0);
	regenerate();
});
seedInput.addEventListener('change', regenerate);
sizeInput.addEventListener('change', regenerate);
const walkButton = document.getElementById('walk');
walkButton.addEventListener('click', () => {
	const on = app.walkMode.toggle();
	walkButton.textContent = on ? '退出预览 (P)' : '角色预览 (P)';
});
document.getElementById('export').addEventListener('click', () => app.exportMap(baseOnlyToggle.checked));
heightToggle.addEventListener('change', regenerate);

addEventListener('keydown', e => {
	const t = e.target;
	if (t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
	if (e.key === 'r' || e.key === 'R') {
		seedInput.value = String((Math.random() * 100000) | 0);
		regenerate();
	}
	if (e.key === 'p' || e.key === 'P') {
		walkButton.click();
	}
});
