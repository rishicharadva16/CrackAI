import mongoose, { Schema, Document } from 'mongoose';

export interface IUser extends Document {
  id: string;
  name: string;
  email: string;
  password?: string;
  role: string;
  target_role?: string;
  streak?: number;
  last_login_date?: string;
  joined_date: string;
  is_suspended?: boolean;
}

const UserSchema = new Schema<IUser>({
  id: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String },
  role: { type: String, required: true },
  target_role: { type: String },
  streak: { type: Number, default: 0 },
  last_login_date: { type: String },
  joined_date: { type: String, required: true },
  is_suspended: { type: Boolean, default: false }
});
export const User = mongoose.model<IUser>('User', UserSchema);

export interface IQuestion extends Document {
  id: string;
  role: string;
  difficulty: string;
  text: string;
  ideal: string;
  source_dataset_id?: string;
  uploaded_by?: string;
}

const QuestionSchema = new Schema<IQuestion>({
  id: { type: String, required: true, unique: true },
  role: { type: String, required: true },
  difficulty: { type: String, required: true },
  text: { type: String, required: true },
  ideal: { type: String, required: true },
  source_dataset_id: { type: String },
  uploaded_by: { type: String }
});
export const QuestionModel = mongoose.model<IQuestion>('Question', QuestionSchema);

export interface IUploadedDataset extends Document {
  id: string;
  filename: string;
  date: string;
  count: number;
  uploaded_by?: string;
}

const UploadedDatasetSchema = new Schema<IUploadedDataset>({
  id: { type: String, required: true, unique: true },
  filename: { type: String, required: true },
  date: { type: String, required: true },
  count: { type: Number, required: true },
  uploaded_by: { type: String }
});
export const UploadedDatasetModel = mongoose.model<IUploadedDataset>('UploadedDataset', UploadedDatasetSchema);

export interface IInterviewAttempt extends Document {
  id: string;
  user_email: string;
  date: string;
  role: string;
  difficulty: string;
  num_questions: number;
  duration: string;
  score: number;
  details: {
    score: number;
    strengths: string[];
    weaknesses: string[];
    questions_feedback: {
      question: string;
      user_answer: string;
      similarity: number;
      feedback: string;
      ideal_guide: string;
    }[];
  };
  source?: string;
}

const InterviewAttemptSchema = new Schema<IInterviewAttempt>({
  id: { type: String, required: true, unique: true },
  user_email: { type: String, required: true },
  date: { type: String, required: true },
  role: { type: String, default: 'General' },
  difficulty: { type: String, default: 'Medium' },
  num_questions: { type: Number, default: 5 },
  duration: { type: String, default: '10 mins' },
  score: { type: Number, default: 0 },
  details: { type: Schema.Types.Mixed, required: true },
  source: { type: String }
});
export const InterviewAttemptModel = mongoose.model<IInterviewAttempt>('InterviewAttempt', InterviewAttemptSchema);

export interface IAnnouncement extends Document {
  id: string;
  title: string;
  description: string;
  date: string;
  icon: string;
  is_new: boolean;
}

const AnnouncementSchema = new Schema<IAnnouncement>({
  id: { type: String, required: true, unique: true },
  title: { type: String, required: true },
  description: { type: String, required: true },
  date: { type: String, required: true },
  icon: { type: String, required: true },
  is_new: { type: Boolean, default: false }
});
export const AnnouncementModel = mongoose.model<IAnnouncement>('Announcement', AnnouncementSchema);

export interface IFeedback extends Document {
  id: string;
  user_email: string;
  type: string;
  message: string;
  date: string;
  status: string; // 'Pending' or 'Resolved'
}

const FeedbackSchema = new Schema<IFeedback>({
  id: { type: String, required: true, unique: true },
  user_email: { type: String, required: true },
  type: { type: String, required: true, default: 'General' },
  message: { type: String, required: true },
  date: { type: String, required: true },
  status: { type: String, default: 'Pending' }
});
export const FeedbackModel = mongoose.model<IFeedback>('Feedback', FeedbackSchema);

export interface IPlatformSettings extends Document {
  id: string; // We'll just use 'global'
  platform_name: string;
  logo_base64?: string;
  ai_provider: string; // 'groq' or 'gemini'
  groq_model: string;
  max_tokens: number;
  temperature: number;
  maintenance_mode: boolean;
}

const PlatformSettingsSchema = new Schema<IPlatformSettings>({
  id: { type: String, required: true, unique: true, default: 'global' },
  platform_name: { type: String, default: 'CrackAI' },
  logo_base64: { type: String },
  ai_provider: { type: String, default: 'groq' },
  groq_model: { type: String, default: 'llama-3.3-70b-versatile' },
  max_tokens: { type: Number, default: 2048 },
  temperature: { type: Number, default: 0.7 },
  maintenance_mode: { type: Boolean, default: false }
});
export const PlatformSettingsModel = mongoose.model<IPlatformSettings>('PlatformSettings', PlatformSettingsSchema);
