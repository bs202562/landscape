import * as THREE from 'three';

const MAP_CENTER = new THREE.Vector3(11, 0, 9);
const FLY_ZONE_HALF_EXTENT = 36;
const BIRD_SIZE_MULTIPLIER = 0.64;
const BIRD_FLIGHT_SPEED_MULTIPLIER = 0.7;

const offsetFromCenterScratch = new THREE.Vector3();
const perpendicularScratch = new THREE.Vector3();
const birdPositionScratch = new THREE.Vector3();
const spawnPerpendicularScratch = new THREE.Vector3();
const birdRootMatrix = new THREE.Matrix4();
const birdRootQuaternion = new THREE.Quaternion();
const birdRootScale = new THREE.Vector3();
const birdLocalMatrix = new THREE.Matrix4();
const birdParentLocalMatrix = new THREE.Matrix4();
const birdChildLocalMatrix = new THREE.Matrix4();
const birdMeshLocalMatrix = new THREE.Matrix4();
const birdLocalPosition = new THREE.Vector3();
const birdLocalQuaternion = new THREE.Quaternion();
const birdLocalScale = new THREE.Vector3(1, 1, 1);
const birdPartMatrix = new THREE.Matrix4();
const birdEuler = new THREE.Euler();

const BIRD_PART_DEFINITIONS = {
	body: {
		geometry: () => new THREE.CapsuleGeometry(0.12, 0.35, 4, 8),
		color: 0xffffff
	},
	innerLeftWing: {
		geometry: () => new THREE.BoxGeometry(0.32, 0.035, 0.26),
		color: 0xe8e8ee
	},
	outerLeftWing: {
		geometry: () => new THREE.BoxGeometry(0.28, 0.03, 0.18),
		color: 0xe8e8ee
	},
	innerRightWing: {
		geometry: () => new THREE.BoxGeometry(0.32, 0.035, 0.26),
		color: 0xe8e8ee
	},
	outerRightWing: {
		geometry: () => new THREE.BoxGeometry(0.28, 0.03, 0.18),
		color: 0xe8e8ee
	},
	tail: {
		geometry: () => new THREE.ConeGeometry(0.12, 0.24, 4),
		color: 0xe8e8ee
	}
};

function makeBirdMaterial(colorValue) {
	return new THREE.MeshStandardMaterial({
		color: colorValue,
		roughness: 0.7,
		metalness: 0
	});
}

function createBirdPartMeshes(scene, count) {
	const meshes = {};
	Object.entries(BIRD_PART_DEFINITIONS).forEach(([partName, definition]) => {
		const mesh = new THREE.InstancedMesh(
			definition.geometry(),
			makeBirdMaterial(definition.color),
			count
		);
		mesh.castShadow = false;
		mesh.receiveShadow = false;
		scene.add(mesh);
		meshes[partName] = mesh;
	});
	return meshes;
}

function setLocalMatrix(positionX, positionY, positionZ, rotationX, rotationY, rotationZ) {
	birdLocalPosition.set(positionX, positionY, positionZ);
	birdEuler.set(rotationX, rotationY, rotationZ);
	birdLocalQuaternion.setFromEuler(birdEuler);
	birdLocalMatrix.compose(birdLocalPosition, birdLocalQuaternion, birdLocalScale);
	return birdLocalMatrix;
}

function setBirdPartMatrix(meshes, partName, bird, localMatrix) {
	birdPartMatrix.multiplyMatrices(birdRootMatrix, localMatrix);
	meshes[partName].setMatrixAt(bird.instanceIndex, birdPartMatrix);
	meshes[partName].instanceMatrix.needsUpdate = true;
}

function updateBirdMatrices(meshes, bird, position, yaw, wingAngle, outerWingAngle) {
	birdRootScale.setScalar(bird.scale);
	birdEuler.set(0, yaw, 0);
	birdRootQuaternion.setFromEuler(birdEuler);
	birdRootMatrix.compose(position, birdRootQuaternion, birdRootScale);

	setLocalMatrix(0, 0, 0, Math.PI / 2, 0, 0);
	setBirdPartMatrix(meshes, 'body', bird, birdLocalMatrix);

	birdParentLocalMatrix.copy(setLocalMatrix(-0.05, 0, 0, 0, 0, wingAngle + 0.18));
	birdMeshLocalMatrix.copy(setLocalMatrix(-0.16, 0, 0, 0, 0, 0));
	birdChildLocalMatrix.multiplyMatrices(birdParentLocalMatrix, birdMeshLocalMatrix);
	setBirdPartMatrix(meshes, 'innerLeftWing', bird, birdChildLocalMatrix);

	birdChildLocalMatrix.copy(setLocalMatrix(-0.32, 0, 0, 0, 0, outerWingAngle));
	birdMeshLocalMatrix.copy(setLocalMatrix(-0.14, 0, 0, 0, 0, 0));
	birdChildLocalMatrix.multiplyMatrices(birdParentLocalMatrix, birdChildLocalMatrix).multiply(birdMeshLocalMatrix);
	setBirdPartMatrix(meshes, 'outerLeftWing', bird, birdChildLocalMatrix);

	birdParentLocalMatrix.copy(setLocalMatrix(0.05, 0, 0, 0, 0, -wingAngle - 0.18));
	birdMeshLocalMatrix.copy(setLocalMatrix(0.16, 0, 0, 0, 0, 0));
	birdChildLocalMatrix.multiplyMatrices(birdParentLocalMatrix, birdMeshLocalMatrix);
	setBirdPartMatrix(meshes, 'innerRightWing', bird, birdChildLocalMatrix);

	birdChildLocalMatrix.copy(setLocalMatrix(0.32, 0, 0, 0, 0, -outerWingAngle));
	birdMeshLocalMatrix.copy(setLocalMatrix(0.14, 0, 0, 0, 0, 0));
	birdChildLocalMatrix.multiplyMatrices(birdParentLocalMatrix, birdChildLocalMatrix).multiply(birdMeshLocalMatrix);
	setBirdPartMatrix(meshes, 'outerRightWing', bird, birdChildLocalMatrix);

	setLocalMatrix(0, 0, -0.3, -Math.PI / 2, 0, 0);
	setBirdPartMatrix(meshes, 'tail', bird, birdLocalMatrix);
}

