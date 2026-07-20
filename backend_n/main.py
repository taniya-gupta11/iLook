from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from routes import router
from auth_routes import router as auth_router
from fastapi.staticfiles import StaticFiles

app = FastAPI()
app.mount("/uploads", StaticFiles(directory="uploads"), name="uploads")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)
app.include_router(auth_router) 

@app.get("/")
def root():
    return {"status": "running"}