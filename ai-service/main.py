from typing import Literal, Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile

from face_match import compare_faces
from ocr import compare_dob, compare_name, public_aadhaar, read_aadhaar
from photo_quality import inspect_photo

app = FastAPI(title="Licence Desk AI checks", version="0.1.0")
MAX_PHOTO_BYTES = 5 * 1024 * 1024
MAX_AADHAAR_BYTES = 10 * 1024 * 1024
ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/png"}


async def read_upload(upload: UploadFile, limit: int, label: str) -> bytes:
    if upload.content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(status_code=415, detail=f"{label} must be a JPG or PNG image.")
    contents = await upload.read(limit + 1)
    if len(contents) > limit:
        raise HTTPException(status_code=413, detail=f"{label} exceeds the upload limit.")
    if not contents:
        raise HTTPException(status_code=400, detail=f"{label} is empty.")
    return contents


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/analyze")
async def analyze(
    photo: UploadFile = File(...),
    aadhaar: UploadFile = File(...),
    name: str = Form(..., min_length=1, max_length=120),
    dob: str = Form(..., min_length=10, max_length=10),
    previous_photo: Optional[UploadFile] = File(None),
):
    photo_bytes = await read_upload(photo, MAX_PHOTO_BYTES, "Applicant photo")
    aadhaar_bytes = await read_upload(aadhaar, MAX_AADHAAR_BYTES, "Aadhaar document")
    previous_bytes = await read_upload(previous_photo, MAX_PHOTO_BYTES, "Previous applicant photo") if previous_photo else None

    try:
        photo_result = inspect_photo(photo_bytes)
        aadhaar_result = read_aadhaar(aadhaar_bytes)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error

    name_match = compare_name(name, aadhaar_result.name)
    dob_match = compare_dob(dob, aadhaar_result.dob)
    reasons: list[str] = []
    if photo_result.verdict == "blurry":
        reasons.append("photo_blurry")
    if name_match == "minor_mismatch":
        reasons.append("name_minor_mismatch")
    elif name_match == "mismatch":
        reasons.append("name_mismatch")
    if dob_match == "mismatch":
        reasons.append("dob_mismatch")
    if name_match == "unavailable":
        reasons.append("name_ocr_unavailable")
    if dob_match == "unavailable":
        reasons.append("dob_ocr_unavailable")

    if dob_match == "mismatch" or name_match == "mismatch":
        suggestion: Literal["approve", "return", "reject", "review"] = "reject"
    elif photo_result.verdict == "blurry" or name_match == "minor_mismatch":
        suggestion = "return"
    elif name_match == "match" and dob_match == "match" and photo_result.verdict == "clear":
        suggestion = "approve"
    else:
        suggestion = "review"

    response = {
        "photo": {
            "sharpness_score": photo_result.sharpness_score,
            "verdict": photo_result.verdict,
            "reason": photo_result.reason,
        },
        "aadhaar": public_aadhaar(aadhaar_result),
        "checks": {"name_match": name_match, "dob_match": dob_match},
        "face_match": compare_faces(photo_bytes, aadhaar_bytes),
        "suggestion": suggestion,
        "issue_codes": reasons,
    }
    if previous_bytes is not None:
        try:
            previous = inspect_photo(previous_bytes)
            response["photo_comparison"] = {
                "previous_score": previous.sharpness_score,
                "new_score": photo_result.sharpness_score,
                "verdict": "sharper" if photo_result.sharpness_score > previous.sharpness_score else "not_sharper",
            }
        except ValueError:
            response["photo_comparison"] = {"available": False, "reason": "Previous photo could not be read."}
    return response
