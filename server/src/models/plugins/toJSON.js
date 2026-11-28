/**
 * Mongoose plugin that cleans documents before they are sent as JSON:
 *  - exposes `id` instead of `_id`
 *  - removes `__v`
 *  - removes any path marked `private: true` in the schema (e.g. passwordHash)
 */
export default function toJSONPlugin(schema) {
  const privatePaths = Object.keys(schema.paths).filter((p) => schema.paths[p].options?.private);

  schema.set('toJSON', {
    virtuals: true,
    versionKey: false,
    transform(_doc, ret) {
      ret.id = ret._id?.toString();
      delete ret._id;
      for (const path of privatePaths) delete ret[path];
      return ret;
    },
  });
}
