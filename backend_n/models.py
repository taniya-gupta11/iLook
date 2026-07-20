from pydantic import BaseModel, EmailStr
from datetime import datetime

class UserInDB(BaseModel):
    email: EmailStr
    is_active: bool = False
    created_at: datetime = datetime.utcnow()