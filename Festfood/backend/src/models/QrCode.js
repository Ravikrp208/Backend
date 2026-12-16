const mongoose = require('mongoose');
const { applyStandardSchemaOptions } = require('./base');

const qrCodeSchema = new mongoose.Schema({
  registration_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Registration',
    required: true,
    unique: true,
  },
  token_hash: { type: String, required: true, unique: true, length: 64 },
  token_ciphertext: { type: String, required: true },
  token_preview: { type: String, required: true, maxlength: 32 },
  scan_count: { type: Number, default: 0, min: 0 },
  max_scans: { type: Number, default: 3, min: 1, max: 20 },
  is_active: { type: Boolean, default: true },
  status: {
    type: String,
    enum: ['ACTIVE', 'EXHAUSTED', 'REVOKED'],
    default: 'ACTIVE',
    index: true,
  },
  last_scanned_at: { type: Date, default: null },
  exhausted_at: { type: Date, default: null },
  revoked_at: { type: Date, default: null },
  revocation_reason: { type: String, default: null },
  fest_access_granted: { type: Boolean, default: false, index: true },
  fest_access_at: { type: Date, default: null },
  fest_access_by: { type: mongoose.Schema.Types.ObjectId, ref: 'ScannerUser', default: null },
});

applyStandardSchemaOptions(qrCodeSchema);

module.exports = mongoose.model('QrCode', qrCodeSchema);
