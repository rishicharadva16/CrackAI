import os
from dotenv import load_dotenv
from flask import Flask
from flask_cors import CORS
from routes.ai_interview import ai_interview_bp

load_dotenv()

app = Flask(__name__)
app.secret_key = os.getenv('SECRET_KEY')

CORS(app)

# Register blueprints
app.register_blueprint(ai_interview_bp)

if __name__ == '__main__':
    app.run(debug=True, port=5000)