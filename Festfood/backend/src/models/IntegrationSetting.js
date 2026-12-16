const mongoose = require('mongoose');
const { applyStandardSchemaOptions } = require('./base');

const integrationSettingSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, maxlength: 80 },
  config: { type: mongoose.Schema.Types.Mixed, default: {} },
  updated_by: { type: mongoose.Schema.Types.ObjectId, ref: 'AdminUser', default: null },
  updated_at: { type: Date, default: Date.now },
});

applyStandardSchemaOptions(integrationSettingSchema, { timestamps: false });

module.exports = mongoose.model('IntegrationSetting', integrationSettingSchema);
