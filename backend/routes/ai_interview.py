from datetime import datetime
import json
import os
import dns.resolver
from dotenv import load_dotenv
from flask import Blueprint, jsonify, redirect, render_template, request, session, url_for
from pymongo import MongoClient

from services.groq_services import (
    evaluate_answer,
    generate_final_assessment,
    generate_followup_question,
    generate_hint,
    generate_questions,
)

try:
    dns.resolver.default_resolver = dns.resolver.Resolver(configure=False)
    dns.resolver.default_resolver.nameservers = ['8.8.8.8', '8.8.4.4']
except Exception:
    print("Warning: Could not configure custom DNS resolver in Python.")

load_dotenv()

ai_interview_bp = Blueprint('ai_interview', __name__)
client = MongoClient(os.getenv('MONGO_URI'))
db = client['crackai']


# ── Page: AI Interview Config ──
@ai_interview_bp.route('/student/ai-interview')
def ai_interview():
    if 'user_id' not in session:
        return redirect(url_for('auth.login'))
    user = db.users.find_one({'_id': session['user_id']})
    
    # Fetch recent AI interview sessions for this user
    recent_sessions = list(db.interviews.find(
        {'user_id': session.get('user_id'), 'type': 'ai_interview'},
        {'_id': 0, 'role': 1, 'difficulty': 1, 'overall_score': 1, 'created_at': 1, 'company': 1, 'style': 1}
    ).sort('created_at', -1).limit(5))
    
    for s in recent_sessions:
        if 'created_at' in s and s['created_at']:
            s['date'] = s['created_at'].strftime('%b %d, %Y')
        else:
            s['date'] = 'N/A'
    
    return render_template('student/ai-interview.html', user=user, recent_sessions=recent_sessions)


# ── Page: AI Interview Session ──
@ai_interview_bp.route('/student/ai-interview/session', methods=['POST'])
def ai_interview_session():
    if 'user_id' not in session:
        return redirect(url_for('auth.login'))

    role = request.form.get('role', 'Data Science')
    difficulty = request.form.get('difficulty', 'Medium')
    experience = request.form.get('experience', 'fresher')
    num_questions = int(request.form.get('num_questions', 5))
    company = request.form.get('company', 'General')
    style = request.form.get('style', 'technical')
    enable_followups = request.form.get('enable_followups', 'off') == 'on'
    enable_voice = request.form.get('enable_voice', 'off') == 'on'

    # Generate questions using Groq with company & style context
    questions = generate_questions(role, difficulty, experience, num_questions, company=company, style=style)

    return render_template(
        'student/ai-session.html',
        role=role,
        difficulty=difficulty,
        experience=experience,
        num_questions=num_questions,
        questions=questions,
        company=company,
        style=style,
        enable_followups=enable_followups,
        enable_voice=enable_voice
    )


# ── API: Evaluate Single Answer ──
@ai_interview_bp.route('/api/ai-interview/evaluate', methods=['POST'])
def evaluate():
    data = request.get_json()

    question = data.get('question')
    answer = data.get('answer')
    role = data.get('role')
    difficulty = data.get('difficulty')
    experience = data.get('experience')
    question_index = data.get('questionIndex', 1)
    total_questions = data.get('totalQuestions', 5)
    time_remaining = data.get('timeRemaining')
    hint_used = data.get('hintUsed', False)

    # Call Groq API with time pressure & hint context
    feedback = evaluate_answer(
        question=question,
        answer=answer,
        role=role,
        difficulty=difficulty,
        experience=experience,
        question_index=question_index,
        total_questions=total_questions,
        time_remaining=time_remaining,
        hint_used=hint_used
    )

    return jsonify(feedback)


# ── API: Generate Follow-up Question ──
@ai_interview_bp.route('/api/ai-interview/followup', methods=['POST'])
def followup():
    data = request.get_json()
    question = data.get('question', '')
    answer = data.get('answer', '')
    role = data.get('role', 'General')
    difficulty = data.get('difficulty', 'Medium')

    followup_q = generate_followup_question(question, answer, role, difficulty)
    return jsonify({'followup': followup_q})


# ── API: Generate Hint ──
@ai_interview_bp.route('/api/ai-interview/hint', methods=['POST'])
def hint():
    data = request.get_json()
    question = data.get('question', '')
    role = data.get('role', 'General')

    hint_text = generate_hint(question, role)
    return jsonify({'hint': hint_text})


