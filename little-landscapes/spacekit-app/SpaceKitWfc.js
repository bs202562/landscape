import { ALL_TILES, V, P, X } from './SpaceKitDefs.js';

const DIR = [
	{ name: 'N', dx: 0, dy: -1, idx: 0, opp: 2 },
	{ name: 'E', dx: 1, dy: 0, idx: 1, opp: 3 },
	{ name: 'S', dx: 0, dy: 1, idx: 2, opp: 0 },
	{ name: 'W', dx: -1, dy: 0, idx: 3, opp: 1 }
];
const DIR_IDX = { N: 0, E: 1, S: 2, W: 3 };

class Cell {
	constructor(x, y) {
		this.x = x;
		this.y = y;
		this.options = ALL_TILES.map(t => t.id);
		this.collapsed = false;
		this.tile = null;
		this.fixedEdges = null; // set for preseeded block cells (plazas), rendered separately
	}

	edgeSet(dirIdx) {
		if (this.fixedEdges) return new Set([this.fixedEdges[dirIdx]]);
		const set = new Set();
		for (const optId of this.options) set.add(ALL_TILES[optId].edges[dirIdx]);
		return set;
	}
}

export class SpaceKitWfc {
	constructor(width, height, rng) {
		this.width = width;
		this.height = height;
		this.rng = rng;
		this.reset();
	}

	reset() {
		this.grid = [];
		for (let y = 0; y < this.height; y++) {
			for (let x = 0; x < this.width; x++) {
				this.grid.push(new Cell(x, y));
			}
		}
	}

	cellAt(x, y) {
		if (x < 0 || x >= this.width || y < 0 || y >= this.height) return null;
		return this.grid[y * this.width + x];
	}

	// Close the map border: outward-facing edges must be V so corridors don't run off-grid.
	sealBorder() {
		const dirty = [];
		for (const cell of this.grid) {
			if (cell.collapsed) continue;
			for (const d of DIR) {
				if (this.cellAt(cell.x + d.dx, cell.y + d.dy)) continue;
				const before = cell.options.length;
				cell.options = cell.options.filter(id => ALL_TILES[id].edges[d.idx] === V);
				if (cell.options.length < before) dirty.push(cell);
			}
		}
		return this.propagate(dirty);
	}

	// Occupy a cw x ch block of cells with fixed edges (used for bombsite/spawn plazas).
	// edgeFor(i, j) returns the [N,E,S,W] edge array for local cell (i, j).
	// Returns false on contradiction or if any cell is already taken.
	preseedBlock(gx, gy, cw, ch, edgeFor) {
		for (let j = 0; j < ch; j++) {
			for (let i = 0; i < cw; i++) {
				const cell = this.cellAt(gx + i, gy + j);
				if (!cell || cell.collapsed) return false;
			}
		}
		const dirty = [];
		for (let j = 0; j < ch; j++) {
			for (let i = 0; i < cw; i++) {
				const cell = this.cellAt(gx + i, gy + j);
				cell.collapsed = true;
				cell.fixedEdges = edgeFor(i, j);
				cell.options = [];
				dirty.push(cell);
			}
		}
		return this.propagate(dirty);
	}

	// Require given edge types on given directions of a cell, e.g. { N: P, S: P }.
	// Returns the cell for later propagation, or null if it became impossible.
	constrainEdges(x, y, required) {
		const cell = this.cellAt(x, y);
		if (!cell || cell.collapsed) return null;
		cell.options = cell.options.filter(id => {
			const edges = ALL_TILES[id].edges;
			for (const [dir, type] of Object.entries(required)) {
				if (edges[DIR_IDX[dir]] !== type) return false;
			}
			return true;
		});
		return cell.options.length > 0 ? cell : null;
	}

	propagate(startCells) {
		const stack = [...startCells];
		while (stack.length > 0) {
			const current = stack.pop();
			for (const d of DIR) {
				const neighbor = this.cellAt(current.x + d.dx, current.y + d.dy);
				if (!neighbor || neighbor.collapsed) continue;
				const allowed = current.edgeSet(d.idx);
				const next = neighbor.options.filter(id => allowed.has(ALL_TILES[id].edges[d.opp]));
				if (next.length < neighbor.options.length) {
					neighbor.options = next;
					if (next.length === 0) return false;
					stack.push(neighbor);
				}
			}
		}
		return true;
	}

	weightedPick(options) {
		let total = 0;
		for (const id of options) total += ALL_TILES[id].weight;
		let r = this.rng() * total;
		for (const id of options) {
			r -= ALL_TILES[id].weight;
			if (r <= 0) return id;
		}
		return options[options.length - 1];
	}

	step() {
		let minEntropy = Infinity;
		let candidates = [];
		for (const cell of this.grid) {
			if (cell.collapsed) continue;
			const e = cell.options.length;
			if (e < minEntropy) {
				minEntropy = e;
				candidates = [cell];
			} else if (e === minEntropy) {
				candidates.push(cell);
			}
		}
		if (candidates.length === 0) return 'done';
		const cell = candidates[Math.floor(this.rng() * candidates.length)];
		if (cell.options.length === 0) return 'contradiction';
		const pick = this.weightedPick(cell.options);
		cell.options = [pick];
		cell.collapsed = true;
		cell.tile = ALL_TILES[pick];
		if (!this.propagate([cell])) return 'contradiction';
		return 'ok';
	}

	solve() {
		if (!this.sealBorder()) return false;
		for (let guard = 0; guard < this.width * this.height + 8; guard++) {
			const result = this.step();
			if (result === 'done') return true;
			if (result === 'contradiction') return false;
		}
		return false;
	}
}
