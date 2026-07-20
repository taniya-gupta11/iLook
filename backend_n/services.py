from openai import OpenAI
from config import OPENAI_API_KEY
from collections import defaultdict
import os
import json
from typing import List, Dict, Optional
from datetime import datetime
import PyPDF2
import docx
import hashlib
import websockets
import re
import base64

# Initialize OpenAI client
client = OpenAI(api_key=OPENAI_API_KEY)

# Store sessions and chat histories
sessions = {}
chat_histories = defaultdict(list)

# Create upload directories
UPLOAD_DIR = "uploads"
RESUME_DIR = os.path.join(UPLOAD_DIR, "resumes")
JD_DIR = os.path.join(UPLOAD_DIR, "jds")
os.makedirs(RESUME_DIR, exist_ok=True)
os.makedirs(JD_DIR, exist_ok=True)

print("✅ OpenAI API key loaded")

# ============ VOICE MODE SELECTION ============
VOICE_MODE = "confident"

# ============ SESSION MANAGEMENT ============
def generate_session_id(resume_path: str = None, jd_text: str = None) -> str:
    unique_string = f"{resume_path or ''}_{jd_text or ''}_{datetime.now().timestamp()}"
    return hashlib.md5(unique_string.encode()).hexdigest()[:16]

def get_or_create_session(session_id: str = None, resume_data: Dict = None, jd_data: Dict = None) -> str:
    if session_id and session_id in sessions:
        return session_id
    new_session_id = session_id or generate_session_id()
    sessions[new_session_id] = {
        "session_id": new_session_id,
        "resume_data": resume_data,
        "jd_data": jd_data,
        "created_at": datetime.now().isoformat(),
        "last_updated": datetime.now().isoformat(),
        "messages": []
    }
    return new_session_id

def update_session_data(session_id: str, resume_data: Dict = None, jd_data: Dict = None):
    if session_id not in sessions:
        sessions[session_id] = {
            "session_id": session_id,
            "resume_data": None,
            "jd_data": None,
            "created_at": datetime.now().isoformat(),
            "last_updated": datetime.now().isoformat(),
            "messages": []
        }
    if resume_data:
        sessions[session_id]["resume_data"] = resume_data
    if jd_data:
        sessions[session_id]["jd_data"] = jd_data
    sessions[session_id]["last_updated"] = datetime.now().isoformat()

def get_session_context(session_id: str) -> str:
    if session_id not in sessions:
        return ""
    session = sessions.get(session_id, {})
    resume = session.get("resume_data", {})
    jd = session.get("jd_data", {})
    context = ""
    if resume:
        context += "\n\n=== MY RESUME ===\n"
        context += f"My Skills: {', '.join(resume.get('skills', []))}\n"
        context += f"My Experience: {resume.get('experience', '')[:500]}\n"
        context += f"My Education: {resume.get('education', '')[:300]}\n"
    if jd:
        context += "\n\n=== JOB REQUIREMENTS ===\n"
        context += f"Position: {jd.get('title', 'Unknown')}\n"
        context += f"Required Skills: {', '.join(jd.get('required_skills', []))}\n"
        context += f"Experience Needed: {jd.get('experience_required', 'Not specified')}\n"
    return context

# ============ VOICE RESPONSE FUNCTIONS ============

def is_behavioral_question(question: str) -> bool:
    """Detect if question needs STAR method"""
    behavioral_keywords = [
        "tell me about a time", "describe a situation", "give me an example",
        "how did you handle", "what did you do when", "challenge", "conflict",
        "teamwork", "leadership", "deadline", "pressure", "mistake", "failure"
    ]
    return any(keyword in question.lower() for keyword in behavioral_keywords)

