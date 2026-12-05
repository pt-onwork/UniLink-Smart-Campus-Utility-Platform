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
  A separate service streams a webcam feed through a YOLOv8 (`ultralytics`) model, draws bounding boxes around detected people, overlays a live headcount, and exposes the current occupancy count over an API — useful for showing how busy a space (e.g. a locker room) currently is.

- **Frontend**
  A vanilla HTML/CSS/JS interface (`index.html`, `styles.css`, `script.js`, `animation.js`) that talks to the backend APIs, plus a `yolo-monitor.js` widget for displaying the live occupancy feed.

## Tech Stack

| Layer | Technology |
|---|---|
| Auth / Locker / Delivery API | Python, Flask, Flask-SQLAlchemy, SQLite, PyJWT, bcrypt (`app.py`) |
| Alternate/legacy backend | Node.js, Express, bcrypt (`server.js`, see `package.json`) |
| Live video / occupancy API | Python, Flask, OpenCV, Ultralytics YOLOv8 (`live_feed_server.py`) |
| Frontend | HTML, CSS, vanilla JavaScript |

## Project Structure

```
UniLink-Smart-Campus-Utility-Platform/
├── app.py                 # Flask API: auth, lockers, deliveries (SQLite)
├── server.js               # Node/Express backend (alternate/legacy)
├── live_feed_server.py     # YOLOv8 person-detection live video feed + occupancy API
├── init_lockers.py         # Script to seed/initialize locker records
├── outcome.py               # (support script)
├── passwordUtils.js         # Password hashing helpers (Node side)
├── index.html               # Frontend entry point
├── script.js / app.js       # Frontend logic
├── animation.js             # UI animations
├── yolo-monitor.js          # Frontend widget for the live occupancy feed
├── styles.css                # Styling
├── yolov8n.pt                # YOLOv8 Nano model weights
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

### 3. Deploy the live occupancy / person-detection service to Render

The Render Blueprint in `render.yaml` deploys `live_feed_server.py` with the YOLO dependencies from `requirements.txt`. In Render, create a **Blueprint** from this GitHub repository and confirm the `unilink-yolo-backend` web service. The visitor grants webcam access in the browser; frames are sent to this API for YOLO detection and annotated results are returned to the page.

The frontend is already configured for `https://unilink-yolo-backend.onrender.com`. If Render assigns a different service URL, update `YOLO_API_URL` in `yolo-monitor.js` to that HTTPS URL and redeploy the GitHub Pages frontend.

For local development, run the detection service with:

```bash
python live_feed_server.py
```
It exposes:
- `POST /process_frame` – process a browser-uploaded JPEG and return the annotated frame
- `GET /occupancy` – current detected person count as JSON
- `GET /health` – Render health check

### 4. (Optional) Run the Node/Express backend

```bash
npm install
npm start        # or: npm run dev (with nodemon)
```

### 5. Open the frontend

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
