from openai import OpenAI
from gtts import gTTS
from config import OPENAI_API_KEY
from fastapi import HTTPException
import os

client = OpenAI(api_key=OPENAI_API_KEY)

def transcribe_audio(file_path: str) -> str:
    try:
        file_size = os.path.getsize(file_path)
        max_size = 25 * 1024 * 1024
        if file_size > max_size:
            raise HTTPException(status_code=400, detail="Audio too large! Max 25MB allowed.")

        with open(file_path, "rb") as audio_file:
            transcription = client.audio.transcriptions.create(
                model="whisper-1",  # OpenAI Whisper
                file=audio_file,
            )
        return transcription.text
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Audio Error: {str(e)}")

def text_to_speech(text: str, output_path: str = "reply.mp3", lang: str = "en") -> str:
    try:
        tts = gTTS(text=text, lang=lang)
        tts.save(output_path)
        return output_path
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"TTS Error: {str(e)}")