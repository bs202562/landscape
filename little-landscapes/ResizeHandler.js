export function createResizeHandler(dependencies) {
	const {
		getCamera,
		getOrthoCamera,
		getRenderer,
		getPostPipeline,
		updateCameraZoomDisplay
	} = dependencies;

	return function handleResize() {
		const camera = getCamera();
		const orthoCamera = getOrthoCamera();
		const renderer = getRenderer();

		camera.aspect = window.innerWidth / window.innerHeight;
		camera.updateProjectionMatrix();

		const aspect = window.innerWidth / window.innerHeight;
		const orthoHeight = 50;
		const orthoWidth = orthoHeight * aspect;
		orthoCamera.left = -orthoWidth / 2;
		orthoCamera.right = orthoWidth / 2;
		orthoCamera.top = orthoHeight / 2;
		orthoCamera.bottom = -orthoHeight / 2;
		orthoCamera.updateProjectionMatrix();
		updateCameraZoomDisplay();

		renderer.setSize(window.innerWidth, window.innerHeight);
		renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
		getPostPipeline().resize();
	};
}
