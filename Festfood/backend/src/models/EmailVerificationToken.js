const mongoose = require('mongoose');
const { applyStandardSchemaOptions } = require('./base');

const emailVerificationTokenSchema = new mongoose.Schema({
  registration_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Registration',
    required: true,
    index: true,
  },
  token_hash: { type: String, required: true, unique: true, length: 64 },
  expires_at: { type: Date, required: true },
  is_revoked: { type: Boolean, default: false },
  access_count: { type: Number, default: 0 },
  last_accessed_at: { type: Date, default: null },
  created_at: { type: Date, default: Date.now },
});

applyStandardSchemaOptions(emailVerificationTokenSchema, { timestamps: false });

module.exports = mongoose.model('EmailVerificationToken', emailVerificationTokenSchema);
