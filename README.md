# UniLink – Smart Campus Utility Platform

UniLink is a web platform that brings together several everyday campus utilities — student authentication, smart parcel/delivery lockers, and a live camera-based occupancy monitor — into a single system.

## Features

- **Student Authentication**
  Registration and login for students using enrollment number, email, and phone number. Passwords are hashed with `bcrypt`, and sessions are managed with JWTs.

- **Smart Locker & Delivery Management**
  - Deliveries are created with an auto-generated 6-digit pickup code.
  - Deliveries are automatically assigned to the next available locker.
  - Students pick up parcels by entering their delivery code, which frees the locker back to `available`.
  - Endpoints to check locker status/occupancy and mark lockers as cleaned.

- **Live Occupancy Monitoring (Computer Vision)**
  The visitor's browser runs the existing YOLOv8 Nano model against their webcam using ONNX Runtime Web. It draws person boxes and updates the occupancy dashboard without uploading camera frames or requiring a camera backend.

- **Frontend**
  A vanilla HTML/CSS/JS interface (`index.html`, `styles.css`, `script.js`, `animation.js`) that talks to the backend APIs, plus a `yolo-monitor.js` widget for displaying the live occupancy feed.

## Tech Stack

| Layer | Technology |
|---|---|
| Auth / Locker / Delivery API | Python, Flask, Flask-SQLAlchemy, SQLite, PyJWT, bcrypt (`app.py`) |
| Alternate/legacy backend | Node.js, Express, bcrypt (`server.js`, see `package.json`) |
| Browser person detection | YOLOv8 ONNX model, ONNX Runtime Web (`yolo-monitor.js`, `yolov8n.onnx`) |
| Optional legacy live-feed server | Python, Flask, OpenCV, Ultralytics YOLOv8 (`live_feed_server.py`) |
| Frontend | HTML, CSS, vanilla JavaScript |

## Project Structure

```
UniLink-Smart-Campus-Utility-Platform/
├── app.py                 # Flask API: auth, lockers, deliveries (SQLite)
├── server.js               # Node/Express backend (alternate/legacy)
├── live_feed_server.py     # Optional legacy local YOLOv8 feed server
├── init_lockers.py         # Script to seed/initialize locker records
├── outcome.py               # (support script)
├── passwordUtils.js         # Password hashing helpers (Node side)
├── index.html               # Frontend entry point
├── script.js / app.js       # Frontend logic
├── animation.js             # UI animations
├── yolo-monitor.js          # Frontend widget for the live occupancy feed
├── styles.css                # Styling
├── yolov8n.pt                # Original YOLOv8 Nano model weights
├── yolov8n.onnx              # Browser-compatible export used by GitHub Pages
├── bus.jpg, zidane.jpg, person_detection_table.png   # Sample/demo images
├── requirements.txt          # Python dependencies (Flask stack)
└── package.json               # Node dependencies (Express stack)
```

## Getting Started

### 1. Clone the repo

```bash
git clone https://github.com/pt-onwork/UniLink-Smart-Campus-Utility-Platform.git
cd UniLink-Smart-Campus-Utility-Platform
```

### 2. Run the Flask API (auth, lockers, deliveries)

```bash
python3 -m venv venv
source venv/bin/activate      # Windows: venv\Scripts\activate
pip install -r requirements.txt
python app.py
```
The API will start at `http://localhost:5000` (debug mode). Set a `SECRET_KEY` in a `.env` file for JWT signing in production.

### 3. Run browser-based camera detection

On GitHub Pages, open the deployed HTTPS site, go to the Spaces page, and press **Play** in the Library Occupancy Monitor. The browser asks for webcam permission, downloads `yolov8n.onnx`, and runs inference locally. The first model load may take a little time. No Flask camera service or camera port is required.

For local testing, serve the repository over `localhost` (camera access is not available from `file://`):

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

The page loads ONNX Runtime Web from jsDelivr; webcam frames remain in the browser and are not sent to that CDN or any backend.

### 4. (Optional) Run the legacy local YOLO feed server

This server is not used by the GitHub Pages camera. It needs extra packages not listed in `requirements.txt`:

```bash
pip install ultralytics opencv-python
python live_feed_server.py
```
This starts a local server on port `5001` exposing:
- `GET /video_feed` – MJPEG stream with live bounding boxes
- `GET /occupancy` – current detected person count as JSON

`app.py` continues to use port `5000`, so both local Flask apps can run at the same time.

### 5. (Optional) Run the Node/Express backend

```bash
npm install
npm start        # or: npm run dev (with nodemon)
```

### 6. Open the frontend

Serve `index.html` with any static file server, e.g.:

```bash
npx serve .
```

## API Overview (Flask – `app.py`)

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/register` | Register a new student |
| POST | `/api/login` | Log in and receive a JWT |
| GET | `/api/lockers` | List all lockers and their status |
| POST | `/api/lockers/<id>/clean` | Mark a locker as cleaned |
| GET | `/api/lockers/status` | Formatted locker status list |
| POST | `/api/deliveries` | Create a new delivery (generates pickup code) |
| POST | `/api/deliveries/<id>/assign` | Assign an available locker to a delivery |
| POST | `/api/deliveries/<id>/pickup` | Pick up a delivery using its code |
| GET | `/api/users/<id>/deliveries` | List a user's deliveries |
| GET | `/occupancy` | Locker occupancy summary (available/occupied counts) |

## Roadmap / TODO

- [ ] Merge the Flask and Node backends into a single, consistent API
- [ ] Move hardcoded config (`SECRET_KEY`, ports) fully into environment variables
- [ ] Add tests
- [ ] Document/screenshot the frontend UI
- [ ] Add a bus-tracking feature write-up (referenced by `bus.jpg`) if that's part of the platform

## License

No license specified yet. Consider adding one (e.g. MIT) before sharing this project publicly.
