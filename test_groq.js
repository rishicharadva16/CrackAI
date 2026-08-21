const https = require('https');
require('dotenv').config({path: './backend/.env'});

const GROQ_API_KEY = process.env.GROQ_API_KEY;
if (!GROQ_API_KEY) {
  console.log("NO KEY");
  process.exit(1);
}

const data = JSON.stringify({
  model: 'llama-3.3-70b-versatile',
  messages: [
    {role: 'system', content: 'You are a helpful assistant. Always respond in valid JSON.'},
    {role: 'user', content: 'Say hello in JSON, {"hello": "world"}'}
  ],
  response_format: { type: 'json_object' }
});

const options = {
  hostname: 'api.groq.com',
  path: '/openai/v1/chat/completions',
  method: 'POST',
  headers: {
    'Authorization': 'Bearer ' + GROQ_API_KEY,
    'Content-Type': 'application/json',
    'Content-Length': data.length
  }
};

const req = https.request(options, (res) => {
  let body = '';
  res.on('data', (chunk) => { body += chunk; });
  res.on('end', () => {
    console.log("STATUS:", res.statusCode);
    console.log("BODY:", body);
  });
});

req.on('error', (e) => {
  console.error(e);
});

req.write(data);
req.end();
