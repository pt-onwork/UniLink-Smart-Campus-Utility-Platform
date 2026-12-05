// Browser-side YOLOv8 person detection for the visitor's webcam.

const MODEL_URL = new URL('./yolov8n.onnx', document.baseURI);
const INPUT_SIZE = 640;
const CONFIDENCE_THRESHOLD = 0.35;
const IOU_THRESHOLD = 0.45;
const FRAME_INTERVAL_MS = 200;

let cameraVideo;
let cameraStream = null;
let cameraStarting = false;
let cameraRunning = false;
let cameraRequestId = 0;
let frameTimer = null;
let inferenceSessionPromise = null;
let currentFrameUrl = null;
let inputCanvas;
let outputCanvas;

document.addEventListener('DOMContentLoaded', () => {
    window.setTimeout(initializeCameraMonitor, 0);
});

function initializeCameraMonitor() {
    const playPauseButton = document.getElementById('playPauseBtn');

    if (!playPauseButton) {
        console.error('Camera monitor could not find its control element.');
        return;
    }

    cameraVideo = document.createElement('video');
    cameraVideo.autoplay = true;
    cameraVideo.muted = true;
    cameraVideo.playsInline = true;
    cameraVideo.style.position = 'fixed';
    cameraVideo.style.left = '-10000px';
    cameraVideo.style.width = '1px';
    cameraVideo.style.height = '1px';
    document.body.appendChild(cameraVideo);

    inputCanvas = document.createElement('canvas');
    inputCanvas.width = INPUT_SIZE;
    inputCanvas.height = INPUT_SIZE;
    outputCanvas = document.createElement('canvas');

    playPauseButton.addEventListener('click', toggleCamera);

    document.querySelectorAll('[data-page]').forEach(link => {
        link.addEventListener('click', () => {
            if (link.dataset.page !== 'spaces') stopCamera();
        });
    });

    document.addEventListener('visibilitychange', () => {
        if (document.hidden) stopCamera();
    });
}

async function toggleCamera() {
    if (cameraStarting) return;
    if (cameraStream) {
        stopCamera();
        return;
    }

    const requestId = ++cameraRequestId;
    cameraStarting = true;
    updatePlayPauseButton('starting');

    try {
        if (!navigator.mediaDevices?.getUserMedia) {
            throw new Error('Camera access requires HTTPS and a supported browser.');
        }

        const stream = await navigator.mediaDevices.getUserMedia({
            video: {
                facingMode: { ideal: 'environment' },
                width: { ideal: 1280 },
                height: { ideal: 720 }
            },
            audio: false
        });

        if (requestId !== cameraRequestId) {
            stream.getTracks().forEach(track => track.stop());
            return;
        }

        cameraStream = stream;
        cameraVideo.muted = true;
        cameraVideo.playsInline = true;
        cameraVideo.srcObject = stream;
        await cameraVideo.play();

        if (!cameraVideo.videoWidth) {
            await new Promise(resolve => {
                cameraVideo.addEventListener('loadedmetadata', resolve, { once: true });
            });
        }

        const session = await getInferenceSession();
        if (requestId !== cameraRequestId) return;

        cameraStarting = false;
        cameraRunning = true;
        updatePlayPauseButton('running');
        scheduleInference(session, 0);
    } catch (error) {
        if (requestId !== cameraRequestId) return;
        console.error('Could not start browser-side YOLO monitoring:', error);
        stopCamera();
        window.alert(`Could not start camera monitoring: ${error.message}`);
    } finally {
        if (requestId === cameraRequestId) {
            cameraStarting = false;
            if (!cameraRunning) updatePlayPauseButton('stopped');
        }
    }
}

function stopCamera() {
    cameraRequestId += 1;
    cameraStarting = false;
    cameraRunning = false;

    if (frameTimer !== null) {
        window.clearTimeout(frameTimer);
        frameTimer = null;
    }

    if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
        cameraStream = null;
    }

    if (cameraVideo) {
        cameraVideo.pause();
        cameraVideo.srcObject = null;
    }

    updatePlayPauseButton('stopped');
}

async function getInferenceSession() {
    if (!window.ort) {
        throw new Error('The ONNX Runtime library did not load. Check your internet connection and reload.');
    }

    if (!inferenceSessionPromise) {
        window.ort.env.wasm.wasmPaths =
            'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/';
        window.ort.env.wasm.numThreads = 1;
        inferenceSessionPromise = window.ort.InferenceSession.create(MODEL_URL.href, {
            executionProviders: ['wasm']
        }).catch(error => {
            inferenceSessionPromise = null;
            throw error;
        });
    }

    return inferenceSessionPromise;
}

