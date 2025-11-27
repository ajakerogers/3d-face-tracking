import * as THREE from 'three';

export class SceneManager {
  constructor(canvas) {
    this.canvas = canvas;
    this.width = window.innerWidth;
    this.height = window.innerHeight;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x111111);
    // Add some fog for depth
    this.scene.fog = new THREE.Fog(0x111111, 5, 50);

    this.camera = new THREE.PerspectiveCamera(50, this.width / this.height, 0.1, 1000);
    // Initial camera position (will be updated by tracker)
    this.camera.position.set(0, 0, 20);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
    });
    this.renderer.setSize(this.width, this.height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    // Screen dimensions in world units
    // We arbitrarily decide the screen is 10 units wide.
    this.screenSize = {
      width: 10,
      height: 10 / (this.width / this.height) // maintain aspect ratio
    };

    this.initLights();
    this.initObjects();

    window.addEventListener('resize', this.onResize.bind(this));
  }

  initLights() {
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
    this.scene.add(ambientLight);

    const pointLight = new THREE.PointLight(0xffffff, 1);
    pointLight.position.set(5, 5, 5);
    this.scene.add(pointLight);

    // Add a blue rim light for style
    const rimLight = new THREE.SpotLight(0x0088ff, 2);
    rimLight.position.set(-5, 5, -5);
    rimLight.lookAt(0, 0, 0);
    this.scene.add(rimLight);
  }

  initObjects() {
    // Neon Green Grid Room
    const gridColor = 0x39ff14; // Neon Green
    const bgColor = 0x000000;   // Black

    this.scene.background = new THREE.Color(bgColor);
    this.scene.fog = new THREE.Fog(bgColor, 10, 60);

    // Helper to create a grid wall
    const createGrid = (rotationX, rotationY, rotationZ, posX, posY, posZ) => {
      const grid = new THREE.GridHelper(40, 40, gridColor, gridColor);
      grid.rotation.set(rotationX, rotationY, rotationZ);
      grid.position.set(posX, posY, posZ);
      this.scene.add(grid);
    };

    // Floor
    createGrid(0, 0, 0, 0, -10, -10);

    // Ceiling
    createGrid(0, 0, 0, 0, 10, -10);

    // Back Wall
    createGrid(Math.PI / 2, 0, 0, 0, 0, -30);

    // Left Wall (rotated 90 deg around Z) -> Actually GridHelper is flat on XZ plane.
    // To make a side wall, we rotate around Z.
    // Wait, GridHelper is XZ. 
    // Rotate X=90 -> XY plane (Back wall).
    // Rotate Z=90 -> YZ plane (Side wall).

    // Left Wall
    createGrid(0, 0, Math.PI / 2, -20, 0, -10);

    // Right Wall
    createGrid(0, 0, Math.PI / 2, 20, 0, -10);
  }

  updateCameraPosition(x, y, z) {
    // x, y, z are smoothed coordinates from tracker
    // x: -1 (left) to 1 (right) relative to screen center
    // y: -1 (bottom) to 1 (top) relative to screen center
    // z: depth offset (0 is default calibration distance)

    // Convert to world units
    // Screen width is this.screenSize.width (10 units)
    // So x=1 means we are at the right edge of the screen?
    // Let's say x=1 means we are at width/2.

    const halfW = this.screenSize.width / 2;
    const halfH = this.screenSize.height / 2;

    // Map input (-1 to 1) to physical position
    // We multiply by halfW to align with screen edges, 
    // but head can move beyond screen edges, so we allow it.
    // We might want to scale it up a bit if the tracker range is conservative.
    const scale = 1.5;

    const px = x * halfW * scale;
    const py = y * halfH * scale;

    // Base distance. Let's say default head distance is 20 units.
    const baseDist = 20;
    const pz = baseDist + z;

    // Ensure pz doesn't get too close (clipping)
    const safePz = Math.max(pz, 1);

    this.camera.position.set(px, py, safePz);

    // Off-Axis Projection
    // We assume the screen is at z=0, from -halfW to +halfW, -halfH to +halfH.

    const near = 0.1; // Near plane distance
    const far = 1000;

    // Calculate frustum
    // left = (screenLeft - cameraX) * (near / cameraZ)
    const left = (-halfW - px) * (near / safePz);
    const right = (halfW - px) * (near / safePz);
    const bottom = (-halfH - py) * (near / safePz);
    const top = (halfH - py) * (near / safePz);

    this.camera.projectionMatrix.makePerspective(left, right, top, bottom, near, far);

    // Important: Reset rotation to look straight down -Z
    this.camera.rotation.set(0, 0, 0);
    this.camera.updateMatrixWorld();
  }

  animate() {
    requestAnimationFrame(this.animate.bind(this));
    this.renderer.render(this.scene, this.camera);
  }

  onResize() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;

    // Update screen size aspect ratio
    this.screenSize.height = this.screenSize.width / (this.width / this.height);

    this.renderer.setSize(this.width, this.height);

    // We don't update projection matrix here because it's updated every frame in updateCameraPosition
    // But if tracking isn't active, we might want a default.
  }
}