# ── API: AI Analytics Data ──
@ai_interview_bp.route('/api/student/ai-analytics')
def ai_analytics_data():
    if 'user_id' not in session:
        return jsonify({'error': 'Not authenticated'}), 401

    attempts = list(db.interviews.find(
        {'user_id': session.get('user_id'), 'type': 'ai_interview'},
        {'_id': 0}
    ).sort('created_at', 1))

    # Process analytics
    scores_over_time = []
    role_scores = {}
    difficulty_counts = {'Easy': 0, 'Medium': 0, 'Hard': 0}
    weakness_freq = {}

    for a in attempts:
        score = a.get('overall_score', 0)
        role = a.get('role', 'Unknown')
        diff = a.get('difficulty', 'Medium')
        date_str = a.get('created_at', datetime.utcnow()).strftime('%b %d') if a.get('created_at') else 'N/A'

        scores_over_time.append({'date': date_str, 'score': score, 'role': role})

        if role not in role_scores:
            role_scores[role] = []
        role_scores[role].append(score)

        if diff in difficulty_counts:
            difficulty_counts[diff] += 1

        # Track weakness frequency
        final = a.get('final_assessment', {})
        for w in final.get('weaknesses', []):
            weakness_freq[w] = weakness_freq.get(w, 0) + 1

    # Calculate averages per role
    role_averages = {r: round(sum(s)/len(s)) for r, s in role_scores.items() if s}

    # Top weaknesses
    top_weaknesses = sorted(weakness_freq.items(), key=lambda x: x[1], reverse=True)[:8]

    return jsonify({
        'total_sessions': len(attempts),
        'scores_over_time': scores_over_time,
        'role_averages': role_averages,
        'difficulty_counts': difficulty_counts,
        'top_weaknesses': [{'text': w[0], 'count': w[1]} for w in top_weaknesses],
        'overall_avg': round(sum(a.get('overall_score', 0) for a in attempts) / max(len(attempts), 1))
    })


# ── Page: Final Result ──
@ai_interview_bp.route('/student/ai-interview/submit', methods=['POST'])
def ai_interview_submit():
    if 'user_id' not in session:
        return redirect(url_for('auth.login'))

    role = request.form.get('role')
    difficulty = request.form.get('difficulty')
    experience = request.form.get('experience')
    num_questions = int(request.form.get('num_questions', 5))
    company = request.form.get('company', 'General')
    style = request.form.get('style', 'technical')
    questions = json.loads(request.form.get('questions', '[]'))
    answers = json.loads(request.form.get('answers', '[]'))
    feedback_history = json.loads(request.form.get('feedback_history', '[]'))
    hints_used = json.loads(request.form.get('hints_used', '[]'))
    time_per_question = json.loads(request.form.get('time_per_question', '[]'))

    # Calculate overall score
    scores = [f.get('score', 0) for f in feedback_history]
    overall_score = int(sum(scores) / len(scores)) if scores else 0

    # Generate final assessment
    final_assessment = generate_final_assessment(role, questions, answers, feedback_history)

    # Build result object
    result = {
        'score': overall_score,
        'strengths': final_assessment.get('strengths', []),
        'weaknesses': final_assessment.get('weaknesses', []),
        'improvements': final_assessment.get('improvements', []),
        'lacking': final_assessment.get('lacking', []),
        'questions_feedback': []
    }

    # Build per question feedback
    for i, (q, a, f) in enumerate(zip(questions, answers, feedback_history)):
        result['questions_feedback'].append({
            'question': q,
            'user_answer': a,
            'score': f.get('score', 0),
            'strengths': f.get('strengths', []),
            'improvements': f.get('improvements', []),
            'suggestion': f.get('suggestion', ''),
            'lacking': f.get('lacking', ''),
            'hint_used': hints_used[i] if i < len(hints_used) else False,
            'time_taken': time_per_question[i] if i < len(time_per_question) else 0
        })

    # Save to MongoDB
    attempt = {
        'user_id': session.get('user_id'),
        'role': role,
        'difficulty': difficulty,
        'experience': experience,
        'company': company,
        'style': style,
        'num_questions': num_questions,
        'questions': questions,
        'answers': answers,
        'feedback_history': feedback_history,
        'hints_used': hints_used,
        'time_per_question': time_per_question,
        'overall_score': overall_score,
        'final_assessment': final_assessment,
        'created_at': datetime.utcnow(),
        'type': 'ai_interview'
    }

    db.interviews.insert_one(attempt)

    # Question scores for chart
    question_scores = scores
    total_hints = sum(1 for h in hints_used if h)
    total_time = sum(time_per_question) if time_per_question else 0

    return render_template(
        'student/ai-result.html',
        result=result,
        attempt={
            'role': role,
            'difficulty': difficulty,
            'experience': experience,
            'company': company,
            'style': style
        },
        question_scores=question_scores,
        total_hints=total_hints,
        total_time=total_time
    )