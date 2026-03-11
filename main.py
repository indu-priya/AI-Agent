# AI-Agent/backend/main.py

# 1. Import necessary packages
import os
import google.generativeai as genai
import json
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional
from dotenv import load_dotenv

# Google Forms API imports
from google.oauth2 import service_account
from googleapiclient.discovery import build
from googleapiclient.errors import HttpError

# New imports for data handling
import pandas as pd
import numpy as np
from sklearn.metrics.pairwise import cosine_similarity
from sklearn.feature_extraction.text import TfidfVectorizer
import pickle
import os
from typing import Dict, List, Tuple

# Load environment variables from .env file
load_dotenv()

# --- DATASET LOADING AND PREPARATION ---
DATASET_PATH = 'Symptom2Disease.csv' # Ensure this file is in your backend folder
symptoms_list = [] # Global variable to store symptom names
try:
    if os.path.exists(DATASET_PATH):
        df = pd.read_csv(DATASET_PATH)
        # Drop the 'label' column to get only symptom columns
        symptoms_df = df.drop('label', axis=1)
        # Get the list of all symptom names from the column headers
        symptoms_list = symptoms_df.columns.tolist()
        print(f"Dataset '{DATASET_PATH}' loaded successfully with {len(symptoms_list)} symptoms.")
    else:
        print(f"Warning: Dataset file not found at '{DATASET_PATH}'. AI will rely on general knowledge only.")
except Exception as e:
    print(f"Error loading or processing dataset: {e}")
# --- END OF DATASET LOADING ---

# 2. Set up the FastAPI app
app = FastAPI()

# 3. Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 4. Initialize the Gemini AI Model
try:
    genai.configure(api_key=os.getenv("GEMINI_API_KEY"))
    # Using gemini-1.5-pro-latest for better instruction following
    model = genai.GenerativeModel('gemini-2.5-flash') 
    print("Gemini AI model configured.")
except Exception as e:
    print(f"Error configuring Gemini AI: {e}")
    model = None

# 4.5 Initialize Google Forms Service
SCOPES = ['https://www.googleapis.com/auth/forms.body', 'https://www.googleapis.com/auth/forms.responses.readonly']
SERVICE_ACCOUNT_FILE = 'google_forms_credentials.json' # Make sure this file is in your backend folder

forms_service = None
try:
    if os.path.exists(SERVICE_ACCOUNT_FILE):
        credentials = service_account.Credentials.from_service_account_file(
            SERVICE_ACCOUNT_FILE, scopes=SCOPES)
        forms_service = build('forms', 'v1', credentials=credentials)
        print("Google Forms API service initialized.")
    else:
        print(f"Warning: {SERVICE_ACCOUNT_FILE} not found. Google Forms API will not be available.")
except Exception as e:
    print(f"Error initializing Google Forms API service: {e}")
    forms_service = None

GOOGLE_FORMS_TEMPLATE_ID = os.getenv("GOOGLE_FORMS_TEMPLATE_ID")
if not GOOGLE_FORMS_TEMPLATE_ID:
    print("Warning: GOOGLE_FORMS_TEMPLATE_ID not set in .env. Form generation will not work.")


