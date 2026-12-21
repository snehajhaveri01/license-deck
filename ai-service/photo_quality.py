from dataclasses import dataclass

import cv2
import numpy as np


@dataclass(frozen=True)
class PhotoQuality:
    sharpness_score: float
    verdict: str
    reason: str
    raw_variance: float


def inspect_photo(contents: bytes) -> PhotoQuality:
    image = cv2.imdecode(np.frombuffer(contents, dtype=np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError("The applicant photo is not a readable image.")

    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    raw_variance = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    # A capped 0–100 display score keeps the raw Laplacian scale out of the UI.
    score = round(min(100.0, raw_variance / 4.0), 1)
    verdict = "clear" if score >= 20 else "blurry"
    reason = (
        "The image has enough edge detail for a clear photo."
        if verdict == "clear"
        else "The image has little edge detail; check focus and lighting."
    )
    return PhotoQuality(score, verdict, reason, raw_variance)
