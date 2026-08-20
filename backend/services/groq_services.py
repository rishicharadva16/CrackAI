import json
import os
from dotenv import load_dotenv
from groq import Groq

load_dotenv()

# Initialize Groq client
client = Groq(api_key=os.getenv('GROQ_API_KEY'))

# Default fallback questions when AI generation fails or needs padding
DEFAULT_FALLBACK_QUESTIONS = {
    'Data Science': [
        'Explain the difference between supervised and unsupervised learning.',
        'What is overfitting and how do you prevent it?',
        'Explain the bias-variance tradeoff.',
        'What is cross-validation and why is it important?',
        'Explain how a Random Forest works.'
    ],
    'Web Dev': [
        'Explain the difference between REST and GraphQL.',
        'What is the Virtual DOM in React?',
        'Explain CSS Box Model.',
        'What is CORS and how do you handle it?',
        'Explain the difference between SQL and NoSQL databases.'
    ],
    'Python': [
        'Explain Python decorators with an example.',
        'What is the difference between list and tuple?',
        'Explain Python generators.',
        'What is GIL in Python?',
        'Explain object oriented programming concepts in Python.'
    ],
    'HR': [
        'Tell me about yourself.',
        'What are your greatest strengths and weaknesses?',
        'Where do you see yourself in 5 years?',
        'Describe a challenging situation and how you handled it.',
        'Why do you want to work for our company?'
    ]
}


def evaluate_answer(question, answer, role, difficulty, experience, question_index, total_questions, time_remaining=None, hint_used=False):
    """
    Send user's answer to Groq AI and get detailed feedback
    Returns dict with score, strengths, improvements, suggestion, lacking
    """
    # Build time-pressure context
    time_context = ""
    if time_remaining is not None:
        if time_remaining > 120:
            time_context = "The candidate answered quickly and confidently."
        elif time_remaining > 30:
            time_context = "The candidate took a reasonable amount of time."
        else:
            time_context = "The candidate was under heavy time pressure and answered near the deadline."

    hint_context = ""
    if hint_used:
        hint_context = "Note: The candidate used a hint for this question. Factor this into scoring — reduce the maximum possible score by 10 points."

    prompt = f"""
You are an expert technical interviewer conducting a {role} interview.
Difficulty Level: {difficulty}
Experience Level: {experience}
Question {question_index} of {total_questions}
{time_context}
{hint_context}

Interview Question: {question}

Candidate's Answer: {answer}

Evaluate this answer and respond ONLY in this exact JSON format:
{{
    "score": <number between 0 and 100>,
    "strengths": ["strength 1", "strength 2"],
    "improvements": ["improvement 1", "improvement 2"],
    "suggestion": "Brief ideal approach in 2-3 sentences",
    "lacking": "What key concept or knowledge is missing"
}}

Rules:
- Score 80-100 only if answer is detailed, accurate and complete
- Score 60-79 if answer is correct but missing depth
- Score 40-59 if answer is partial or has gaps
- Score 0-39 if answer is wrong or very incomplete
- Be strict but constructive
- Keep each strength and improvement point concise (1 sentence max)
- Respond ONLY with JSON, no extra text
"""

    try:
        response = client.chat.completions.create(
            model="llama3-8b-8192",
            messages=[
                {
                    "role": "system",
                    "content": "You are an expert technical interviewer. Always respond with valid JSON only."
                },
                {
                    "role": "user",
                    "content": prompt
                }
            ],
            temperature=0.3,
            max_tokens=800
        )

        response_text = response.choices[0].message.content.strip()
        feedback = json.loads(response_text)

        # Ensure required fields with safe defaults
        feedback.setdefault('score', 50)
        feedback.setdefault('strengths', [])
        feedback.setdefault('improvements', [])
        feedback.setdefault('suggestion', '')
        feedback.setdefault('lacking', '')

        # Clamp score between 0 and 100
        feedback['score'] = max(0, min(100, int(feedback['score'])))
        return feedback

    except Exception as e:
        print(f"Groq API Error: {e}")
        return {
            "score": 50,
            "strengths": ["You attempted to answer the question"],
            "improvements": ["Provide more technical depth", "Include specific examples"],
            "suggestion": "Focus on demonstrating both theoretical understanding and practical application.",
            "lacking": "Unable to evaluate at this time. Please try again."
        }


