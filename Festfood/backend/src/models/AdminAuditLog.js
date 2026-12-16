const mongoose = require('mongoose');
const { applyStandardSchemaOptions } = require('./base');

const adminAuditLogSchema = new mongoose.Schema({
  admin_user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'AdminUser', default: null },
  admin_email: { type: String, default: null },
  action: { type: String, required: true, maxlength: 80, index: true },
  target_type: { type: String, required: true, maxlength: 60 },
  target_id: { type: String, default: null, maxlength: 120 },
  details: { type: mongoose.Schema.Types.Mixed, default: {} },
  ip_address: { type: String, default: null },
  created_at: { type: Date, default: Date.now },
});

applyStandardSchemaOptions(adminAuditLogSchema, { timestamps: false });
adminAuditLogSchema.index({ created_at: -1 });

module.exports = mongoose.model('AdminAuditLog', adminAuditLogSchema);