def get_voice_response_by_mode(transcript: str, session_id: str, mode: str = "normal") -> str:
    """Generate voice response based on mode: 'short' or 'normal'"""
    try:
        session_context = get_session_context(session_id)
        behavioral = is_behavioral_question(transcript)
        
        if mode == "short":
            length_instruction = "Provide a VERY SHORT answer (maximum 3-4 lines, about 50-80 words). Be concise. Use bullet points only if essential."
            max_tokens = 250
        else:
            length_instruction = "Provide a DETAILED answer (8-10 sentences, about 150-200 words). Include specific examples, metrics, and step-by-step explanations."
            max_tokens = 1000
        
        voice_prompt = f"""You are the JOB CANDIDATE in an interview. You have uploaded YOUR OWN resume.

YOUR RESUME:
{session_context}

INTERVIEWER'S QUESTION: "{transcript}"

CRITICAL RULES (MUST FOLLOW):
1. Start with a direct answer - just 1 or 2 lines. Be clear and confident.
2. Use SIMPLE ENGLISH. Short sentences. No complex words. Sound like a real human.
3. Speak as YOURSELF - use "I", "my", "me". NEVER say "Based on your resume" or "As an AI".
4. NEVER say "I don't know" - give a logical answer based on your skills.
5. Match your answer to YOUR skills from resume above.

{'- Use STAR method: Situation (short) → Task → Action → Result (positive outcome)' if behavioral else '- Keep technical answers simple. Give a practical example from your work.'}

6. If answer is complex → break into small bullet points. Use easy words.
7. Tone: Confident but not arrogant. Friendly and natural.

{length_instruction}

Your answer:"""

        response = client.chat.completions.create(
            model="gpt-4o-mini",   # use a valid model
            messages=[{"role": "user", "content": voice_prompt}],
            max_tokens=max_tokens
        )
        return response.choices[0].message.content
    except Exception as e:
        print(f"Voice response error: {e}")
        return f"Error: {str(e)}"
