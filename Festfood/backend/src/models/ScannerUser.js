const mongoose = require('mongoose');
const { applyStandardSchemaOptions } = require('./base');

const scannerUserSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true, trim: true, maxlength: 80 },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    maxlength: 255,
  },
  full_name: { type: String, required: true, trim: true, maxlength: 160 },
  counter_name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 120,
    default: 'Main Food Counter',
  },
  gate_zone: {
    type: String,
    enum: ['ALL_ZONES', 'FOOD_COURT', 'ENTRY_GATE'],
    default: 'ALL_ZONES',
  },
  password_hash: { type: String, required: true },
  is_active: { type: Boolean, default: true },
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'AdminUser', default: null },
  last_login_at: { type: Date, default: null },
});

applyStandardSchemaOptions(scannerUserSchema);

module.exports = mongoose.model('ScannerUser', scannerUserSchema);
