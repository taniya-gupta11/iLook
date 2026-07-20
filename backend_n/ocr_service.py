import pytesseract
from PIL import Image
from fastapi import HTTPException

pytesseract.pytesseract.tesseract_cmd = r"C:\Program Files\Tesseract-OCR\tesseract.exe"

def extract_text_from_image(image) -> str:
    try:
        text = pytesseract.image_to_string(image)
        if not text.strip():
            raise HTTPException(status_code=400, detail="No text found in image!")
        return text.strip()
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"OCR Error: {str(e)}")