// YOLO Feed and Occupancy Monitoring

const YOLO_API_URL = 'https://unilink-yolo-backend.onrender.com';
const FRAME_INTERVAL_MS = 500;

let cameraStream = null;
let cameraVideo = null;
let sendingFrames = false;
let cameraStarting = false;
let cameraRequestId = 0;
let currentFrameUrl = null;

document.addEventListener('DOMContentLoaded', () => {
    setupOccupancyUpdates();

    const playPauseButton = document.getElementById('playPauseBtn');
    if (playPauseButton) {
        playPauseButton.addEventListener('click', toggleCamera);
    }

    document.querySelectorAll('[data-page]').forEach(link => {
        link.addEventListener('click', () => {
            if (link.dataset.page !== 'spaces') {
                stopCamera();
            }
        });
    });
});

async function toggleCamera() {
    if (sendingFrames || cameraStarting) {
        stopCamera();
        return;
    }

    cameraStarting = true;
    const requestId = ++cameraRequestId;
    updatePlayPauseButton(true);

    try {
        if (!navigator.mediaDevices?.getUserMedia) {
            throw new Error('Camera access requires a secure HTTPS page and a supported browser.');
        }

        const video = document.createElement('video');
        video.autoplay = true;
        video.muted = true;
        video.playsInline = true;
        video.style.position = 'fixed';
        video.style.left = '-10000px';
        video.style.width = '1px';
        video.style.height = '1px';
        document.body.appendChild(video);
        cameraVideo = video;

        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        if (requestId !== cameraRequestId) {
            stream.getTracks().forEach(track => track.stop());
            return;
        }

        cameraStream = stream;
        video.srcObject = cameraStream;
        await video.play();

        if (!video.videoWidth) {
            await new Promise(resolve => {
                video.addEventListener('loadedmetadata', resolve, { once: true });
            });
        }

        if (requestId !== cameraRequestId) return;

        sendingFrames = true;
        cameraStarting = false;
        sendNextFrame(video);
    } catch (error) {
        if (requestId !== cameraRequestId) return;
        console.error('Could not start camera monitoring:', error);
        stopCamera();
        alert(`Could not start camera monitoring: ${error.message}`);
    } finally {
        if (requestId === cameraRequestId) {
            cameraStarting = false;
        }
    }
}

function stopCamera() {
    cameraRequestId += 1;
    cameraStarting = false;
    sendingFrames = false;

    if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
        cameraStream = null;
    }

    if (cameraVideo) {
        cameraVideo.srcObject = null;
        cameraVideo.remove();
        cameraVideo = null;
    }

    updatePlayPauseButton(false);
}

async function sendNextFrame(video) {
    if (!sendingFrames) return;

    try {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 640 / video.videoWidth);
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        const context = canvas.getContext('2d');
        if (!context) {
            throw new Error('Could not prepare a camera frame.');
        }

        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const frame = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.75));
        if (!frame) {
            throw new Error('Could not encode a camera frame.');
        }
        if (!sendingFrames) return;
        displayFrame(frame);

        const response = await fetch(`${YOLO_API_URL}/process_frame`, {
            method: 'POST',
            headers: { 'Content-Type': 'image/jpeg' },
            body: frame
        });
        if (!response.ok) {
            throw new Error(`Frame processing failed (HTTP ${response.status}).`);
        }

        const processedFrame = await response.blob();
        if (sendingFrames) {
            displayFrame(processedFrame);
        }
    } catch (error) {
        console.error('Error sending camera frame to YOLO backend:', error);
        stopCamera();
        alert(`Camera monitoring stopped: ${error.message}`);
        return;
    }

    if (sendingFrames) {
        window.setTimeout(() => sendNextFrame(video), FRAME_INTERVAL_MS);
    }
}

function displayFrame(frame) {
    const nextFrameUrl = URL.createObjectURL(frame);
    document.querySelectorAll('#yoloFeed, .live-feed').forEach(image => {
        image.src = nextFrameUrl;
    });
    if (currentFrameUrl) {
        URL.revokeObjectURL(currentFrameUrl);
    }
    currentFrameUrl = nextFrameUrl;
}

function updatePlayPauseButton(isPlaying) {
    const button = document.getElementById('playPauseBtn');
    if (!button) return;

    const icon = button.querySelector('i');
    const label = button.querySelector('span');
    if (icon && label) {
        icon.classList.toggle('fa-play', !isPlaying);
        icon.classList.toggle('fa-pause', isPlaying);
        label.textContent = isPlaying ? 'Pause' : 'Play';
    }
}

function setupOccupancyUpdates() {
    setInterval(async () => {
        try {
            const response = await fetch(`${YOLO_API_URL}/occupancy`);
            if (!response.ok) {
                throw new Error(`Occupancy request failed (HTTP ${response.status}).`);
            }

            const data = await response.json();
            updateOccupancyDisplay(Number(data.count ?? data.person_count ?? data.occupancy ?? 0));
        } catch (error) {
            console.error('Error fetching occupancy:', error);
        }
    }, 1000);
}

function updateOccupancyDisplay(count) {
    const currentOccupancy = document.getElementById('currentOccupancy');
    if (currentOccupancy) {
        currentOccupancy.textContent = `${count}/50`;
    }

    const alertIndicator = document.getElementById('alertIndicator');
    const alertLevel = document.getElementById('alertLevel');
    if (!alertIndicator || !alertLevel) return;

    if (count >= 40) {
        alertIndicator.className = 'alert-indicator high';
        alertLevel.textContent = 'High';
    } else if (count >= 25) {
        alertIndicator.className = 'alert-indicator medium';
        alertLevel.textContent = 'Medium';
    } else {
        alertIndicator.className = 'alert-indicator low';
        alertLevel.textContent = 'Normal';
    }
}