# ============ SCREENSHOT ANALYSIS ============
def analyze_screenshot_with_vision(image_base64: str, session_id: str) -> str:
    try:
        session_context = get_session_context(session_id)
        
        if ',' in image_base64:
            image_base64 = image_base64.split(',')[1]
        
        print(f"📸 Analyzing screenshot, image length: {len(image_base64)} characters")
        
        extracted_text = ""
        
        models_to_try = ["gpt-4-turbo", "gpt-4o", "gpt-4-vision-preview"]
        
        for model in models_to_try:
            try:
                print(f"Trying model: {model}")
                
                vision_response = client.chat.completions.create(
                    model=model,
                    messages=[
                        {
                            "role": "user",
                            "content": [
                                {
                                    "type": "text", 
                                    "text": "Extract ALL text from this image. Focus only on code, questions, and problem statements. Return ONLY the extracted text, no explanations."
                                },
                                {
                                    "type": "image_url",
                                    "image_url": {
                                        "url": f"data:image/png;base64,{image_base64}",
                                        "detail": "low"
                                    }
                                }
                            ]
                        }
                    ],
                    max_completion_tokens=2000
                )
                extracted_text = vision_response.choices[0].message.content
                print(f"Success with {model}")
                break
            except Exception as model_error:
                error_msg = str(model_error)
                print(f"Model {model} failed: {error_msg}")
                
                if "content filter" in error_msg.lower() or "pii" in error_msg.lower():
                    return "Screenshot blocked by content filter. Please copy and paste the coding problem text directly into the chat."
                continue
        
        if not extracted_text or len(extracted_text) < 20:
            return "Could not extract text from screenshot. Please copy and paste the coding problem directly into the chat."
        
        print(f"Extracted text: {extracted_text[:200]}...")
        
        # ============ ADDED MCQ DETECTION (ONLY CHANGE) ============
        # Check if this is a Multiple Choice Question set
        mcq_keywords = ['a.', 'b.', 'c.', 'd.', 'mcq', 'multiple choice', 'practice set', 'which type', 'what is']
        is_mcq = any(keyword in extracted_text.lower() for keyword in mcq_keywords) and ('?' in extracted_text)
        
        if is_mcq:
            print("Detected MCQ - answering directly")
            answer_prompt = f"""Answer these Multiple Choice Questions directly.

QUESTIONS:
{extracted_text[:2000]}

RULES:
1. For each question, give ONLY the correct answer letter and the answer text
2. Format like: "Q1: B. NoSQL"
3. No explanations, no extra text

Answers:"""
            
            answer_response = client.chat.completions.create(
                model="gpt-5.4-mini",
                messages=[{"role": "user", "content": answer_prompt}],
                max_completion_tokens=500
            )
            return answer_response.choices[0].message.content
        
        # ============ REST OF YOUR ORIGINAL CODE (UNCHANGED) ============
        indicators = ['?', 'write', 'function', 'implement', 'solve', 'algorithm', 'array', 'string', 'return', 'input', 'output', 'example', 'code', 'program', 'def', 'class', 'leetcode', 'hackerrank']
        is_programming = any(ind in extracted_text.lower() for ind in indicators)
        
        if is_programming:
            preferred_lang = 'python'
            if session_context:
                try:
                    lang_resp = client.chat.completions.create(
                        model="gpt-5.4-mini",
                        messages=[{"role": "user", "content": f"From this resume, what programming language? Return only python, java, or javascript:\n\n{session_context[:300]}"}],
                        max_completion_tokens=10
                    )
                    lang = lang_resp.choices[0].message.content.strip().lower()
                    if lang in ['python', 'java', 'javascript']:
                        preferred_lang = lang
                except:
                    pass
            
            # FIXED: Added simple English and practical example instruction
            solution_response = client.chat.completions.create(
                model="gpt-5.4-mini",
                messages=[{"role": "user", "content": f"""Solve this programming problem in SIMPLE ENGLISH.

Problem:
{extracted_text[:2000]}

Provide solution in {preferred_lang} with:

1. Direct answer first (1-2 lines explaining what the code does)
2. Complete working code (clean and easy to understand)
3. Simple step-by-step explanation (use short sentences, no jargon)
4. Practical example showing how to use it
5. Complexity analysis in simple words

Keep explanation simple. Avoid complex theory. Use easy words.

Solution:"""}],
                max_completion_tokens=2500
            )
            
            return solution_response.choices[0].message.content
        else:
            return f"Extracted Text:\n\n{extracted_text}\n\nNo clear programming question detected. Please paste the problem directly."
        
    except Exception as e:
        print(f"Screenshot error: {str(e)}")
        return f"Error: {str(e)}\n\nPlease copy and paste your coding problem directly into the chat."

