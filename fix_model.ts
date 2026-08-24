import { connectDB } from './backend/db.js';
import { PlatformSettingsModel } from './backend/models.js';

async function fixModel() {
  await connectDB();
  const settings = await PlatformSettingsModel.findOne({ id: 'global' });
  if (settings) {
    if (settings.groq_model === 'llama-3.3-70b-versatile' || settings.groq_model === 'llama-3.1-70b-versatile') {
      settings.groq_model = 'llama-3.1-8b-instant'; // A safe default
      await settings.save();
      console.log('Fixed groq_model in DB to llama-3.1-8b-instant');
    }
  } else {
    console.log('No global settings found');
  }
  process.exit(0);
}

fixModel();
