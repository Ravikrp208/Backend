const mongoose = require('mongoose');
const { applyStandardSchemaOptions } = require('./base');

const emailLogSchema = new mongoose.Schema({
  registration_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Registration', default: null, index: true },
  recipient_email: { type: String, required: true, maxlength: 255 },
  subject: { type: String, required: true, maxlength: 255 },
  provider: { type: String, required: true, maxlength: 40 },
  delivery_status: { type: String, required: true, maxlength: 30 },
  verification_url_preview: { type: String, default: null },
  error_message: { type: String, default: null },
  sent_at: { type: Date, default: Date.now },
});

applyStandardSchemaOptions(emailLogSchema, { timestamps: false });
emailLogSchema.index({ sent_at: -1 });

module.exports = mongoose.model('EmailLog', emailLogSchema);
