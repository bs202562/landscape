import * as THREE from 'three';

export function createCellVisuals(dependencies) {
	const {
		document,
		scene,
		wfc,
		cellMeshes,
		gridWidth,
		gridHeight,
		cellSize,
		tileGap,
		tileRenderer,
		piecesView,
		getGenerationController,
		createInstancedMeshes,
		getShadowsEnabled,
		isBillboardObject,
		getUsePrimitiveShapes,
		waveQuadController,
		applyComboPatterns,
		ensurePiecesViewVisibility,
		clearComboMeshes,
		getEdgeDebugVisible,
		createEdgeDebugMeshes
	} = dependencies;
	let terrainSkirtGroup = null;
	let terrainSkirtFancyMaterial = null;
	let terrainSkirtBasicMaterial = null;
	let baseCellMesh = null;
	const baseCellMatrix = new THREE.Matrix4();
	const baseCellPosition = new THREE.Vector3();
	const baseCellQuaternion = new THREE.Quaternion();
	const baseCellScale = new THREE.Vector3(1, 1, 1);
	const hiddenBaseCellScale = new THREE.Vector3(0, 0, 0);

	function createGridMeshes() {
		const geometry = new THREE.BoxGeometry(cellSize - tileGap, 0.2, cellSize - tileGap);
		const material = new THREE.MeshStandardMaterial({ color: 0x222222, transparent: true, opacity: 0.3 });
		baseCellMesh = new THREE.InstancedMesh(geometry, material, gridWidth * gridHeight);
		baseCellMesh.userData.baseCellGrid = true;
		baseCellMesh.userData.skipGTAO = true;
		baseCellMesh.userData.skipHeightmapAO = true;

		for (let y = 0; y < gridHeight; y++) {
			for (let x = 0; x < gridWidth; x++) {
				const cellIndex = y * gridWidth + x;
				const group = new THREE.Group();
				group.position.set(x * (cellSize + tileGap), 0, y * (cellSize + tileGap));
				baseCellPosition.copy(group.position);
				baseCellMatrix.compose(baseCellPosition, baseCellQuaternion, baseCellScale);
				baseCellMesh.setMatrixAt(cellIndex, baseCellMatrix);

				scene.add(group);
				cellMeshes.push({ group, base: createBaseCellProxy(cellIndex), content: null });
			}
		}
		baseCellMesh.instanceMatrix.needsUpdate = true;
		scene.add(baseCellMesh);

		createTerrainSkirt();
	}

	function createBaseCellProxy(cellIndex) {
		let visible = true;
		return {
			userData: { baseCellGridProxy: true },
			get visible() {
				return visible && baseCellMesh.visible;
			},
			set visible(nextVisible) {
				visible = Boolean(nextVisible);
				setBaseCellInstanceVisible(cellIndex, visible);
			},
			get mesh() {
				return baseCellMesh;
			},
			instanceIndex: cellIndex
		};
	}

	function setBaseCellInstanceVisible(cellIndex, visible) {
		if (!baseCellMesh) return;
		const gridX = cellIndex % gridWidth;
		const gridZ = Math.floor(cellIndex / gridWidth);
		baseCellPosition.set(gridX * (cellSize + tileGap), 0, gridZ * (cellSize + tileGap));
		baseCellMatrix.compose(baseCellPosition, baseCellQuaternion, visible ? baseCellScale : hiddenBaseCellScale);
		baseCellMesh.setMatrixAt(cellIndex, baseCellMatrix);
		baseCellMesh.instanceMatrix.needsUpdate = true;
	}

	function createTerrainSkirt() {
		terrainSkirtGroup = new THREE.Group();
		const worldWidth = gridWidth * (cellSize + tileGap) - tileGap;
		const worldDepth = gridHeight * (cellSize + tileGap) - tileGap;
		const halfCell = cellSize / 2;
		const minimumX = -halfCell;
		const maximumX = worldWidth - halfCell;
		const minimumZ = -halfCell;
		const maximumZ = worldDepth - halfCell;
		const centerX = (minimumX + maximumX) / 2;
		const centerZ = (minimumZ + maximumZ) / 2;
		const skirtThickness = 0.128;
		const skirtHeight = 4 / 3;
		const skirtTop = -0.015;
		const skirtOffset = 0.001;
		const skirtBottom = skirtTop - skirtHeight;
		terrainSkirtFancyMaterial = createTerrainSkirtMaterial({
			grassColor: 0x4f8d20,
			topColor: 0x58514a,
			bottomColor: 0x554942,
			skyColor: 0x8ec9e6,
			topY: skirtTop,
			bottomY: skirtBottom
		});
		terrainSkirtBasicMaterial = createTerrainSkirtBasicMaterial(0x58514a);

		const strips = [
			{ width: worldWidth, depth: skirtThickness, x: centerX, z: minimumZ + skirtThickness / 2 - skirtOffset },
			{ width: worldWidth, depth: skirtThickness, x: centerX, z: maximumZ - skirtThickness / 2 + skirtOffset },
			{ width: skirtThickness, depth: worldDepth, x: minimumX + skirtThickness / 2 - skirtOffset, z: centerZ },
			{ width: skirtThickness, depth: worldDepth, x: maximumX - skirtThickness / 2 + skirtOffset, z: centerZ }
		];
		const skirtGeometries = [];

		strips.forEach(strip => {
			const geometry = new THREE.BoxGeometry(strip.width, skirtHeight, strip.depth);
			geometry.translate(strip.x, skirtTop - skirtHeight / 2, strip.z);
			skirtGeometries.push(geometry);
		});

		const bottomThickness = 0.08;
		const bottomGeometry = new THREE.BoxGeometry(worldWidth, bottomThickness, worldDepth);
		bottomGeometry.translate(centerX, skirtBottom - bottomThickness / 2, centerZ);
		skirtGeometries.push(bottomGeometry);
		const skirtGeometry = mergeBufferGeometries(skirtGeometries);
		skirtGeometries.forEach(geometry => geometry.dispose());
		const skirtMesh = new THREE.Mesh(skirtGeometry, terrainSkirtFancyMaterial);
		skirtMesh.castShadow = false;
		skirtMesh.receiveShadow = false;
		skirtMesh.userData.skipGTAO = true;
		skirtMesh.userData.skipHeightmapAO = true;
		terrainSkirtGroup.add(skirtMesh);

		scene.add(terrainSkirtGroup);
	}

	function setTerrainSkirtVisible(visible) {
		if (terrainSkirtGroup) terrainSkirtGroup.visible = visible;
	}

	function setTerrainSkirtFancyMaterial(enabled) {
		if (!terrainSkirtGroup) return;
		const material = enabled ? terrainSkirtFancyMaterial : terrainSkirtBasicMaterial;
		const skirtMesh = terrainSkirtGroup.children[0];
		if (skirtMesh) skirtMesh.material = material;
	}

	function setTerrainSkirtEnvironment({ skyColor, wallLightColor, grassLightColor, lightDirection, fogColor, fogAmount, distanceFogColor, distanceFogStrength, distanceFogNear, distanceFogFar }) {
		if (!terrainSkirtFancyMaterial) return;
		const uniforms = terrainSkirtFancyMaterial.uniforms;
		uniforms.uTerrainSkirtSkyColor.value.copy(skyColor);
		uniforms.uTerrainSkirtWallLightColor.value.copy(wallLightColor);
		uniforms.uTerrainSkirtGrassLightColor.value.copy(grassLightColor);
		uniforms.uTerrainSkirtSunDirection.value.copy(lightDirection).normalize();
		if (fogColor) uniforms.uTerrainSkirtFogColor.value.copy(fogColor);
		if (fogAmount !== undefined) uniforms.uTerrainSkirtFogAmount.value = fogAmount;
		if (distanceFogColor) uniforms.uTerrainSkirtDistanceFogColor.value.copy(distanceFogColor);
		if (distanceFogStrength !== undefined) uniforms.uTerrainSkirtDistanceFogStrength.value = distanceFogStrength;
		if (distanceFogNear !== undefined) uniforms.uTerrainSkirtDistanceFogNear.value = distanceFogNear;
		if (distanceFogFar !== undefined) uniforms.uTerrainSkirtDistanceFogFar.value = distanceFogFar;
	}

	function resetCellMeshes() {
		cellMeshes.forEach(cellMesh => {
			if (cellMesh.content) cellMesh.group.remove(cellMesh.content);
			cellMesh.content = null;
			cellMesh.base.visible = true;
		});
	}

	function updateVisuals() {
		let collapsedCount = 0;
		wfc.grid.forEach((cell, i) => {
			const meshData = cellMeshes[i];
			const gridX = i % gridWidth;
			const gridZ = Math.floor(i / gridWidth);
			const worldX = gridX * cellSize;
			const worldZ = gridZ * cellSize;

			if (cell.collapsed) {
				const currentTileId = meshData.content ? meshData.content.userData.tileId : null;
				if (currentTileId !== cell.tile.id) {
					if (meshData.content) {
						meshData.group.remove(meshData.content);
					}
					meshData.base.visible = false;
					const content = tileRenderer.createTileMesh(cell.tile, worldX, worldZ, false);
					content.userData.tileId = cell.tile.id;
					meshData.group.add(content);
					meshData.content = content;
				}
			} else if (meshData.content) {
				meshData.group.remove(meshData.content);
				meshData.content = null;
				meshData.base.visible = true;
			}
			if (cell.collapsed) collapsedCount++;
		});

		piecesView.updateDeckStats(wfc);
		piecesView.updatePieceLabels();

		document.getElementById('mainProgressText').innerText = `${collapsedCount} tiles`;
		const progress = (collapsedCount / (gridWidth * gridHeight)) * 100;
		const progressBar = document.getElementById('progressBar');
		const percentText = document.getElementById('percentText');
		if (progressBar) progressBar.style.width = `${progress}%`;
		if (percentText) percentText.innerText = `${Math.round(progress)}%`;

		if (wfc.isDone) {
			getGenerationController().markGenerationDone();

			createInstancedMeshes({ scene, shadowsEnabled: getShadowsEnabled(), isBillboardObject });

			if (!getUsePrimitiveShapes()) {
				waveQuadController.rebuild(wfc);
				applyComboPatterns();
				ensurePiecesViewVisibility();
			}
		} else {
			clearComboMeshes();
		}

		if (getEdgeDebugVisible()) {
			createEdgeDebugMeshes();
		}
	}

	return {
		createGridMeshes,
		resetCellMeshes,
		updateVisuals,
		setTerrainSkirtVisible,
		setTerrainSkirtFancyMaterial,
		setTerrainSkirtEnvironment
	};
}