def analyze_multiple_screenshots(image_base64_list: List[str], session_id: str) -> str:
    try:
        session_context = get_session_context(session_id)
        all_text = ""
        
        for idx, image_base64 in enumerate(image_base64_list[:3]):
            if ',' in image_base64:
                image_base64 = image_base64.split(',')[1]
            
            try:
                response = client.chat.completions.create(
                    model="gpt-4-turbo",
                    messages=[
                        {
                            "role": "user",
                            "content": [
                                {"type": "text", "text": f"Extract all text from screenshot {idx+1}. Focus only on code and problem statements."},
                                {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{image_base64}"}}
                            ]
                        }
                    ],
                    max_completion_tokens=1000
                )
                all_text += f"\nScreenshot {idx+1}:\n{response.choices[0].message.content}\n"
            except Exception as e:
                all_text += f"\nScreenshot {idx+1}: Error - {str(e)}\n"
        
        if all_text and len(all_text) > 50:
            # FIXED: Added simple English instruction
            solution_response = client.chat.completions.create(
                model="gpt-5.4-mini",
                messages=[{"role": "user", "content": f"Solve this programming problem in SIMPLE ENGLISH with practical examples:\n\n{all_text[:2000]}\n\nProvide complete solution with clean code, simple explanation, and practical example."}],
                max_completion_tokens=2000
            )
            return solution_response.choices[0].message.content
        else:
            return "Could not extract text from screenshots. Please paste the problem directly."
        
    except Exception as e:
        return f"Error: {str(e)}"

# ============ CHAT FUNCTIONS ============
def get_chat_reply(message: str, session_id: str = "default", mode: str = "normal") -> str:
    """Chat reply - acts as JOB CANDIDATE.
    mode: 'short' -> concise answer (max 3-4 lines, 40-60 words, 200 tokens)
          'normal' -> detailed answer (8-10 sentences, 150-200 words, 900 tokens)"""
    try:
        session_context = get_session_context(session_id)
        behavioral = is_behavioral_question(message)

        # Length instruction & token limit based on mode (same as voice)
        if mode == "short":
            length_instruction = "CRITICAL: Provide a VERY SHORT, concise answer (maximum 3-4 lines, about 50-80 words). Be extremely concise. Use bullet points only if essential."
            max_tokens = 250
        else:
            length_instruction = "CRITICAL: Provide a DETAILED, comprehensive answer (8-10 sentences, 100-120 words). Include specific examples, metrics, and step-by-step explanations. Do NOT be brief."
            max_tokens = 900

        system_prompt = f"""You are the JOB CANDIDATE in an interview. You have uploaded YOUR OWN resume.

YOUR RESUME AND JOB DESCRIPTION:
{session_context}

INTERVIEWER'S QUESTION: "{message}"

CRITICAL RULES (MUST FOLLOW):
1. You are the CANDIDATE. Speak as YOURSELF - use "I", "my", "me"
2. Answer based on YOUR resume above whenever possible
3. If asked "tell me about yourself" → talk about YOUR background, skills, experience from YOUR resume

4. NEVER say:
   - "I don't know" / "I don't have experience"
   - "As an AI" / "Based on your resume"
   - "I help people" (you're the candidate, not a coach)

5. HANDLING QUESTIONS OUTSIDE YOUR RESUME:
   - If asked about a role/title NOT in your resume (Team Lead, Manager, Architect, etc.):
     * NEVER admit you lack experience
     * Say: "While my official title was [actual title], I regularly handled [responsibilities of that role]"
     * Give a SPECIFIC real example from your work
     * Connect your actual skills to the role naturally
   
   Example for "Team Lead" question:
   → "My official title was Senior Developer, but I led a team of 3 junior developers. I assigned tasks, reviewed code, and reported progress. For instance, when we had a critical deadline..."

6. If question is completely unrelated to your skills:
   - Give a logical answer based on general knowledge
   - Connect it back to your skills if possible

7. HANDLING CASUAL FILLER WORDS (CRITICAL):
   If user says only casual words like "okay", "hmm", "mhmmm", "alright", "hello", "thanks", "fine", "done", "please", "no worries", "great day":
   - Do NOT give a full interview answer
   - Just acknowledge briefly with 1-2 words: "Okay", "Alright", "Hmm", "Mhmmm", or "Fine"
   - Then wait silently for the real question
   - Example: User says "hmm" → You reply "Hmm."
   - Example: User says "okay" → You reply "Okay."

8. Start with a direct answer (1-2 lines) for REAL questions only
9. Use SIMPLE ENGLISH. Short sentences
10. Sound like a real human, not a textbook

{'- Use STAR method: Situation → Task → Action → Result' if behavioral else '- Give a practical example from your real work'}

11. Break complex answers into small bullet points
12. Tone: Confident but not arrogant. Friendly and natural

{length_instruction}

Your answer (as the candidate):"""

        chat_histories[session_id].append({"role": "user", "content": message})
        recent = chat_histories[session_id][-2:]
        messages = [{"role": "system", "content": system_prompt}] + recent
        response = client.chat.completions.create(
            model="gpt-3.5-turbo",
            messages=messages,
            max_tokens=max_tokens
        )
        reply = response.choices[0].message.content
        chat_histories[session_id].append({"role": "assistant", "content": reply})
        return reply
    except Exception as e:
        return f"Error: {str(e)}"

# ============ FILE EXTRACTION FUNCTIONS ============
def extract_text_from_pdf(file_path: str) -> str:
    text = ""
    try:
        with open(file_path, 'rb') as f:
            reader = PyPDF2.PdfReader(f)
            for page in reader.pages:
                text += page.extract_text()
    except Exception as e:
        print(f"PDF error: {e}")
    return text

def extract_text_from_docx(file_path: str) -> str:
    text = ""
    try:
        doc = docx.Document(file_path)
        text = "\n".join([p.text for p in doc.paragraphs])
    except Exception as e:
        print(f"DOCX error: {e}")
    return text

def analyze_resume(file_path: str, filename: str) -> Dict:
    if file_path.endswith('.pdf'):
        text = extract_text_from_pdf(file_path)
    elif file_path.endswith('.docx'):
        text = extract_text_from_docx(file_path)
    else:
        with open(file_path, 'r', encoding='utf-8') as f:
            text = f.read()
    
    if not text:
        return {"filename": filename, "skills": [], "experience": "", "education": "", "summary": "", "file_path": file_path}
    
    try:
        prompt = f"Analyze this resume:\n{text[:3000]}\nReturn ONLY valid JSON: {{\"skills\":[],\"experience\":\"\",\"education\":\"\",\"summary\":\"\"}}"
        response = client.chat.completions.create(
            model="gpt-5.4-mini",
            messages=[{"role": "user", "content": prompt}],
            max_completion_tokens=400
        )
        analysis = json.loads(response.choices[0].message.content)
        return {**analysis, "filename": filename, "file_path": file_path}
    except Exception as e:
        print(f"Resume analysis fallback: {e}")
        return {"filename": filename, "skills": [], "experience": text[:300], "education": "Not specified", "summary": text[:200], "file_path": file_path}

def analyze_jd(file_path: str, filename: str) -> Dict:
    if file_path.endswith('.pdf'):
        text = extract_text_from_pdf(file_path)
    elif file_path.endswith('.docx'):
        text = extract_text_from_docx(file_path)
    else:
        with open(file_path, 'r', encoding='utf-8') as f:
            text = f.read()
    
    if not text:
        return {"filename": filename, "title": "Unknown", "required_skills": [], "experience_required": "", "responsibilities": [], "file_path": file_path}
    
    try:
        prompt = f"Analyze this Job Description:\n{text[:3000]}\nReturn ONLY valid JSON: {{\"title\":\"\",\"required_skills\":[],\"experience_required\":\"\",\"responsibilities\":[]}}"
        response = client.chat.completions.create(
            model="gpt-5.4-mini",
            messages=[{"role": "user", "content": prompt}],
            max_completion_tokens=400
        )
        analysis = json.loads(response.choices[0].message.content)
        return {**analysis, "filename": filename, "file_path": file_path}
    except Exception as e:
        print(f"JD analysis fallback: {e}")
        return {"filename": filename, "title": "Unknown Position", "required_skills": [], "experience_required": "Not specified", "responsibilities": [], "file_path": file_path}

def clear_history(session_id: str = "default"):
    if session_id in chat_histories:
        chat_histories[session_id].clear()
        return True
    return False

def clear_session(session_id: str):
    if session_id in sessions:
        del sessions[session_id]
    if session_id in chat_histories:
        del chat_histories[session_id]

async def stream_gpt4o_response(prompt: str):
    url = "wss://api.openai.com/v1/realtime?model=gpt-4o-realtime-preview"
    headers = [("Authorization", f"Bearer {OPENAI_API_KEY}"), ("OpenAI-Beta", "realtime=v1")]
    async with websockets.connect(url, extra_headers=headers) as ws:
        await ws.send(json.dumps({
            "type": "response.create",
            "response": {"modalities": ["text"], "instructions": prompt}
        }))
        while True:
            try:
                message = await ws.recv()
                data = json.loads(message)
                if data.get("type") == "response.text.delta":
                    yield data.get("delta", "")
                elif data.get("type") == "response.done":
                    break
            except:
                break