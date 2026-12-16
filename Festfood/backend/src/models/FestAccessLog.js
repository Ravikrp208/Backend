const mongoose = require('mongoose');
const { applyStandardSchemaOptions } = require('./base');

const festAccessLogSchema = new mongoose.Schema({
  qr_code_id: { type: mongoose.Schema.Types.ObjectId, ref: 'QrCode', default: null },
  registration_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Registration', default: null, index: true },
  registration_code: { type: String, default: null, index: true },
  student_name: { type: String, default: null },
  college_name: { type: String, default: null },
  course: { type: String, default: null },
  qr_token_ref: { type: String, required: true, maxlength: 64 },
  scanner_user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'ScannerUser', default: null, index: true },
  scanner_username: { type: String, default: null },
  counter_name: { type: String, default: null },
  device_info: { type: String, default: null },
  ip_address: { type: String, default: null },
  access_result: {
    type: String,
    required: true,
    enum: ['ACCESS_GRANTED', 'ALREADY_ACCESSED', 'INVALID'],
    index: true,
  },
  reason: { type: String, default: null },
  accessed_at: { type: Date, default: Date.now },
});

applyStandardSchemaOptions(festAccessLogSchema, { timestamps: false });
festAccessLogSchema.index({ accessed_at: -1 });

module.exports = mongoose.model('FestAccessLog', festAccessLogSchema);
