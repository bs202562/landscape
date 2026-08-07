// Tile definitions for the space-kit WFC demo (wide-corridor / CS2 desert version).
// Edge order is [N, E, S, W] where N = -Z, E = +X, S = +Z, W = -X.
// Base-orientation openings were measured from the GLB geometry (same layout as
// the narrow set):
//   corridor-wide.glb              open W/E   (runs along X)
//   corridor-wide-corner.glb       open N/W
//   corridor-wide-end.glb          open E
//   corridor-wide-junction.glb     open N/E/W (T, closed S)
//   corridor-wide-intersection     open all four

export const V = 'V'; // void / desert
export const P = 'P'; // passage opening
export const X = 'X'; // block-internal edge (plaza interiors)

export const CELL_SIZE = 8; // wide pieces are 8x8 units

export const TILE_DEFS = [
	{ name: 'Void', model: null, edges: [V, V, V, V], weight: 30 },
	{ name: 'Corridor', model: 'corridor-wide.glb', edges: [V, P, V, P], weight: 14 },
	{ name: 'Corner', model: 'corridor-wide-corner.glb', edges: [P, V, V, P], weight: 4 },
	{ name: 'End', model: 'corridor-wide-end.glb', edges: [V, P, V, V], weight: 1 },
	{ name: 'Junction', model: 'corridor-wide-junction.glb', edges: [P, P, V, P], weight: 1.2 },
	{ name: 'Cross', model: 'corridor-wide-intersection.glb', edges: [P, P, P, P], weight: 0.6 }
];

export class Tile {
	constructor(id, defIndex, edges, rotation) {
		this.id = id;
		this.defIndex = defIndex;
		this.edges = edges;
		this.rotation = rotation; // mesh rotation.y = -rotation * PI/2
		this.name = TILE_DEFS[defIndex].name;
		this.weight = TILE_DEFS[defIndex].weight;
	}
}

export const ALL_TILES = [];
TILE_DEFS.forEach((def, defIndex) => {
	const seen = new Set();
	for (let rotation = 0; rotation < 4; rotation++) {
		const edges = [...def.edges];
		// rotate right r times: edge that was at W moves to N (clockwise turn seen from above)
		for (let i = 0; i < rotation; i++) edges.unshift(edges.pop());
		const key = edges.join(',');
		if (!seen.has(key)) {
			ALL_TILES.push(new Tile(ALL_TILES.length, defIndex, edges, rotation));
			seen.add(key);
		}
	}
});