function createBird(instanceIndex) {
	return {
		instanceIndex,
		flapPhase: Math.random() * Math.PI * 2,
		flapSpeed: 7 + Math.random() * 2,
		formation: new THREE.Vector3(),
		scale: (0.2925 + Math.random() * 0.0975) * BIRD_SIZE_MULTIPLIER
	};
}

export function createBirdFlocks(scene, {
	flockCount = 3,
	minimumPerFlock = 3,
	maximumPerFlock = 5,
	speed = 3
} = {}) {
	const flocks = [];
	const birds = [];
	let heightScale = 1;
	let visible = true;

	function spawnFlock(flock) {
		const sign = Math.random() < 0.5 ? 1 : -1;
		const angle = (Math.random() * 0.5 + 0.25) * Math.PI * sign;
		if (!flock.direction) flock.direction = new THREE.Vector3();
		flock.direction.set(Math.cos(angle), 0, Math.sin(angle)).normalize();

		const lateralOffset = (Math.random() - 0.5) * FLY_ZONE_HALF_EXTENT * 1.2;
		spawnPerpendicularScratch.set(-flock.direction.z, 0, flock.direction.x);
		flock.baseAltitude = 12 + Math.random() * 6;
		if (!flock.lead) flock.lead = new THREE.Vector3();
		flock.lead.copy(MAP_CENTER)
			.addScaledVector(flock.direction, -FLY_ZONE_HALF_EXTENT)
			.addScaledVector(spawnPerpendicularScratch, lateralOffset)
			.setY(flock.baseAltitude * heightScale);
		flock.yaw = Math.atan2(flock.direction.x, flock.direction.z);
	}

	for (let i = 0; i < flockCount; i++) {
		const birdCount = minimumPerFlock + Math.floor(Math.random() * (maximumPerFlock - minimumPerFlock + 1));
		const flock = { birds: [], direction: null, lead: null, yaw: 0, baseAltitude: 0 };
		spawnFlock(flock);

		for (let j = 0; j < birdCount; j++) {
			const bird = createBird(birds.length);
			const side = (j % 2 === 0 ? 1 : -1) * Math.ceil(j / 2);
			bird.formation.set(side * 1.4, (Math.random() - 0.5) * 0.6, -Math.abs(side) * 1.4);
			flock.birds.push(bird);
			birds.push(bird);
		}

		flocks.push(flock);
	}

	const meshes = createBirdPartMeshes(scene, birds.length);

	return {
		update(dt) {
			for (const flock of flocks) {
				flock.lead.addScaledVector(flock.direction, speed * BIRD_FLIGHT_SPEED_MULTIPLIER * dt);
				flock.lead.y = flock.baseAltitude * heightScale;

				offsetFromCenterScratch.copy(flock.lead).sub(MAP_CENTER);
				if (flock.direction.dot(offsetFromCenterScratch) > FLY_ZONE_HALF_EXTENT) {
					spawnFlock(flock);
				}

				perpendicularScratch.set(-flock.direction.z, 0, flock.direction.x);
				for (const bird of flock.birds) {
					birdPositionScratch.copy(flock.lead)
						.addScaledVector(flock.direction, bird.formation.z)
						.addScaledVector(perpendicularScratch, bird.formation.x)
						.setY(flock.lead.y + bird.formation.y);
					bird.flapPhase += bird.flapSpeed * dt;
					const wingAngle = Math.sin(bird.flapPhase) * 0.6;
					const outerWingAngle = -wingAngle * 0.45;
					updateBirdMatrices(meshes, bird, birdPositionScratch, flock.yaw, wingAngle, outerWingAngle);
				}
			}
		},
		setHeightPercent(percent) {
			heightScale = percent / 100;
			for (const flock of flocks) {
				flock.lead.y = flock.baseAltitude * heightScale;
			}
		},
		setVisible(nextVisible) {
			visible = nextVisible;
			Object.values(meshes).forEach(mesh => {
				mesh.visible = visible;
			});
		},
		flocks
	};
}