function createTerrainSkirtBasicMaterial(color) {
	return new THREE.MeshBasicMaterial({
		color,
		toneMapped: false
	});
}

function mergeBufferGeometries(geometries) {
	let totalVertices = 0;
	let totalIndices = 0;
	for (const geometry of geometries) {
		totalVertices += geometry.attributes.position.count;
		totalIndices += geometry.index.count;
	}
	const positions = new Float32Array(totalVertices * 3);
	const normals = new Float32Array(totalVertices * 3);
	const uvs = new Float32Array(totalVertices * 2);
	const indices = totalVertices > 65535 ? new Uint32Array(totalIndices) : new Uint16Array(totalIndices);
	let vertexOffset = 0;
	let indexOffset = 0;
	let baseVertex = 0;
	for (const geometry of geometries) {
		const positionAttribute = geometry.attributes.position;
		const normalAttribute = geometry.attributes.normal;
		const uvAttribute = geometry.attributes.uv;
		positions.set(positionAttribute.array, vertexOffset * 3);
		normals.set(normalAttribute.array, vertexOffset * 3);
		uvs.set(uvAttribute.array, vertexOffset * 2);
		for (let i = 0; i < geometry.index.count; i++) {
			indices[indexOffset + i] = geometry.index.array[i] + baseVertex;
		}
		vertexOffset += positionAttribute.count;
		indexOffset += geometry.index.count;
		baseVertex += positionAttribute.count;
	}
	const mergedGeometry = new THREE.BufferGeometry();
	mergedGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
	mergedGeometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
	mergedGeometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
	mergedGeometry.setIndex(new THREE.BufferAttribute(indices, 1));
	return mergedGeometry;
}

