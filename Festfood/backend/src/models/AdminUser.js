const mongoose = require('mongoose');
const { applyStandardSchemaOptions } = require('./base');

const adminUserSchema = new mongoose.Schema({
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
  password_hash: { type: String, required: true },
  role_level: {
    type: String,
    enum: ['SUPER_ADMIN', 'COORDINATOR'],
    default: 'SUPER_ADMIN',
  },
  is_active: { type: Boolean, default: true },
  last_login_at: { type: Date, default: null },
});

applyStandardSchemaOptions(adminUserSchema);

module.exports = mongoose.model('AdminUser', adminUserSchema);