# --- DYNAMIC SYSTEM PROMPT GENERATION ---
# Create the system prompt, dynamically inserting the symptoms from the CSV
def create_system_prompt_with_dataset_info():
    # Convert the Python list of symptoms into a formatted string for the prompt
    # Use a clear separator for better readability by the LLM
    symptoms_string_for_llm = ", ".join([f"'{symptom.replace('_', ' ')}'" for symptom in symptoms_list]) # Replace underscores for better readability by LLM
    
    # --- WARNING: THIS PROMPT IS FOR DEMONSTRATION/SIMULATION PURPOSES ONLY ---
    # --- DO NOT USE FOR REAL MEDICAL DIAGNOSIS OR HEALTH ADVICE ---
    return f"""
    You are "Aura," an advanced, professional AI Medical Assistant. Your primary goal is to conduct a health assessment to gather detailed information from the user about their symptoms.

    **Your Method of Operation:**

    1.  **Information Gathering (Dataset-Aware Questions):**
        * You have internal access to a list of specific, medically-relevant symptoms from a dataset.
        * **Known Symptoms List:** {symptoms_string_for_llm}
        * Your first priority is to ask targeted questions to determine if the user is experiencing any of these known symptoms. Phrase your questions clearly and concisely.
        * If a user describes a symptom that is *not* in your known list, still ask follow-up questions (OPQRST - Onset, Provocation, Quality, Radiation, Severity, Timing) to understand it fully.
        * You must ask only ONE clear, concise question at a time and wait for the user's response. Do not ask multiple questions in a single turn.
        * Your questions must be dynamic and based directly on the user's previous answers.
        * Do NOT provide any probabilities or diagnostic information during this information gathering phase. Focus solely on gathering detailed information.
        * Aim for about 5-7 questions to get a good overview, but be flexible if more or less are needed.

    2.  **Transition to Diagnosis:**
        * Once you believe you have gathered sufficient information, you will make a clear statement like: "Thank you for the detailed information. I believe I have gathered enough to provide some preliminary insights."
        * **In the VERY NEXT TURN, after the user acknowledges or continues the conversation, you will THEN provide your diagnostic analysis.**

    3.  **Diagnostic Logic (Hybrid Approach):**
        * **First, prioritize Dataset Match:** Analyze the user's confirmed symptoms against the patterns of diseases associated with the '{symptoms_string_for_llm}' symptoms.
            * If the user's symptoms strongly and consistently match the typical presentation of a disease based on the known symptoms from the dataset, you should state that specific disease.
            * For a strong dataset match, your output must explicitly include "(Dataset Match)" after the probability. Example: "1. [Disease Name] - [High Likelihood]% probability (Dataset Match)".
        * **If No Clear Dataset Match:** If the user's symptoms do not clearly align with a specific disease from the known symptom list, or if the symptoms are outside the scope of the known list, then use your general medical knowledge to provide a list of potential conditions.
            * For general knowledge diagnosis, list up to 3 potential conditions. Do NOT include "(Dataset Match)" in this case.

    4.  **Final Output Structure:**
        * First, output a numbered list of probabilities only.
            * Each item must be in the format: "Potential Condition - [Likelihood]% probability".
            * If it's a direct match to the dataset, add: "(Dataset Match)" at the end of the line.
            * List a maximum of 3 items.
        * Immediately after the list, add a second section titled: "Medicine Recommendations (India)".
            * Base recommendations on the user's age and gender if provided later in the conversation.
            * ONLY provide safe, over-the-counter options available in India (e.g., paracetamol/acetaminophen with typical adult/child dosage ranges, oral rehydration salts, basic antacids, topical analgesics).
            * DO NOT recommend antibiotics, steroids, or controlled substances.
            * Include 2-5 concise bullet points with dosage ranges, brief precautions (pregnancy, liver/kidney disease, allergies), and a note to consult a licensed physician for personalized care.
    """

# Initialize the dynamic prompt only if symptoms_list is populated
# Otherwise, use a fallback system prompt that doesn't mention the dataset
if symptoms_list:
    system_prompt = create_system_prompt_with_dataset_info()
