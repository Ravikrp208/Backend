const mongoose = require('mongoose');
const { applyStandardSchemaOptions } = require('./base');

const syncRunSchema = new mongoose.Schema({
  trigger_type: { type: String, required: true, maxlength: 30 },
  sheet_id: { type: String, default: null, maxlength: 120 },
  rows_total: { type: Number, default: 0 },
  rows_imported: { type: Number, default: 0 },
  rows_skipped: { type: Number, default: 0 },
  rows_failed: { type: Number, default: 0 },
  error_message: { type: String, default: null },
  details: { type: mongoose.Schema.Types.Mixed, default: {} },
  triggered_by: { type: mongoose.Schema.Types.ObjectId, ref: 'AdminUser', default: null },
  created_at: { type: Date, default: Date.now },
});

applyStandardSchemaOptions(syncRunSchema, { timestamps: false });
syncRunSchema.index({ created_at: -1 });

module.exports = mongoose.model('SyncRun', syncRunSchema);
