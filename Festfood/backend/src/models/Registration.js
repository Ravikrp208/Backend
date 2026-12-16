const mongoose = require('mongoose');
const { applyStandardSchemaOptions } = require('./base');

const registrationSchema = new mongoose.Schema({
  registration_code: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    uppercase: true,
    maxlength: 20,
  },
  user_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  college_name: { type: String, required: true, trim: true, maxlength: 255 },
  department: { type: String, required: true, trim: true, maxlength: 160 },
  year_of_study: { type: String, required: true, trim: true, maxlength: 40 },
  course: { type: String, required: true, trim: true, maxlength: 160 },
  roll_number: { type: String, required: true, trim: true, maxlength: 80, index: true },
  registration_type: {
    type: String,
    required: true,
    enum: ['Individual', 'Team'],
  },
  team_name: { type: String, trim: true, maxlength: 160, default: null },
  events: { type: [String], default: [] },
  other_event_note: { type: String, trim: true, maxlength: 255, default: null },
  photo_path: { type: String, default: null },
  source: {
    type: String,
    enum: ['WEBSITE', 'GOOGLE_SHEET_SYNC', 'GOOGLE_FORM_WEBHOOK'],
    default: 'WEBSITE',
    index: true,
  },
  external_submission_id: { type: String, default: null },
  status: {
    type: String,
    enum: ['PENDING', 'APPROVED', 'REJECTED'],
    default: 'PENDING',
    index: true,
  },
  rejection_reason: { type: String, default: null },
  admin_notes: { type: String, default: null, maxlength: 1000 },
  approved_by: { type: mongoose.Schema.Types.ObjectId, ref: 'AdminUser', default: null },
  approved_at: { type: Date, default: null },
  rejected_by: { type: mongoose.Schema.Types.ObjectId, ref: 'AdminUser', default: null },
  rejected_at: { type: Date, default: null },
});

applyStandardSchemaOptions(registrationSchema);

registrationSchema.index({ created_at: -1 });
registrationSchema.index({ status: 1, created_at: -1 });
registrationSchema.index(
  { external_submission_id: 1 },
  {
    unique: true,
    partialFilterExpression: { external_submission_id: { $type: 'string' } },
  }
);

module.exports = mongoose.model('Registration', registrationSchema);
