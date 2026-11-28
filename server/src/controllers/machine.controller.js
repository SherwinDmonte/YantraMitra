import { Document, Machine, TroubleshootingSession } from '../models/index.js';
import ApiError from '../utils/ApiError.js';
import { findOwnedOr404 } from '../utils/ownership.js';
import { escapeRegex, paginationMeta } from '../utils/query.js';
import { sendSuccess } from '../utils/response.js';

const SORTS = {
  newest: { createdAt: -1 },
  oldest: { createdAt: 1 },
  name: { name: 1, manufacturer: 1, model: 1 },
  manufacturer: { manufacturer: 1, model: 1 },
};

/** Map a duplicate-serial error to a clear field error. */
function rethrowDuplicateSerial(err) {
  if (err?.code === 11000 && err.keyPattern?.serialNumber) {
    throw ApiError.conflict('You already have a machine with this serial number');
  }
  throw err;
}

/** POST /api/machines */
export async function createMachine(req, res) {
  const data = { ...req.body, owner: req.user._id };
  if (data.category !== 'other') delete data.customCategory;
  if (data.ageYears === null) delete data.ageYears;

  const machine = await Machine.create(data).catch(rethrowDuplicateSerial);
  return sendSuccess(res, { machine }, { status: 201, message: 'Machine added' });
}

/** GET /api/machines?page&limit&category&search&sort */
export async function listMachines(req, res) {
  const { page, limit, category, search, sort } = req.validated.query;

  const filter = { owner: req.user._id };
  if (category) filter.category = category;
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [
      { name: rx },
      { manufacturer: rx },
      { model: rx },
      { serialNumber: rx },
      { location: rx },
    ];
  }

  const [machines, total] = await Promise.all([
    Machine.find(filter)
      .sort(SORTS[sort])
      .skip((page - 1) * limit)
      .limit(limit),
    Machine.countDocuments(filter),
  ]);

  // Number of troubleshooting sessions per machine on this page.
  const ids = machines.map((m) => m._id);
  const counts = await TroubleshootingSession.aggregate([
    { $match: { owner: req.user._id, machine: { $in: ids } } },
    { $group: { _id: '$machine', count: { $sum: 1 }, lastAt: { $max: '$lastActivityAt' } } },
  ]);
  const byId = new Map(counts.map((c) => [c._id.toString(), c]));

  const items = machines.map((m) => {
    const stats = byId.get(m._id.toString());
    return {
      ...m.toJSON(),
      sessionCount: stats?.count ?? 0,
      lastTroubleshootedAt: stats?.lastAt ?? null,
    };
  });

  return sendSuccess(res, { machines: items, pagination: paginationMeta({ page, limit, total }) });
}

/** GET /api/machines/:id — machine with its linked sessions and documents. */
export async function getMachine(req, res) {
  const machine = await findOwnedOr404(Machine, req.params.id, req.user._id, { label: 'Machine' });

  const [sessions, sessionCount, documents] = await Promise.all([
    TroubleshootingSession.find({ owner: req.user._id, machine: machine._id })
      .sort({ lastActivityAt: -1 })
      .limit(10)
      .select('title errorCode problemDescription status lastActivityAt createdAt report'),
    TroubleshootingSession.countDocuments({ owner: req.user._id, machine: machine._id }),
    Document.find({ owner: req.user._id, machine: machine._id })
      .sort({ createdAt: -1 })
      .limit(10)
      .select('title docType status revision createdAt'),
  ]);

  return sendSuccess(res, { machine, sessions, sessionCount, documents });
}

/** PUT /api/machines/:id — partial update; `null` clears optional fields. */
export async function updateMachine(req, res) {
  const machine = await findOwnedOr404(Machine, req.params.id, req.user._id, { label: 'Machine' });

  for (const [key, value] of Object.entries(req.body)) {
    machine.set(key, value === null ? undefined : value);
  }
  if (machine.category !== 'other') machine.set('customCategory', undefined);

  await machine.save().catch(rethrowDuplicateSerial);
  return sendSuccess(res, { machine }, { message: 'Machine updated' });
}

/**
 * DELETE /api/machines/:id
 * Linked sessions keep their machine snapshot (so history stays intact) and are
 * simply unlinked; linked documents are unlinked but not deleted.
 */
export async function deleteMachine(req, res) {
  const machine = await findOwnedOr404(Machine, req.params.id, req.user._id, { label: 'Machine' });

  const [sessions, documents] = await Promise.all([
    TroubleshootingSession.updateMany(
      { owner: req.user._id, machine: machine._id },
      { $unset: { machine: 1 } },
    ),
    Document.updateMany({ owner: req.user._id, machine: machine._id }, { $unset: { machine: 1 } }),
  ]);
  await machine.deleteOne();

  return sendSuccess(
    res,
    {
      id: machine.id,
      unlinkedSessions: sessions.modifiedCount,
      unlinkedDocuments: documents.modifiedCount,
    },
    { message: 'Machine deleted' },
  );
}
