from fastapi import APIRouter, UploadFile, File, HTTPException, Form, WebSocket, WebSocketDisconnect
from fastapi.responses import StreamingResponse
from schemas import ChatRequest, ChatResponse
from services import *
import json
import asyncio
from deepgram import DeepgramClient, LiveOptions, LiveTranscriptionEvents
from config import DEEPGRAM_API_KEY, OPENAI_API_KEY
import uuid
import shutil
import os
import base64
import openai
from auth_middleware import get_active_user

router = APIRouter()

# ============ RESUME ENDPOINT ============
@router.post("/upload-resume")
async def upload_resume(file: UploadFile = File(...), email: str = Form(...)):
    await get_active_user(email)
    if email not in sessions:
        get_or_create_session(email)
    file_ext = os.path.splitext(file.filename)[1].lower()
    saved_filename = f"{email.replace('@', '_')}_resume{file_ext}"
    file_path = os.path.join(RESUME_DIR, saved_filename)
    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)
    resume_analysis = analyze_resume(file_path, file.filename)
    update_session_data(email, resume_data=resume_analysis)
    return {
        "success": True,
        "session_id": email,
        "message": "Resume analyzed successfully",
        "data": resume_analysis,
    }

# ============ JD ENDPOINTS ============
@router.post("/upload-jd")
async def upload_jd(file: UploadFile = File(...), email: str = Form(...)):
    await get_active_user(email)
    if email not in sessions:
        get_or_create_session(email)
    file_ext = os.path.splitext(file.filename)[1].lower()
    saved_filename = f"{email.replace('@', '_')}_jd{file_ext}"
    file_path = os.path.join(JD_DIR, saved_filename)
    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)
    jd_analysis = analyze_jd(file_path, file.filename)
    update_session_data(email, jd_data=jd_analysis)
    return {
        "success": True,
        "session_id": email,
        "message": "JD analyzed successfully",
        "data": jd_analysis,
    }

@router.post("/analyze-jd-text")
async def analyze_jd_text(jd_text: str, email: str = Form(...)):
    await get_active_user(email)
    if email not in sessions:
        get_or_create_session(email)
    temp_file = os.path.join(JD_DIR, f"{email.replace('@', '_')}_temp.txt")
    with open(temp_file, 'w', encoding='utf-8') as f:
        f.write(jd_text)
    jd_analysis = analyze_jd(temp_file, "pasted_jd.txt")
    update_session_data(email, jd_data=jd_analysis)
    if os.path.exists(temp_file):
        os.remove(temp_file)
    return {
        "success": True,
        "session_id": email,
        "data": jd_analysis
    }

# ============ CHAT ENDPOINTS ============
@router.post("/chat", response_model=ChatResponse)
async def chat(request: ChatRequest):
    email = request.email
    await get_active_user(email)
    if email not in sessions:
        get_or_create_session(email)
    # No mode – always use short/concise answer
    reply = get_chat_reply(request.message, email,mode=request.mode)
    return ChatResponse(reply=reply)

@router.post("/chat-stream")
async def chat_stream(request: ChatRequest):
    email = request.email
    await get_active_user(email)
    if email not in sessions:
        get_or_create_session(email)
    # Keep streaming endpoint (uses the same non‑mode function)
    return StreamingResponse(
        get_chat_reply_stream(request.message, email),
        media_type="text/event-stream"
    )

# ============ SCREENSHOT ENDPOINT ============
@router.post("/screenshot-chat")
async def screenshot_chat(file: UploadFile = File(...), email: str = Form(...)):
    await get_active_user(email)
    if email not in sessions:
        get_or_create_session(email)
    contents = await file.read()
    image_base64 = base64.b64encode(contents).decode('utf-8')
    ai_reply = analyze_screenshot_with_vision(image_base64, email)
    chat_histories[email].append({"role": "user", "content": "[User shared a screenshot for analysis]"})
    chat_histories[email].append({"role": "assistant", "content": ai_reply})
    return {
        "success": True,
        "session_id": email,
        "ai_reply": ai_reply,
        "image_analyzed": True
    }