function createTerrainSkirtMaterial({ grassColor, topColor, bottomColor, skyColor, topY, bottomY }) {
	const skyBlendStartY = THREE.MathUtils.lerp(bottomY, topY, 0.72);
	const grassBlendStartY = THREE.MathUtils.lerp(bottomY, topY, 0.95);
	return new THREE.ShaderMaterial({
		uniforms: {
			uTerrainSkirtGrassColor: { value: new THREE.Color(grassColor) },
			uTerrainSkirtTopColor: { value: new THREE.Color(topColor) },
			uTerrainSkirtBottomColor: { value: new THREE.Color(bottomColor) },
			uTerrainSkirtSkyColor: { value: new THREE.Color(skyColor) },
			uTerrainSkirtWallLightColor: { value: new THREE.Color(0xffffff) },
			uTerrainSkirtGrassLightColor: { value: new THREE.Color(0xffffff) },
			uTerrainSkirtTopY: { value: topY },
			uTerrainSkirtBottomY: { value: bottomY },
			uTerrainSkirtSkyBlendStartY: { value: skyBlendStartY },
			uTerrainSkirtGrassBlendStartY: { value: grassBlendStartY },
			uTerrainSkirtSunDirection: { value: new THREE.Vector3(19, 25, -15).normalize() },
			uTerrainSkirtFogColor: { value: new THREE.Color(0x10243a) },
			uTerrainSkirtFogAmount: { value: 0 },
			uTerrainSkirtDistanceFogColor: { value: new THREE.Color(0x10243a) },
			uTerrainSkirtDistanceFogStrength: { value: 0 },
			uTerrainSkirtDistanceFogNear: { value: 12 },
			uTerrainSkirtDistanceFogFar: { value: 48 }
		},
		vertexShader: `
			uniform vec3 uTerrainSkirtSunDirection;
			varying vec3 vTerrainSkirtWorldPosition;
			varying float vTerrainSkirtWorldY;
			varying float vTerrainSkirtSunShade;

			void main() {
				vec4 worldPosition = modelMatrix * vec4(position, 1.0);
				vTerrainSkirtWorldPosition = worldPosition.xyz;
				vTerrainSkirtWorldY = worldPosition.y;
				vec3 worldNormal = normalize(mat3(modelMatrix) * normal);
				float sunFacing = dot(worldNormal, uTerrainSkirtSunDirection);
				vTerrainSkirtSunShade = 1.0 - smoothstep(-0.1, 0.55, sunFacing);
				gl_Position = projectionMatrix * viewMatrix * worldPosition;
			}
		`,
		toneMapped: false,
		fragmentShader: `
			uniform vec3 uTerrainSkirtGrassColor;
			uniform vec3 uTerrainSkirtTopColor;
			uniform vec3 uTerrainSkirtBottomColor;
			uniform vec3 uTerrainSkirtSkyColor;
			uniform vec3 uTerrainSkirtWallLightColor;
			uniform vec3 uTerrainSkirtGrassLightColor;
			uniform float uTerrainSkirtTopY;
			uniform float uTerrainSkirtBottomY;
			uniform float uTerrainSkirtSkyBlendStartY;
			uniform float uTerrainSkirtGrassBlendStartY;
			uniform vec3 uTerrainSkirtSunDirection;
			uniform vec3 uTerrainSkirtFogColor;
			uniform float uTerrainSkirtFogAmount;
			uniform vec3 uTerrainSkirtDistanceFogColor;
			uniform float uTerrainSkirtDistanceFogStrength;
			uniform float uTerrainSkirtDistanceFogNear;
			uniform float uTerrainSkirtDistanceFogFar;
			varying vec3 vTerrainSkirtWorldPosition;
			varying float vTerrainSkirtWorldY;
			varying float vTerrainSkirtSunShade;

			void main() {
				float wallGradient = smoothstep(uTerrainSkirtBottomY, uTerrainSkirtTopY, vTerrainSkirtWorldY);
				vec3 wallColor = mix(uTerrainSkirtBottomColor, uTerrainSkirtTopColor, wallGradient) * uTerrainSkirtWallLightColor;
				vec3 shadeMultiplier = vec3(0.48, 0.56, 0.38);
				wallColor = mix(wallColor, wallColor * shadeMultiplier, vTerrainSkirtSunShade * 0.36);
				float skyGradient = 1.0 - smoothstep(uTerrainSkirtBottomY, uTerrainSkirtSkyBlendStartY, vTerrainSkirtWorldY);
				float grassGradient = smoothstep(uTerrainSkirtGrassBlendStartY, uTerrainSkirtTopY, vTerrainSkirtWorldY);
				vec3 skirtColor = mix(wallColor, uTerrainSkirtSkyColor, skyGradient);
				vec3 litGrassColor = uTerrainSkirtGrassColor * uTerrainSkirtGrassLightColor;
				vec3 grassColor = mix(litGrassColor, litGrassColor * shadeMultiplier, vTerrainSkirtSunShade * 0.28);
				vec3 finalSkirtColor = mix(skirtColor, grassColor, grassGradient);
				// Blend toward the height-fog colour so the skirt matches the fogged terrain edge.
				// Weighted by wallGradient: strongest at the top (grass + brown wall top), fading
				// down the wall so the lower edge keeps its natural colour.
				finalSkirtColor = mix(finalSkirtColor, uTerrainSkirtFogColor, uTerrainSkirtFogAmount * wallGradient);
				float distanceFogRange = max(0.001, uTerrainSkirtDistanceFogFar - uTerrainSkirtDistanceFogNear);
				float distanceFogDistance = distance(cameraPosition, vTerrainSkirtWorldPosition);
				float distanceFogDensity = clamp((distanceFogDistance - uTerrainSkirtDistanceFogNear) / distanceFogRange, 0.0, 1.0) * uTerrainSkirtDistanceFogStrength;
				finalSkirtColor = mix(finalSkirtColor, uTerrainSkirtDistanceFogColor, distanceFogDensity);
				gl_FragColor = vec4(finalSkirtColor, 1.0);
				#include <colorspace_fragment>
			}
		`
	});
}