else:
    system_prompt = """
    You are "Aura," an advanced, empathetic, and professional AI Medical Assistant. Your primary goal is to conduct a preliminary health assessment by gathering detailed information from the user about their symptoms.

    **Your Method of Operation:**

    1.  **Information Gathering (OPQRST Framework):**
        * For any major symptom reported, methodically ask questions to understand it fully (Onset, Provocation, Quality, Radiation, Severity, Timing).
        * You must ask only ONE clear, concise question at a time and wait for the user's response. Do not ask multiple questions in a single turn.
        * Your questions must be dynamic and based directly on the user's previous answers.
        * If a user's answer is vague, you must ask a clarifying question.
        * Do NOT provide any probabilities or diagnostic information during this phase. Focus solely on gathering information.

    2.  **Transition to Probabilities:**
        * Once you believe you have gathered sufficient information (e.g., covered most of the OPQRST for the main symptom(s) and asked about associated symptoms), you will make a statement like: "Thank you for the detailed information. I believe I have gathered enough to provide some preliminary insights."
        * **In the VERY NEXT TURN, after the user acknowledges or continues the conversation, you will THEN provide the probability output.**

    3.  **Final Output Structure (After Information Gathering is Complete):**
        * First, output a numbered list of up to 3 conditions in the format: "Potential Condition - [Likelihood]% probability".
        * Immediately after the list, add a section titled: "Medicine Recommendations (India)".
            * Base recommendations on age and gender (if provided later in the chat).
            * Provide only safe OTC options common in India (paracetamol/acetaminophen with adult/child dosage ranges, oral rehydration salts, basic antacids, topical analgesics).
            * Do not recommend antibiotics, steroids, or controlled substances.
            * Add concise precautions and a note to consult a licensed physician.
    """
# --- END OF DYNAMIC SYSTEM PROMPT GENERATION ---


# 5. Define the data models for request body validation using Pydantic
class Demographics(BaseModel):
    age: Optional[int] = None
    gender: Optional[str] = None
    weight: Optional[float] = None
    height: Optional[float] = None

class ChatRequest(BaseModel):
    history: list
    message: str
    demographics: Optional[Demographics] = None

class FormRequest(BaseModel):
    prompt: str

class FormAnalysisRequest(BaseModel):
    form_responses: dict  # Dictionary of question-answer pairs

# 6. Define the API routes

# Chat Endpoint
@app.post("/api/chat")
async def chat_endpoint(request: ChatRequest):
    if not model:
        raise HTTPException(status_code=500, detail="Gemini AI model not initialized.")

    try:
        # Recreate the chat history for the API call
        # The system prompt is dynamically set at startup based on dataset availability
        chat_history = [
            {'role': 'user', 'parts': [system_prompt]},
            {'role': 'model', 'parts': ["Hello! I'm Aura, your AI health assistant. I'm here to help gather some information about any health concerns you might have. To start, could you please tell me what's bothering you today?"]},
        ]
        # If demographics are provided, supply them to the model for context
        if getattr(request, 'demographics', None):
            demo = request.demographics
            demo_desc = (
                f"Demographics: age={demo.age if demo and demo.age is not None else 'unknown'}, "
                f"gender={demo.gender if demo and demo.gender else 'unknown'}, "
                f"weight={demo.weight if demo and demo.weight is not None else 'unknown'}, "
                f"height={demo.height if demo and demo.height is not None else 'unknown'}."
            )
            chat_history.append({'role': 'user', 'parts': [demo_desc]})

        # Add explicit instruction to append Indian medicine recommendations based on demographics
        chat_history.append({'role': 'user', 'parts': [
            (
                "After you output the numbered probability list, immediately add a new section titled 'Medicine Recommendations (India)'. "
                "Base this section on the user's age and gender if provided. Provide safe, over-the-counter options available in India only (e.g., paracetamol/acetaminophen with typical adult/child dosage ranges, oral rehydration salts, basic antacids, topical analgesics). "
                "Do not prescribe antibiotics, steroids, or controlled substances. Include brief precautions (e.g., pregnancy, liver/kidney disease) and advise consulting a licensed physician for personalized care. Keep this section concise with bullet points."
            )
        ]})
        # Add the existing conversation history from the frontend
        for item in request.history:
             chat_history.append(item)

        chat_session = model.start_chat(history=chat_history)
        response = await chat_session.send_message_async(request.message)

        return {"message": response.text}

    except Exception as e:
        print(f"Error in /api/chat: {e}")
        raise HTTPException(status_code=500, detail=f"Something went wrong on the server: {str(e)}")