def generate_questions(role, difficulty, experience, num_questions, company=None, style=None):
    """
    Generate interview questions using Groq AI
    Returns list of questions
    """
    # Build company-specific context
    company_context = ""
    if company and company.strip() and company.lower() != 'general':
        company_context = f"""\nThese questions should be tailored to {company}'s known interview style and focus areas.
For example:
- Google focuses on algorithms, data structures, and scalable system design
- Amazon focuses on leadership principles and behavioral scenarios
- Meta focuses on system design and coding optimization
- Microsoft focuses on problem-solving and practical coding
Adapt the questions to match {company}'s known patterns."""

    # Build style context
    style_context = ""
    if style and style.strip():
        if style == 'behavioral':
            style_context = "\nFocus on behavioral/HR questions using the STAR method (Situation, Task, Action, Result)."
        elif style == 'system_design':
            style_context = "\nFocus on system design questions — architecture, scaling, database choices, trade-offs."
        elif style == 'mixed':
            style_context = "\nMix technical, behavioral, and system design questions evenly."
        else:
            style_context = "\nFocus on deep technical questions — algorithms, concepts, coding patterns."

    prompt = f"""
Generate exactly {num_questions} interview questions for a {role} role.
Difficulty: {difficulty}
Experience Level: {experience}
{company_context}
{style_context}

Rules:
- Questions must be technical and relevant to {role}
- Each question should be clear and specific
- No numbering, no bullets
- One question per line
- Questions should match {difficulty} difficulty level
- For fresher level keep questions conceptual
- For senior level keep questions scenario based

Respond with ONLY the questions, one per line, nothing else.
"""

    fallback_list = DEFAULT_FALLBACK_QUESTIONS.get(role, DEFAULT_FALLBACK_QUESTIONS['Python'])

    try:
        response = client.chat.completions.create(
            model="llama3-8b-8192",
            messages=[
                {
                    "role": "system",
                    "content": "You are an expert interviewer. Generate only the questions, nothing else."
                },
                {
                    "role": "user",
                    "content": prompt
                }
            ],
            temperature=0.7,
            max_tokens=500
        )

        response_text = response.choices[0].message.content.strip()
        questions = [q.strip() for q in response_text.split('\n') if q.strip()][:num_questions]

        # If not enough questions generated, pad with fallbacks
        for q in fallback_list:
            if len(questions) >= num_questions:
                break
            if q not in questions:
                questions.append(q)

        return questions[:num_questions]

    except Exception as e:
        print(f"Groq Question Generation Error: {e}")
        return fallback_list[:num_questions]


def generate_final_assessment(role, questions, answers, feedback_history):
    """
    Generate overall assessment after all questions are answered
    Returns overall strengths, weaknesses, improvements, lacking
    """
    qa_summary = "".join(
        f"\nQ{i+1}: {q}\nAnswer: {a}\nScore: {f.get('score', 0)}%\n---"
        for i, (q, a, f) in enumerate(zip(questions, answers, feedback_history))
    )

    prompt = f"""
You are an expert interviewer. A candidate just completed a {role} interview.
Here is the full Q&A summary:

{qa_summary}

Based on ALL answers, provide an overall assessment in this exact JSON format:
{{
    "strengths": ["overall strength 1", "overall strength 2", "overall strength 3"],
    "weaknesses": ["overall weakness 1", "overall weakness 2"],
    "improvements": ["improvement suggestion 1", "improvement suggestion 2", "improvement suggestion 3"],
    "lacking": ["critical missing concept 1", "critical missing concept 2"]
}}

Respond ONLY with JSON.
"""

    try:
        response = client.chat.completions.create(
            model="llama3-8b-8192",
            messages=[
                {
                    "role": "system",
                    "content": "You are an expert interviewer. Respond with valid JSON only."
                },
                {
                    "role": "user",
                    "content": prompt
                }
            ],
            temperature=0.3,
            max_tokens=600
        )

        response_text = response.choices[0].message.content.strip()
        return json.loads(response_text)

    except Exception as e:
        print(f"Final Assessment Error: {e}")
        return {
            "strengths": ["Completed the full interview", "Showed effort in answering"],
            "weaknesses": ["Some answers lacked technical depth"],
            "improvements": ["Study core concepts more deeply", "Practice with more examples"],
            "lacking": ["More technical vocabulary needed", "Practical examples missing"]
        }


def generate_followup_question(question, answer, role, difficulty):
    """
    Generate a follow-up question based on the candidate's answer.
    """
    prompt = f"""
You are an expert {role} interviewer at {difficulty} level.
The candidate was asked: "{question}"
Their answer was: "{answer}"

Based on their answer, ask ONE follow-up question that:
- Digs deeper into something they mentioned
- Tests if they truly understand or just memorized
- Is natural and conversational, like a real interviewer would ask
- Is concise (1-2 sentences max)

Respond with ONLY the follow-up question text, nothing else.
"""

    try:
        response = client.chat.completions.create(
            model="llama3-8b-8192",
            messages=[
                {
                    "role": "system",
                    "content": "You are a skilled interviewer. Generate only the follow-up question, nothing else."
                },
                {
                    "role": "user",
                    "content": prompt
                }
            ],
            temperature=0.6,
            max_tokens=150
        )

        followup = response.choices[0].message.content.strip().strip('"').strip("'")
        if followup.lower().startswith("follow-up:") or followup.lower().startswith("follow up:"):
            followup = followup.split(":", 1)[1].strip()
        return followup

    except Exception as e:
        print(f"Follow-up Generation Error: {e}")
        return "Can you elaborate on your previous answer with a specific real-world example?"


def generate_hint(question, role):
    """
    Generate a subtle hint for a question without giving away the answer.
    """
    prompt = f"""
You are a supportive {role} interviewer. The candidate is stuck on this question:
"{question}"

Provide a subtle hint that:
- Gives a directional nudge (e.g., "Think about how X relates to Y")
- Does NOT reveal the actual answer
- Is 1-2 sentences max
- Helps them recall the right concept area

Respond with ONLY the hint text, nothing else.
"""

    try:
        response = client.chat.completions.create(
            model="llama3-8b-8192",
            messages=[
                {
                    "role": "system",
                    "content": "You are a supportive interviewer giving a small nudge. Do not reveal the answer."
                },
                {
                    "role": "user",
                    "content": prompt
                }
            ],
            temperature=0.5,
            max_tokens=100
        )

        return response.choices[0].message.content.strip().strip('"').strip("'")

    except Exception as e:
        print(f"Hint Generation Error: {e}")
        return "Try thinking about the core principles involved and how they connect to practical applications."