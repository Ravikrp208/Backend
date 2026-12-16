function applyStandardSchemaOptions(schema, { timestamps = true } = {}) {
  if (timestamps) {
    schema.set('timestamps', { createdAt: 'created_at', updatedAt: 'updated_at' });
  }

  const transform = (_doc, ret) => {
    if (ret._id !== undefined) {
      ret.id = String(ret._id);
      delete ret._id;
    }
    delete ret.__v;
    return ret;
  };

  schema.set('toJSON', { virtuals: true, transform });
  schema.set('toObject', { virtuals: true, transform });
  return schema;
}

function serializeDoc(doc) {
  if (!doc) return null;
  if (typeof doc.toJSON === 'function') {
    return doc.toJSON();
  }
  const { _id, __v, ...rest } = doc;
  return {
    id: _id ? String(_id) : doc.id,
    ...rest,
  };
}

module.exports = {
  applyStandardSchemaOptions,
  serializeDoc,
};
