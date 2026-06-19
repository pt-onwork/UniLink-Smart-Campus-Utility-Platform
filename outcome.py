from ultralytics import YOLO
import pandas as pd
import matplotlib.pyplot as plt
from pandas.plotting import table

# Load pretrained YOLOv8n model
model = YOLO("yolov8n.pt")

# Sample images for report
images = [
    "https://ultralytics.com/images/bus.jpg",
    "https://ultralytics.com/images/zidane.jpg",
    "https://ultralytics.com/images/bus.jpg",
    "https://ultralytics.com/images/bus.jpg",
    "https://ultralytics.com/images/zidane.jpg",
    "https://ultralytics.com/images/bus.jpg",
    "https://ultralytics.com/images/zidane.jpg",
    "https://ultralytics.com/images/bus.jpg",
    "https://ultralytics.com/images/zidane.jpg",
    "https://ultralytics.com/images/bus.jpg"
]

person_results = []

for img in images:
    results = model(img)[0]
    person_count = 0
    confidences = []

    for box in results.boxes:
        cls = int(box.cls[0])
        if model.names[cls] == "person":
            person_count += 1
            confidences.append(float(box.conf[0]))

    avg_conf = round(sum(confidences)/len(confidences), 3) if confidences else 0
    person_results.append({
        "Image": img.split("/")[-1],
        "Detected Persons": person_count,
        "Avg Confidence": avg_conf
    })

# Create DataFrame
df = pd.DataFrame(person_results)

# Plot table and save as image
fig, ax = plt.subplots(figsize=(6, 2))  # width x height
ax.axis('tight')
ax.axis('off')
tbl = table(ax, df, loc='center', cellLoc='center', colColours=["#d1e7dd"]*3)
plt.savefig("person_detection_table.png", bbox_inches='tight', dpi=150)
plt.show()
