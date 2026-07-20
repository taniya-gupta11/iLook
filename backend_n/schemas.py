from pydantic import BaseModel
from typing import Optional, List, Dict
from datetime import datetime

class ChatRequest(BaseModel):
    message: str
    email:str
    session_id: Optional[str] = "default"
    mode: Optional[str] = "normal" 

class ChatResponse(BaseModel):
    reply: str

class SessionData(BaseModel):
    session_id: str
    resume_data: Optional[Dict] = None
    jd_data: Optional[Dict] = None
    created_at: datetime
    last_updated: datetime
    messages: List[Dict] = []

class ScreenshotRequest(BaseModel):
    session_id: str
    image_base64: str