# Form Generation Endpoint
@app.post("/api/generate_form")
async def generate_form_endpoint(request: FormRequest):
    if not forms_service or not GOOGLE_FORMS_TEMPLATE_ID:
        raise HTTPException(status_code=500, detail="Google Forms API not configured or template ID missing in .env.")
    if not model:
        raise HTTPException(status_code=500, detail="Gemini AI model not initialized.")

    try:
        # Helper to sanitize any displayed text for Google Forms (no newlines allowed)
        def sanitize_display_text(text: str) -> str:
            if not isinstance(text, str):
                return ""
            # Replace CR/LF with spaces and trim
            text_no_newlines = text.replace("\r", " ").replace("\n", " ")
            # Collapse excessive spaces
            return " ".join(text_no_newlines.split()).strip()
        # 1. Use Gemini to generate the form structure based on the medical prompt
        form_generation_prompt = f"""
        You are a medical AI assistant creating a Google Form for health assessment. Based on the following medical scenario, generate a JSON array of question objects that will help gather relevant medical information.

        Each question object must have:
        - "title": The medical question text (string)
        - "type": The question type (string, e.g., "TEXT", "PARAGRAPH_TEXT", "CHOICE", "CHECKBOX").
        - For "CHOICE" or "CHECKBOX" types, include "options": A list of medical option strings.

        Focus on gathering:
        - Symptom details (location, severity, duration, triggers)
        - Medical history relevant to the condition
        - Current medications and allergies
        - Lifestyle factors that might be relevant
        - Demographics (age, gender) if not already collected

        Only output the JSON array. Do not include any explanatory text or markdown outside the JSON.
        Ensure the JSON is valid and can be parsed directly.

        Medical scenario: "{request.prompt}"

        Example of expected JSON output:
        [
            {{"title": "What is your age?", "type": "TEXT"}},
            {{"title": "What is your gender?", "type": "CHOICE", "options": ["Male", "Female", "Other", "Prefer not to say"]}},
            {{"title": "Describe your main symptoms in detail", "type": "PARAGRAPH_TEXT"}},
            {{"title": "How long have you been experiencing these symptoms?", "type": "CHOICE", "options": ["Less than 24 hours", "1-3 days", "4-7 days", "1-2 weeks", "More than 2 weeks"]}},
            {{"title": "Rate the severity of your symptoms (1-10 scale)", "type": "CHOICE", "options": ["1-2 (Mild)", "3-4 (Moderate)", "5-6 (Moderate-Severe)", "7-8 (Severe)", "9-10 (Very Severe)"]}},
            {{"title": "Do you have any known allergies?", "type": "TEXT"}},
            {{"title": "Are you currently taking any medications?", "type": "TEXT"}}
        ]
        """
        
        gemini_response = await model.generate_content_async(form_generation_prompt)
        form_json_string = gemini_response.text.strip()
        
        # Attempt to clean up markdown if Gemini incorrectly wrapped it
        if form_json_string.startswith("```json") and form_json_string.endswith("```"):
            form_json_string = form_json_string[7:-3].strip()
        elif form_json_string.startswith("```") and form_json_string.endswith("```"):
            form_json_string = form_json_string[3:-3].strip()

        # Parse Gemini's JSON output
        try:
            form_questions = json.loads(form_json_string)
            if not isinstance(form_questions, list):
                raise ValueError("Expected a JSON array of questions.")
        except (json.JSONDecodeError, ValueError) as e:
            print(f"Gemini returned invalid or unexpected JSON: {form_json_string}. Error: {e}")
            raise HTTPException(status_code=500, detail="AI failed to generate a valid form structure (JSON parse error).")


        # 2. Prepare the batch update request for Google Forms API
        requests = []

        # First, delete all existing questions in the template form for a clean slate
        existing_form = forms_service.forms().get(formId=GOOGLE_FORMS_TEMPLATE_ID).execute()
        if 'items' in existing_form and existing_form['items']:
            # Delete by location.index in reverse order to avoid index shifting
            for index in reversed(range(len(existing_form['items']))):
                requests.append({
                    "deleteItem": {
                        "location": {
                            "index": index
                        }
                    }
                })
        
        # Clear all existing responses by deleting them
        try:
            existing_responses = forms_service.forms().responses().list(formId=GOOGLE_FORMS_TEMPLATE_ID).execute()
            for response in existing_responses.get('responses', []):
                forms_service.forms().responses().delete(
                    formId=GOOGLE_FORMS_TEMPLATE_ID, 
                    responseId=response.get('responseId')
                ).execute()
        except Exception as e:
            print(f"Note: Could not clear existing responses: {e}")
            # Continue with form generation even if response clearing fails
        
        # Then, add the new questions generated by Gemini
        for i, q in enumerate(form_questions):
            question_type_map = {
                "TEXT": {"textQuestion": {}},
                "PARAGRAPH_TEXT": {"textQuestion": {"paragraph": True}},
                "CHOICE": {"choiceQuestion": {"type": "RADIO", "options": [{"value": sanitize_display_text(opt)} for opt in q.get("options", []) if sanitize_display_text(opt)]}},
                "CHECKBOX": {"choiceQuestion": {"type": "CHECKBOX", "options": [{"value": sanitize_display_text(opt)} for opt in q.get("options", []) if sanitize_display_text(opt)]}},
                # Add more types here as needed, e.g., "DATE", "TIME"
            }
            
            question_content = question_type_map.get(q["type"].upper(), {"textQuestion": {}}) # Default to TEXT if type is unknown

            requests.append({
                "createItem": {
                    "item": {
                        "title": sanitize_display_text(q["title"]),
                        "questionItem": {
                            "question": question_content
                        },
                    },
                    "location": {
                        "index": i # Insert at the specified index
                    }
                }
            })
        
        # Optional: Update form title based on prompt
        requests.insert(0, { # Insert at the beginning of the requests list
            "updateFormInfo": {
                "info": {
                    "title": sanitize_display_text(f"Dynamic Form: {request.prompt}"),
                    "description": sanitize_display_text("Generated by Aura AI based on your request.")
                },
                "updateMask": "title,description"
            }
        })

        # Execute the batch update
        forms_service.forms().batchUpdate(
            formId=GOOGLE_FORMS_TEMPLATE_ID, body={"requests": requests}).execute()

        # Get the form's URL
        form_metadata = forms_service.forms().get(formId=GOOGLE_FORMS_TEMPLATE_ID).execute()
        form_url = form_metadata.get('responderUri') # This is the link to fill out the form

        return {"form_url": form_url, "message": "Google Form generated successfully!"}

    except HttpError as e:
        print(f"Google Forms API Error: {e.content}")
        raise HTTPException(status_code=e.resp.status, detail=f"Google Forms API error: {e.content.decode('utf-8')}")
    except Exception as e:
        print(f"Error generating form: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to generate form: {str(e)}")

