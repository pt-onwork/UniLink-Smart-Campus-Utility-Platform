from flask import Flask, Response, jsonify, request
from ultralytics import YOLO
import cv2
import numpy as np
from flask_cors import CORS

app = Flask(__name__)
CORS(app)
model = YOLO('yolov8n.pt')

current_person_count = 0


@app.route('/health')
def health():
    return jsonify({'status': 'ok'})


@app.route('/process_frame', methods=['POST'])
def process_frame():
    global current_person_count

    if request.mimetype != 'image/jpeg':
        return jsonify({'error': 'Expected an image/jpeg frame'}), 415

    frame = cv2.imdecode(np.frombuffer(request.get_data(), dtype=np.uint8), cv2.IMREAD_COLOR)
    if frame is None:
        return jsonify({'error': 'Could not decode image frame'}), 400

    results = model(frame, imgsz=320, verbose=False)
    detections = results[0]
    person_count = 0

    for box in detections.boxes:
        cls = int(box.cls[0])
        if model.names[cls] == 'person':
            person_count += 1
            x1, y1, x2, y2 = box.xyxy[0]
            cv2.rectangle(frame, (int(x1), int(y1)), (int(x2), int(y2)), (0, 255, 0), 2)
            cv2.putText(frame, 'Person', (int(x1), int(y1) - 10),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 255, 0), 2)

    current_person_count = person_count
    cv2.putText(frame, f'Occupancy: {person_count}', (20, 50),
                cv2.FONT_HERSHEY_SIMPLEX, 1, (0, 0, 255), 2)

    encoded, buffer = cv2.imencode('.jpg', frame)
    if not encoded:
        return jsonify({'error': 'Could not encode processed frame'}), 500

    return Response(buffer.tobytes(), mimetype='image/jpeg')


@app.route('/occupancy')
def get_occupancy():
    return jsonify({'count': current_person_count})


if __name__ == "__main__":
    app.run(host='0.0.0.0', port=5000, debug=False)