function scheduleInference(session, delay = FRAME_INTERVAL_MS) {
    if (!cameraRunning) return;
    frameTimer = window.setTimeout(() => inferFrame(session), delay);
}

async function inferFrame(session) {
    try {
        if (!cameraRunning || cameraVideo.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
            scheduleInference(session);
            return;
        }

        const input = prepareInput();
        const inputTensor = new window.ort.Tensor('float32', input.data, [1, 3, INPUT_SIZE, INPUT_SIZE]);
        let outputs;

        try {
            outputs = await session.run({ [session.inputNames[0]]: inputTensor });
        } finally {
            inputTensor.dispose();
        }

        try {
            const output = outputs[session.outputNames[0]];
            const detections = parseDetections(
                output.data,
                output.dims,
                input.scale,
                input.padX,
                input.padY,
                cameraVideo.videoWidth,
                cameraVideo.videoHeight
            );
            updateOccupancyDisplay(detections.length);
            drawDetections(detections);
            await publishFrame();
        } finally {
            Object.values(outputs).forEach(tensor => tensor.dispose());
        }
    } catch (error) {
        if (!cameraRunning) return;
        console.error('YOLOv8 frame inference failed:', error);
        stopCamera();
        window.alert(`Camera monitoring stopped: ${error.message}`);
        return;
    }

    scheduleInference(session);
}

function prepareInput() {
    const context = inputCanvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Could not prepare a camera frame for detection.');

    const width = cameraVideo.videoWidth;
    const height = cameraVideo.videoHeight;
    const scale = Math.min(INPUT_SIZE / width, INPUT_SIZE / height);
    const resizedWidth = width * scale;
    const resizedHeight = height * scale;
    const padX = (INPUT_SIZE - resizedWidth) / 2;
    const padY = (INPUT_SIZE - resizedHeight) / 2;

    context.fillStyle = 'rgb(114, 114, 114)';
    context.fillRect(0, 0, INPUT_SIZE, INPUT_SIZE);
    context.drawImage(cameraVideo, padX, padY, resizedWidth, resizedHeight);

    const pixels = context.getImageData(0, 0, INPUT_SIZE, INPUT_SIZE).data;
    const planeSize = INPUT_SIZE * INPUT_SIZE;
    const data = new Float32Array(planeSize * 3);

    for (let pixel = 0; pixel < planeSize; pixel += 1) {
        const rgbaOffset = pixel * 4;
        data[pixel] = pixels[rgbaOffset] / 255;
        data[planeSize + pixel] = pixels[rgbaOffset + 1] / 255;
        data[planeSize * 2 + pixel] = pixels[rgbaOffset + 2] / 255;
    }

    return { data, scale, padX, padY };
}

function parseDetections(data, dimensions, scale, padX, padY, frameWidth, frameHeight) {
    if (dimensions.length !== 3 || dimensions[0] !== 1) {
        throw new Error(`Unexpected YOLO output shape: ${dimensions.join('x')}`);
    }

    const channelsFirst = dimensions[1] < dimensions[2];
    const featureCount = channelsFirst ? dimensions[1] : dimensions[2];
    const candidateCount = channelsFirst ? dimensions[2] : dimensions[1];
    if (featureCount < 5) throw new Error('YOLO output does not contain person scores.');

    const valueAt = (feature, candidate) =>
        channelsFirst
            ? data[feature * candidateCount + candidate]
            : data[candidate * featureCount + feature];

    const candidates = [];
    for (let candidate = 0; candidate < candidateCount; candidate += 1) {
        const score = valueAt(4, candidate);
        if (score < CONFIDENCE_THRESHOLD) continue;

        const centerX = valueAt(0, candidate);
        const centerY = valueAt(1, candidate);
        const boxWidth = valueAt(2, candidate);
        const boxHeight = valueAt(3, candidate);
        const left = clamp((centerX - boxWidth / 2 - padX) / scale, 0, frameWidth);
        const top = clamp((centerY - boxHeight / 2 - padY) / scale, 0, frameHeight);
        const right = clamp((centerX + boxWidth / 2 - padX) / scale, 0, frameWidth);
        const bottom = clamp((centerY + boxHeight / 2 - padY) / scale, 0, frameHeight);

        if (right > left && bottom > top) {
            candidates.push({ left, top, right, bottom, score });
        }
    }

    candidates.sort((first, second) => second.score - first.score);
    const selected = [];
    while (candidates.length && selected.length < 100) {
        const best = candidates.shift();
        selected.push(best);
        for (let index = candidates.length - 1; index >= 0; index -= 1) {
            if (intersectionOverUnion(best, candidates[index]) > IOU_THRESHOLD) {
                candidates.splice(index, 1);
            }
        }
    }

    return selected;
}

