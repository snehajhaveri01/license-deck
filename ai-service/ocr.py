import re
import shutil
from dataclasses import asdict, dataclass
from typing import Optional

import cv2
import numpy as np
import pytesseract


@dataclass(frozen=True)
class AadhaarRead:
    name: Optional[str]
    dob: Optional[str]
    number_last4: Optional[str]
    confidence: float


def _normalise_name(value: str) -> str:
    return " ".join(re.findall(r"[a-z]+", value.casefold()))


def _find_field(lines: list[str], labels: str) -> Optional[str]:
    pattern = re.compile(rf"^(?:{labels})\s*[:\-]?\s*(.+)$", re.IGNORECASE)
    empty_pattern = re.compile(rf"^(?:{labels})\s*[:\-]?\s*$", re.IGNORECASE)
    for index, line in enumerate(lines):
        match = pattern.match(line.strip())
        if match:
            value = match.group(1).strip(" :-")
            if value:
                return value
        if empty_pattern.match(line.strip()) and index + 1 < len(lines):
            following = lines[index + 1].strip()
            if following and not re.match(r"^(date of birth|dob|birth|name|masked demo number)", following, re.IGNORECASE):
                return following
    return None


def read_aadhaar(contents: bytes) -> AadhaarRead:
    if not shutil.which("tesseract"):
        return AadhaarRead(None, None, None, 0.0)

    image = cv2.imdecode(np.frombuffer(contents, dtype=np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError("The Aadhaar document is not a readable image.")
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    gray = cv2.resize(gray, None, fx=1.5, fy=1.5, interpolation=cv2.INTER_CUBIC)
    try:
        text = pytesseract.image_to_string(gray, config="--psm 6")
    except pytesseract.TesseractError:
        return AadhaarRead(None, None, None, 0.0)
    lines = [line.strip() for line in text.splitlines() if line.strip()]

    # The generated demo cards carry explicit English labels to make OCR stable.
    name = _find_field(lines, r"name|नाम")
    dob_line = _find_field(lines, r"date\s+of\s+birth|dob|birth")
    if not dob_line:
        dob_line = next((line for line in lines if re.search(r"\b\d{1,2}[-/]\d{1,2}[-/]\d{4}\b|\b\d{4}-\d{2}-\d{2}\b", line)), None)
    dob = None
    if dob_line:
        match = re.search(r"\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})\b|\b(\d{1,2})[-/](\d{1,2})[-/](\d{4})\b", dob_line)
        if match:
            if match.group(1):
                year, month, day = match.group(1), match.group(2), match.group(3)
            else:
                day, month, year = match.group(4), match.group(5), match.group(6)
            dob = f"{int(year):04d}-{int(month):02d}-{int(day):02d}"

    # Return only the last four digits, even if OCR sees an unmasked synthetic value.
    number_last4 = None
    for index, line in enumerate(lines):
        if re.search(r"aadhaar|uid|number", line, re.IGNORECASE):
            nearby = " ".join(lines[index:index + 3])
            masked_match = re.findall(r"(?<!\d)(\d{4})(?!\d)", nearby)
            if masked_match:
                number_last4 = masked_match[-1]
                break
    digit_groups = re.findall(r"(?<!\d)(?:\d[ -]?){12}(?!\d)", text) if not number_last4 else []
    if digit_groups:
        digits = re.sub(r"\D", "", digit_groups[0])
        if len(digits) == 12:
            number_last4 = digits[-4:]

    try:
        data = pytesseract.image_to_data(gray, output_type=pytesseract.Output.DICT, config="--psm 6")
        values = [float(value) for value in data.get("conf", []) if str(value).replace(".", "", 1).isdigit() and float(value) >= 0]
        confidence = round((sum(values) / len(values)) / 100, 2) if values else 0.0
    except (ValueError, pytesseract.TesseractError):
        confidence = 0.0
    # Keep OCR confidence bounded and lower it if neither identity field was read.
    if not name and not dob:
        confidence = min(confidence, 0.2)
    return AadhaarRead(name, dob, number_last4, confidence)


def compare_name(form_name: str, document_name: Optional[str]) -> str:
    if not document_name:
        return "unavailable"
    form = _normalise_name(form_name)
    document = _normalise_name(document_name)
    if form == document:
        return "match"
    form_tokens, document_tokens = set(form.split()), set(document.split())
    if form_tokens and form_tokens.issubset(document_tokens):
        return "minor_mismatch"
    if document_tokens and document_tokens.issubset(form_tokens):
        return "minor_mismatch"
    overlap = len(form_tokens & document_tokens) / max(1, len(form_tokens | document_tokens))
    return "minor_mismatch" if overlap >= 0.5 else "mismatch"


def compare_dob(form_dob: str, document_dob: Optional[str]) -> str:
    if not document_dob:
        return "unavailable"
    return "match" if form_dob == document_dob else "mismatch"


def public_aadhaar(read: AadhaarRead) -> dict:
    return asdict(read)
