const mongoose = require('mongoose');
const { applyStandardSchemaOptions } = require('./base');

const userSchema = new mongoose.Schema({
  first_name: { type: String, required: true, trim: true, maxlength: 120 },
  last_name: { type: String, required: true, trim: true, maxlength: 120 },
  full_name: { type: String, required: true, trim: true, maxlength: 240 },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    maxlength: 255,
  },
  mobile_number: { type: String, required: true, trim: true, maxlength: 30, index: true },
  whatsapp_number: { type: String, required: true, trim: true, maxlength: 30 },
  address_location: { type: String, required: true, trim: true, maxlength: 500 },
});

applyStandardSchemaOptions(userSchema);
userSchema.index({ full_name: 'text', email: 'text' });

module.exports = mongoose.model('User', userSchema);
