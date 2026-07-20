from fastapi import HTTPException, status
from database import users_collection

async def get_active_user(email: str):
    user = await users_collection.find_one({"email": email})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if not user.get("is_active", False):
        raise HTTPException(status_code=403, detail="Account not activated. Please contact admin.")
    return user