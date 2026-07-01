import * as THREE from 'three';

export function createShadowController(dependencies) {
	const {
		getScene,
		getRenderer,
		getSun,
		getShadowFocus,
		getActiveCamera,
		updateHint
	} = dependencies;

	let enabled = true;
	let soft = true;
	const sunOffset = new THREE.Vector3();
	const lastShadowOffset = new THREE.Vector3(Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY);
	const lastShadowFocus = new THREE.Vector3(Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY);
	let lastShadowHalfSize = Number.POSITIVE_INFINITY;
	const shadowFocusScratch = new THREE.Vector3();
	const viewProjectionScratch = new THREE.Matrix4();
	const shadowOriginScratch = new THREE.Vector3();
	const roundedShadowOriginScratch = new THREE.Vector3();
	const MIN_SHADOW_FOLLOW_HALF_SIZE = 10;
	const MAX_SHADOW_FOLLOW_HALF_SIZE = 22;
	const SHADOW_VIEW_MARGIN = 1.25;

	function resetShadowCameraCache() {
		lastShadowFocus.set(Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY);
		lastShadowOffset.set(Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY);
		lastShadowHalfSize = Number.POSITIVE_INFINITY;
	}

	function getShadowSetting(object, property) {
		const userDataKey = `shadowControllerOriginal${property}`;
		if (!Object.hasOwn(object.userData, userDataKey)) {
			object.userData[userDataKey] = object[property];
		}
		return enabled ? object.userData[userDataKey] : false;
	}

	function updateShadowHint() {
		const statusText = enabled ? 'Shadows on' : 'Shadows off';
		const statusColor = enabled ? '#4ecdc4' : '#ff6b6b';
		updateHint('shadow-hint', statusText, statusColor);
	}

	function updateShadowSoftnessHint() {
		const softnessText = soft ? 'Soft shadows on' : 'Soft shadows off';
		const softnessColor = soft ? '#4ecdc4' : '#ff6b6b';
		updateHint('shadow-softness-hint', softnessText, softnessColor);
	}

	function updateShadowMapType(forceMaterialUpdate = false) {
		const renderer = getRenderer();
		renderer.shadowMap.type = soft ? THREE.PCFShadowMap : THREE.BasicShadowMap;

		const sun = getSun();
		if (sun && sun.shadow && sun.shadow.map) {
			sun.shadow.map.dispose();
			sun.shadow.map = null;
		}

		if (forceMaterialUpdate) {
			getScene().traverse((object) => {
				if (object.isMesh && object.material) {
					object.material.needsUpdate = true;
				}
			});
		}
	}

	function getShadowFollowHalfSize(activeCamera) {
		const focus = getShadowFocus();
		if (!activeCamera || !focus) return MIN_SHADOW_FOLLOW_HALF_SIZE;
		if (activeCamera.isOrthographicCamera) {
			const halfWidth = (activeCamera.right - activeCamera.left) / (2 * activeCamera.zoom);
			const halfHeight = (activeCamera.top - activeCamera.bottom) / (2 * activeCamera.zoom);
			return THREE.MathUtils.clamp(Math.max(halfWidth, halfHeight) * SHADOW_VIEW_MARGIN, MIN_SHADOW_FOLLOW_HALF_SIZE, MAX_SHADOW_FOLLOW_HALF_SIZE);
		}
		const distance = activeCamera.position.distanceTo(focus);
		const halfHeight = Math.tan(THREE.MathUtils.degToRad(activeCamera.fov) * 0.5) * distance;
		const halfWidth = halfHeight * activeCamera.aspect;
		return THREE.MathUtils.clamp(Math.max(halfWidth, halfHeight) * SHADOW_VIEW_MARGIN, MIN_SHADOW_FOLLOW_HALF_SIZE, MAX_SHADOW_FOLLOW_HALF_SIZE);
	}

	function snapShadowProjectionToTexels(sun) {
		const shadowCamera = sun.shadow.camera;
		const mapSize = sun.shadow.mapSize.x;
		viewProjectionScratch.multiplyMatrices(shadowCamera.projectionMatrix, shadowCamera.matrixWorldInverse);
		shadowOriginScratch.set(0, 0, 0).applyMatrix4(viewProjectionScratch).multiplyScalar(mapSize / 2);
		roundedShadowOriginScratch.copy(shadowOriginScratch).round();
		const dx = (roundedShadowOriginScratch.x - shadowOriginScratch.x) * (2 / mapSize);
		const dy = (roundedShadowOriginScratch.y - shadowOriginScratch.y) * (2 / mapSize);
		shadowCamera.projectionMatrix.elements[12] += dx;
		shadowCamera.projectionMatrix.elements[13] += dy;
		shadowCamera.projectionMatrixInverse.copy(shadowCamera.projectionMatrix).invert();
	}

	function updateShadowCamera(activeCamera = getActiveCamera()) {
		if (!enabled) return;
		const sun = getSun();
		if (!sun) return;
		const focus = getShadowFocus();
		if (!focus) return;
		shadowFocusScratch.copy(focus);
		sunOffset.copy(sun.position).sub(sun.target.position);
		const shadowHalfSize = getShadowFollowHalfSize(activeCamera);
		if (
			shadowFocusScratch.distanceToSquared(lastShadowFocus) < 0.0001
			&& sunOffset.distanceToSquared(lastShadowOffset) < 0.0001
			&& Math.abs(shadowHalfSize - lastShadowHalfSize) < 0.001
		) return;
		lastShadowFocus.copy(shadowFocusScratch);
		lastShadowOffset.copy(sunOffset);
		lastShadowHalfSize = shadowHalfSize;

		sun.position.copy(shadowFocusScratch).add(sunOffset);
		sun.target.position.copy(shadowFocusScratch);
		if (!sun.target.parent) getScene().add(sun.target);
		sun.target.updateMatrixWorld();
		sun.updateMatrixWorld();

		const shadowCamera = sun.shadow.camera;
		shadowCamera.left = -shadowHalfSize;
		shadowCamera.right = shadowHalfSize;
		shadowCamera.top = shadowHalfSize;
		shadowCamera.bottom = -shadowHalfSize;
		shadowCamera.updateProjectionMatrix();
		shadowCamera.position.copy(sun.position);
		shadowCamera.lookAt(sun.target.position);
		shadowCamera.updateMatrixWorld();
		shadowCamera.matrixWorldInverse.copy(shadowCamera.matrixWorld).invert();
		snapShadowProjectionToTexels(sun);
	}

	function toggleShadows() {
		enabled = !enabled;
		const renderer = getRenderer();
		renderer.shadowMap.enabled = enabled;

		getScene().traverse((object) => {
			if (object.isMesh) {
				object.castShadow = getShadowSetting(object, 'castShadow');
				object.receiveShadow = getShadowSetting(object, 'receiveShadow');
				if (object.material) {
					object.material.needsUpdate = true;
				}
			}
		});

		resetShadowCameraCache();
		if (enabled) {
			updateShadowMapType(true);
			updateShadowCamera();
		}

		updateShadowHint();
		console.log(`Shadows ${enabled ? 'enabled' : 'disabled'}`);
	}

	function toggleShadowSoftness() {
		soft = !soft;

		if (enabled) {
			updateShadowMapType(true);
			console.log(`Shadow softness: ${soft ? 'soft' : 'hard'}`);
		} else {
			console.log(`Shadow softness set to ${soft ? 'soft' : 'hard'} (will apply when shadows are enabled)`);
		}

		updateShadowSoftnessHint();
	}

	return {
		toggleShadows,
		toggleShadowSoftness,
		updateShadowHint,
		updateShadowSoftnessHint,
		updateShadowMapType,
		updateShadowCamera,
		getEnabled: () => enabled,
		getSoft: () => soft
	};
}