# ============ MATCH ANALYSIS ============
@router.post("/analyze-match")
async def analyze_match(email: str = Form(...)):
    await get_active_user(email)
    if email not in sessions:
        raise HTTPException(status_code=404, detail="Session not found")
    session = sessions[email]
    resume = session.get("resume_data")
    jd = session.get("jd_data")
    if not resume:
        raise HTTPException(status_code=400, detail="No resume found in session")
    if not jd:
        raise HTTPException(status_code=400, detail="No JD found in session")
    prompt = f"""Based on the resume and job description, provide a match analysis:

Resume Skills: {', '.join(resume.get('skills', []))}
Resume Experience: {resume.get('experience', '')[:300]}

JD Title: {jd.get('title', 'Unknown')}
JD Required Skills: {', '.join(jd.get('required_skills', []))}
JD Experience Required: {jd.get('experience_required', 'Not specified')}

Provide:
1. Match percentage (0-100)
2. Top 5 matching skills
3. Top 5 missing skills
4. Specific recommendations to improve

Keep response concise and actionable."""
    reply = get_chat_reply(prompt, email)
    return {
        "session_id": email,
        "match_analysis": reply
    }

# ============ CHAT HISTORY ============
@router.get("/chat-history/{email}")
async def get_chat_history(email: str):
    await get_active_user(email)
    if email not in chat_histories:
        return {"messages": []}
    return {"messages": chat_histories[email]}

@router.post("/clear-history")
async def clear_chat_history(email: str = Form(...)):
    await get_active_user(email)
    if email in chat_histories:
        chat_histories[email] = []
    return {"message": f"History cleared for session: {email}"}

# ============ GPT RESPONSE HELPER ============
async def get_gpt_response(prompt: str):
    try:
        client = openai.AsyncOpenAI(api_key=OPENAI_API_KEY)
        response = await client.chat.completions.create(
            model="gpt-3.5-turbo",
            messages=[{"role": "user", "content": prompt}],
            max_tokens=500
        )
        return response.choices[0].message.content
    except Exception as e:
        print(f"GPT error: {e}")
        return f"Error: {str(e)}"

# ============ VOICE WEBSOCKET (both endpoints now identical) ============
# Shared function for voice response (short, concise)
async def process_voice_response(transcript: str, user_email: str, ws, mode: str):
    try:
        # Call a unified function that accepts mode
        full_response = get_voice_response_by_mode(transcript, user_email, mode)
        chunk_size = 150
        for i in range(0, len(full_response), chunk_size):
            chunk = full_response[i:i+chunk_size]
            await ws.send_text(json.dumps({"type": "answer_token", "token": chunk}))
            await asyncio.sleep(0.03)
        await ws.send_text(json.dumps({"type": "answer_end"}))
    except Exception as e:
        await ws.send_text(json.dumps({"type": "error", "message": str(e)}))