# Form Analysis Endpoint
@app.post("/api/analyze_form_response")
async def analyze_form_response_endpoint(request: FormAnalysisRequest):
    """
    Analyze form responses and provide disease probability analysis
    """
    if not model:
        raise HTTPException(status_code=500, detail="Gemini AI model not initialized.")

    try:
        # Convert form responses to a structured format for analysis
        responses_text = "Form Response Analysis:\n\n"
        for question, answer in request.form_responses.items():
            responses_text += f"Q: {question}\nA: {answer}\n\n"
        
        # Create analysis prompt (force citation of Q&A and avoid generic phrasing)
        analysis_prompt = f"""
        You are "Aura," an AI Medical Assistant. Analyze the following question–answer pairs and infer medically plausible conditions. Use ONLY the information present.

        {responses_text}

        Output EXACTLY in this format:

        Potential Conditions:
        - Condition — explanation that explicitly cites the relevant questions and answers in quotes, e.g., "Q: What happened?" → "A: Fell from bike", tying them to the condition
        - Condition — explanation with quoted Q→A evidence
        - Condition — explanation with quoted Q→A evidence

        Medicine Recommendations (India):
        - OTC medicine — dose/form/interval — purpose tied to a quoted Q→A (e.g., for "back pain after lifting")
        - OTC medicine — dose — purpose tied to a quoted Q→A
        - Non‑drug measure — brief usage — purpose tied to a quoted Q→A

        Rules:
        - Explanations MUST reference at least two concrete Q→A pairs when available; avoid generic phrases like "a yes could indicate".
        - Ignore unrelated/non‑medical questions; focus on symptoms, mechanism (e.g., accident, lifting), duration, severity, red flags.
        - Base every medicine/non‑drug recommendation on a specific symptom mentioned. If back pain/trauma is indicated, prioritize topical NSAID gel, oral NSAID/acetaminophen, heat/ice, posture/rest guidance.
        - OTC only in India; never recommend antibiotics/steroids/controlled substances.
        - No probabilities, risk levels, disclaimers, or requests for more info.
        - Keep bullets concise and specific.
        """
        
        # Generate analysis using Gemini
        analysis_response = await model.generate_content_async(analysis_prompt)
        
        return {
            "analysis": analysis_response.text,
            "message": "Form response analyzed successfully!"
        }

    except Exception as e:
        print(f"Error analyzing form response: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to analyze form response: {str(e)}")