function intersectionOverUnion(first, second) {
    const intersectionWidth = Math.max(0, Math.min(first.right, second.right) - Math.max(first.left, second.left));
    const intersectionHeight = Math.max(0, Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top));
    const intersection = intersectionWidth * intersectionHeight;
    const firstArea = (first.right - first.left) * (first.bottom - first.top);
    const secondArea = (second.right - second.left) * (second.bottom - second.top);
    return intersection / (firstArea + secondArea - intersection);
}

function drawDetections(detections) {
    const width = cameraVideo.videoWidth;
    const height = cameraVideo.videoHeight;
    outputCanvas.width = width;
    outputCanvas.height = height;

    const context = outputCanvas.getContext('2d');
    if (!context) throw new Error('Could not draw the detected camera frame.');
    context.drawImage(cameraVideo, 0, 0, width, height);

    const lineWidth = Math.max(2, width / INPUT_SIZE * 2);
    context.lineWidth = lineWidth;
    context.font = `${Math.max(14, width / INPUT_SIZE * 16)}px sans-serif`;
    detections.forEach(detection => {
        context.strokeStyle = '#00ff66';
        context.fillStyle = '#00ff66';
        context.strokeRect(
            detection.left,
            detection.top,
            detection.right - detection.left,
            detection.bottom - detection.top
        );
        context.fillText(
            `Person ${(detection.score * 100).toFixed(0)}%`,
            detection.left,
            Math.max(lineWidth * 6, detection.top - lineWidth)
        );
    });

    context.fillStyle = '#ff3333';
    context.font = `${Math.max(18, width / INPUT_SIZE * 24)}px sans-serif`;
    context.fillText(`Occupancy: ${detections.length}`, lineWidth * 2, lineWidth * 4);
}

function publishFrame() {
    return new Promise((resolve, reject) => {
        outputCanvas.toBlob(blob => {
            if (!blob) {
                reject(new Error('Could not encode the processed camera frame.'));
                return;
            }

            const nextFrameUrl = URL.createObjectURL(blob);
            document.querySelectorAll('#yoloFeed, .camera-grid img.live-feed').forEach(image => {
                image.src = nextFrameUrl;
            });
            if (currentFrameUrl) URL.revokeObjectURL(currentFrameUrl);
            currentFrameUrl = nextFrameUrl;
            resolve();
        }, 'image/jpeg', 0.8);
    });
}

function updateOccupancyDisplay(count) {
    const currentOccupancy = document.getElementById('currentOccupancy');
    if (currentOccupancy) currentOccupancy.textContent = `${count}/50`;

    const lrcOccupancy = document.getElementById('lrcOccupancy');
    if (lrcOccupancy) lrcOccupancy.textContent = `${count}/50`;

    const sportsOccupancy = document.getElementById('sportsOccupancy');
    if (sportsOccupancy) sportsOccupancy.textContent = `${count}/20`;

    const alertIndicator = document.getElementById('alertIndicator');
    const alertLevel = document.getElementById('alertLevel');
    if (alertIndicator && alertLevel) {
        if (count >= 40) {
            alertIndicator.className = 'alert-indicator high';
            alertLevel.textContent = 'High';
        } else if (count >= 25) {
            alertIndicator.className = 'alert-indicator medium';
            alertLevel.textContent = 'Moderate';
        } else {
            alertIndicator.className = 'alert-indicator low';
            alertLevel.textContent = 'Normal';
        }
    }

    const graphLine = document.getElementById('graphLine');
    if (graphLine) graphLine.style.height = `${Math.min(count / 50, 1) * 100}%`;
}

function updatePlayPauseButton(state) {
    const button = document.getElementById('playPauseBtn');
    if (!button) return;

    const icon = button.querySelector('i');
    const label = button.querySelector('span');
    const isRunning = state === 'running';
    button.disabled = state === 'starting';
    if (icon) {
        icon.classList.toggle('fa-play', !isRunning);
        icon.classList.toggle('fa-pause', isRunning);
    }
    if (label) {
        label.textContent = state === 'starting' ? 'Starting...' : isRunning ? 'Pause' : 'Play';
    }
}

function clamp(value, minimum, maximum) {
    return Math.max(minimum, Math.min(maximum, value));
}