@router.websocket("/ws/voice")
async def voice_websocket(websocket: WebSocket):
    await websocket.accept()
    email = None
    mode = "normal"
    try:
        init_msg = await websocket.receive_text()
        data = json.loads(init_msg)
        email = data.get("email")
        mode = data.get("mode", "normal")
        print(f"🔊 Voice mode: {mode}")
        await get_active_user(email)
    except Exception as e:
        await websocket.close(code=1008, reason=str(e))
        return

    # Deepgram setup (same as before)
    try:
        deepgram = DeepgramClient(api_key=DEEPGRAM_API_KEY)
        dg_connection = deepgram.listen.live.v("1")
        options = LiveOptions(
            model="nova-2",
            language="en-US",
            encoding="linear16",
            sample_rate=16000,
            channels=1,
            smart_format=True,
            interim_results=True,
            utterance_end_ms=3000,
            vad_events=True,
        )
        dg_connection.start(options)
        print("Deepgram connection established")
    except Exception as e:
        print(f"Deepgram error: {e}")
        await websocket.close(code=1011, reason="Deepgram connection failed")
        return

    current_transcription = ""
    loop = asyncio.get_event_loop()

    def on_message(self, result, **kwargs):
        nonlocal current_transcription
        try:
            transcript = result.channel.alternatives[0].transcript
            if transcript and transcript.strip() and result.is_final:
                current_transcription = transcript
                asyncio.run_coroutine_threadsafe(
                    websocket.send_text(json.dumps({"type": "transcription", "text": transcript})),
                    loop
                )
        except Exception as e:
            print(f"on_message error: {e}")

    def on_utterance_end(self, *args, **kwargs):
        nonlocal current_transcription
        try:
            if current_transcription and current_transcription.strip():
                asyncio.run_coroutine_threadsafe(
                    process_voice_response(current_transcription, email, websocket,mode),
                    loop
                )
                current_transcription = ""
        except Exception as e:
            print(f"on_utterance_end error: {e}")

    dg_connection.on(LiveTranscriptionEvents.Transcript, on_message)
    dg_connection.on(LiveTranscriptionEvents.UtteranceEnd, on_utterance_end)

    audio_chunks = 0
    try:
        while True:
            audio_bytes = await websocket.receive_bytes()
            audio_chunks += 1
            if audio_chunks % 50 == 0:
                print(f"Received {audio_chunks} audio chunks, size: {len(audio_bytes)} bytes")
            dg_connection.send(audio_bytes)
    except WebSocketDisconnect:
        print("WebSocket disconnected")
    except Exception as e:
        print(f"WebSocket error: {e}")
    finally:
        dg_connection.finish()
        print("Deepgram connection closed")

# /ws/voice-stream – identical to /ws/voice (kept for compatibility)
@router.websocket("/ws/voice-stream")
async def voice_stream_websocket(websocket: WebSocket):
    # Same as above – reuse the same logic
    await websocket.accept()
    email = None
    try:
        init_msg = await websocket.receive_text()
        data = json.loads(init_msg)
        email = data.get("email")
        if not email:
            raise ValueError("Missing email")
        await get_active_user(email)
    except Exception as e:
        await websocket.close(code=1008, reason=f"Auth error: {str(e)}")
        return

    try:
        deepgram = DeepgramClient(api_key=DEEPGRAM_API_KEY)
        dg_connection = deepgram.listen.live.v("1")
        options = LiveOptions(
            model="nova-2",
            language="en-US",
            encoding="linear16",
            sample_rate=16000,
            channels=1,
            smart_format=True,
            interim_results=True,
            utterance_end_ms=1000,
            vad_events=True,
        )
        dg_connection.start(options)
        print("Deepgram connection established (stream endpoint)")
    except Exception as e:
        print(f"Deepgram error: {e}")
        await websocket.close(code=1011, reason="Deepgram connection failed")
        return

    current_transcription = ""
    loop = asyncio.get_event_loop()

    def on_message(self, result, **kwargs):
        nonlocal current_transcription
        try:
            transcript = result.channel.alternatives[0].transcript
            if transcript and transcript.strip() and result.is_final:
                current_transcription = transcript
                asyncio.run_coroutine_threadsafe(
                    websocket.send_text(json.dumps({"type": "transcription", "text": transcript})),
                    loop
                )
        except Exception as e:
            print(f"on_message error: {e}")

    def on_utterance_end(self, *args, **kwargs):
        nonlocal current_transcription
        try:
            if current_transcription and current_transcription.strip():
                asyncio.run_coroutine_threadsafe(
                    process_voice_response(current_transcription, email, websocket),
                    loop
                )
                current_transcription = ""
        except Exception as e:
            print(f"on_utterance_end error: {e}")

    dg_connection.on(LiveTranscriptionEvents.Transcript, on_message)
    dg_connection.on(LiveTranscriptionEvents.UtteranceEnd, on_utterance_end)

    audio_chunks = 0
    try:
        while True:
            audio_bytes = await websocket.receive_bytes()
            audio_chunks += 1
            if audio_chunks % 50 == 0:
                print(f"Received {audio_chunks} audio chunks, size: {len(audio_bytes)} bytes")
            dg_connection.send(audio_bytes)
    except WebSocketDisconnect:
        print("WebSocket disconnected")
    except Exception as e:
        print(f"WebSocket error: {e}")
    finally:
        dg_connection.finish()
        print("Deepgram connection closed")