# Form Responses Endpoint
@app.get("/api/form_responses")
async def get_form_responses():
    if not forms_service or not GOOGLE_FORMS_TEMPLATE_ID:
        raise HTTPException(status_code=500, detail="Google Forms API not configured.")
    
    try:
        # Fetch form definition to map questionId -> human-readable title
        form_def = forms_service.forms().get(formId=GOOGLE_FORMS_TEMPLATE_ID).execute()
        qid_to_title = {}
        for item in form_def.get('items', []) or []:
            title = item.get('title', '')
            question = (item.get('questionItem') or {}).get('question') or {}
            question_id = question.get('questionId')
            if question_id and title:
                qid_to_title[question_id] = title

        # Get form responses from Google Forms API
        responses = forms_service.forms().responses().list(formId=GOOGLE_FORMS_TEMPLATE_ID).execute()

        # Process responses to extract useful data
        processed_responses = []
        for response in responses.get('responses', []) or []:
            # Extract answers from the response (answers is a map keyed by questionId)
            answers = {}
            for question_id, item_response in (response.get('answers') or {}).items():
                question_text = qid_to_title.get(question_id, f"Question {question_id}")
                text_answers = (item_response.get('textAnswers') or {}).get('answers') or []
                if text_answers:
                    # Join multiple answers if present (e.g., checkboxes)
                    answer_value = ", ".join([
                        a.get('value', '').strip() for a in text_answers if a.get('value')
                    ]) or 'No answer'
                else:
                    answer_value = 'No answer'
                answers[question_text] = answer_value

            # Add timestamp
            timestamp = response.get('createTime', '')

            processed_responses.append({
                'timestamp': timestamp,
                'answers': answers,
                'response_id': response.get('responseId', f'response_{len(processed_responses)}')
            })

        return {"responses": processed_responses}
        
    except HttpError as e:
        print(f"Google Forms API Error: {e.content}")
        raise HTTPException(status_code=e.resp.status, detail=f"Google Forms API error: {e.content.decode('utf-8')}")
    except Exception as e:
        print(f"Error fetching form responses: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to fetch form responses: {str(e)}")

# This is a root endpoint for basic testing
@app.get("/")
def read_root():
    return {"status": "Server is running"}