const mongoose = require('mongoose');
const { applyStandardSchemaOptions } = require('./base');

const scanLogSchema = new mongoose.Schema({
  qr_code_id: { type: mongoose.Schema.Types.ObjectId, ref: 'QrCode', default: null },
  registration_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Registration', default: null, index: true },
  registration_code: { type: String, default: null, index: true },
  student_name: { type: String, default: null },
  qr_token_ref: { type: String, required: true, maxlength: 64 },
  scanner_user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'ScannerUser', default: null, index: true },
  scanner_username: { type: String, default: null },
  counter_name: { type: String, default: null },
  device_info: { type: String, default: null },
  ip_address: { type: String, default: null },
  idempotency_key: { type: String, default: null },
  scan_result: {
    type: String,
    required: true,
    enum: ['SUCCESS', 'INVALID', 'LIMIT_REACHED'],
    index: true,
  },
  reason: { type: String, default: null },
  scan_number: { type: Number, default: null },
  scanned_at: { type: Date, default: Date.now },
});

applyStandardSchemaOptions(scanLogSchema, { timestamps: false });

scanLogSchema.index({ scanned_at: -1 });
scanLogSchema.index(
  { qr_code_id: 1, idempotency_key: 1 },
  {
    unique: true,
    partialFilterExpression: {
      idempotency_key: { $type: 'string' },
      scan_result: 'SUCCESS',
    },
  }
);

module.exports = mongoose.model('ScanLog', scanLogSchema);
