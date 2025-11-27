import { FilesetResolver, FaceLandmarker } from '@mediapipe/tasks-vision';

export class FaceTracker {
    constructor(videoElement) {
        this.video = videoElement;
        this.faceLandmarker = null;
        this.lastVideoTime = -1;
        this.results = undefined;
        this.running = false;

        // Calibration
        this.calibratedCenter = { x: 0.5, y: 0.5, width: 0.2 }; // Defaults

        // Smoothing
        this.currentX = 0;
        this.currentY = 0;
        this.currentZ = 0;
        this.lerpFactor = 0.8; // High value for real-time responsiveness

        // Callbacks
        this.onPositionUpdate = null; // (x, y, z) => void
    }

    async init() {
        const filesetResolver = await FilesetResolver.forVisionTasks(
            "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.0/wasm"
        );
        this.faceLandmarker = await FaceLandmarker.createFromOptions(filesetResolver, {
            baseOptions: {
                modelAssetPath: `https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task`,
                delegate: "GPU"
            },
            outputFaceBlendshapes: true,
            runningMode: "VIDEO",
            numFaces: 1
        });
    }

    async startWebcam() {
        if (!this.faceLandmarker) {
            console.error("FaceLandmarker not initialized");
            return;
        }

        const constraints = {
            video: {
                width: 640,
                height: 480,
                facingMode: "user"
            }
        };

        try {
            const stream = await navigator.mediaDevices.getUserMedia(constraints);
            this.video.srcObject = stream;
            this.video.addEventListener("loadeddata", this.predictWebcam.bind(this));
            this.running = true;
        } catch (err) {
            console.error("Error accessing webcam:", err);
            throw err;
        }
    }

    async predictWebcam() {
        if (!this.running) return;

        let startTimeMs = performance.now();
        if (this.lastVideoTime !== this.video.currentTime) {
            this.lastVideoTime = this.video.currentTime;
            this.results = this.faceLandmarker.detectForVideo(this.video, startTimeMs);
        }

        if (this.results && this.results.faceLandmarks && this.results.faceLandmarks.length > 0) {
            const landmarks = this.results.faceLandmarks[0];

            // Use nose for position
            const nose = landmarks[1];

            // Use cheekbones for width/depth estimation
            const leftCheek = landmarks[234];
            const rightCheek = landmarks[454];
            const faceWidth = Math.sqrt(Math.pow(rightCheek.x - leftCheek.x, 2) + Math.pow(rightCheek.y - leftCheek.y, 2));

            // Raw values (0-1 for x,y)
            const rawX = nose.x;
            const rawY = nose.y;

            // Calculate relative to calibrated center
            // We want x to be 0 when at calibrated center
            // X: 0 (left) -> 1 (right). 
            // If I move left, x decreases.
            // Screen coordinates: -1 (left) to 1 (right)

            // Apply calibration offset
            // If calibrated at 0.5, and current is 0.4 (moved left), result should be negative.
            // (0.4 - 0.5) = -0.1. 

            // Scale factor: how much head movement translates to virtual camera movement
            // This is subjective without real metric depth, but let's normalize to approx screen units.
            // Let's say the screen width is "2 units" (-1 to 1).

            let targetX = (rawX - this.calibratedCenter.x) * 2; // -1 to 1 range approx
            let targetY = (rawY - this.calibratedCenter.y) * 2; // -1 to 1 range approx

            // Depth
            // If face is wider than calibrated width -> closer (z < 0)
            // If face is narrower -> farther (z > 0)
            // We want Z in some reasonable unit.
            // Let's say at calibration distance, Z = 0.
            // If width doubles, distance halves? 
            // Simple linear approx for now:
            // calibratedWidth / currentWidth = ratio. 
            // If ratio > 1 (current is smaller), we are farther.
            // If ratio < 1 (current is larger), we are closer.

            // Let's map this to a Z offset.
            // Standard distance = 10 units?
            // z = (ratio * 10) - 10?
            // If ratio is 1, z=0.
            // If ratio is 2 (far), z=10.
            // If ratio is 0.5 (close), z=-5.

            const ratio = this.calibratedCenter.width / faceWidth;
            let targetZ = (ratio - 1) * 20; // Scale factor for depth sensitivity

            // Smoothing (Lerp)
            this.currentX += (targetX - this.currentX) * this.lerpFactor;
            this.currentY += (targetY - this.currentY) * this.lerpFactor;
            this.currentZ += (targetZ - this.currentZ) * this.lerpFactor;

            if (this.onPositionUpdate) {
                // Pass smoothed values
                // Note: Y might need inversion depending on 3D space.
                // In 3D, +Y is Up.
                // In MediaPipe, +Y is Down (0 top, 1 bottom).
                // So if I move Up (y decreases), targetY becomes negative.
                // We want camera to move Up (positive).
                // So invert Y.

                // X: +X is Right.
                // MediaPipe: +X is Right (0 left, 1 right).
                // If I move Right, targetX is positive.
                // Camera should move Right.
                // So keep X.

                // Wait, mirror effect?
                // If I move Left, I expect to see Right side of object.
                // Camera moves Left.
                // MediaPipe (user facing): Left is Right?
                // Usually getUserMedia is mirrored visually but data is not?
                // Actually, usually data is NOT mirrored (left is left of image, which is my right hand).
                // Let's assume standard webcam:
                // If I move my head to the LEFT (my left), on screen I move to the RIGHT?
                // No, usually "user" facing mode mirrors the feed for display, but landmarks might be raw.
                // Let's stick to:
                // If I move Left, X decreases.
                // Camera should move Left (negative).
                // So pass X.

                this.onPositionUpdate(-this.currentX, -this.currentY, this.currentZ);
            }
        }

        window.requestAnimationFrame(this.predictWebcam.bind(this));
    }

    calibrate() {
        if (this.results && this.results.faceLandmarks && this.results.faceLandmarks.length > 0) {
            const landmarks = this.results.faceLandmarks[0];
            const nose = landmarks[1];

            const leftCheek = landmarks[234];
            const rightCheek = landmarks[454];
            const faceWidth = Math.sqrt(Math.pow(rightCheek.x - leftCheek.x, 2) + Math.pow(rightCheek.y - leftCheek.y, 2));

            this.calibratedCenter = {
                x: nose.x,
                y: nose.y,
                width: faceWidth
            };

            console.log("Calibrated:", this.calibratedCenter);
        }
    }
}
