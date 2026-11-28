import mongoose from 'mongoose';

import ApiError from './ApiError.js';

/**
 * Find a document by id that belongs to the given user.
 * Returns 404 (not 403) for other users' resources so ids cannot be probed.
 */
export async function findOwnedOr404(Model, id, ownerId, { label = 'Resource', select } = {}) {
  if (!mongoose.isValidObjectId(id)) throw ApiError.notFound(`${label} not found`);
  const query = Model.findOne({ _id: id, owner: ownerId });
  if (select) query.select(select);
  const doc = await query;
  if (!doc) throw ApiError.notFound(`${label} not found`);
  return doc;
}
