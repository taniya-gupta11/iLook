from fastapi import APIRouter, HTTPException, status
from database import users_collection
from models import UserInDB
from datetime import datetime

router = APIRouter(prefix="/auth", tags=["authentication"])

@router.post("/register")
async def register(email: str):
    """Register with email only. is_active = False by default."""
    existing = await users_collection.find_one({"email": email})
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    new_user = {
        "email": email,
        "is_active": False,
        "created_at": datetime.utcnow()
    }
    await users_collection.insert_one(new_user)
    return {"message": "User registered. Awaiting admin activation."}

@router.post("/check")
async def check_user(email: str):
    user = await users_collection.find_one({"email": email})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if not user.get("is_active", False):
        raise HTTPException(status_code=403, detail="Account not activated")
    return {"email": email, "is_active": True}  