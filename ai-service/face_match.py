import os
from pathlib import Path

import cv2
import numpy as np


def compare_faces(photo_bytes: bytes, aadhaar_bytes: bytes) -> dict:
    if os.getenv("FACE_MATCH_ENABLED", "false").casefold() != "true":
        return {"available": False, "reason": "Face comparison is disabled for this demo."}

    detector_path = os.getenv("FACE_DETECTOR_MODEL", "")
    recognizer_path = os.getenv("FACE_RECOGNITION_MODEL", "")
    if not detector_path or not recognizer_path or not Path(detector_path).is_file() or not Path(recognizer_path).is_file():
        return {"available": False, "reason": "Face comparison model files are not configured."}

    try:
        detector = cv2.FaceDetectorYN_create(detector_path, "", (320, 320), 0.8, 0.3, 5000)
        recognizer = cv2.FaceRecognizerSF_create(recognizer_path, "")
        image_a = cv2.imdecode(np.frombuffer(photo_bytes, dtype=np.uint8), cv2.IMREAD_COLOR)
        image_b = cv2.imdecode(np.frombuffer(aadhaar_bytes, dtype=np.uint8), cv2.IMREAD_COLOR)
        if image_a is None or image_b is None:
            return {"available": False, "reason": "One of the images could not be read."}

        def embedding(image):
            detector.setInputSize((image.shape[1], image.shape[0]))
            _, faces = detector.detect(image)
            if faces is None or len(faces) == 0:
                return None
            face = max(faces, key=lambda row: row[-1])
            aligned = recognizer.alignCrop(image, face)
            return recognizer.feature(aligned)

        feature_a, feature_b = embedding(image_a), embedding(image_b)
        if feature_a is None or feature_b is None:
            return {"available": False, "reason": "A face was not found in both images."}
        score = float(recognizer.match(feature_a, feature_b, cv2.FaceRecognizerSF_FR_COSINE))
        return {"available": True, "score": round(max(0.0, min(1.0, score)), 3), "verdict": "match" if score >= 0.363 else "review"}
    except Exception:
        # Optional model failures must never block OCR or photo-quality checks.
        return {"available": False, "reason": "The face-comparison model could not be loaded or run."}
