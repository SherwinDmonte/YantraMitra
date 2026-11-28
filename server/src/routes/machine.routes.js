import { Router } from 'express';

import {
  createMachine,
  deleteMachine,
  getMachine,
  listMachines,
  updateMachine,
} from '../controllers/machine.controller.js';
import { protect } from '../middleware/auth.js';
import validate from '../middleware/validate.js';
import {
  createMachineSchema,
  idParamSchema,
  listMachinesQuerySchema,
  updateMachineSchema,
} from '../validators/machine.validators.js';

const router = Router();

router.use(protect); // every machine route requires a signed-in user

router
  .route('/')
  .get(validate({ query: listMachinesQuerySchema }), listMachines)
  .post(validate({ body: createMachineSchema }), createMachine);

router
  .route('/:id')
  .get(validate({ params: idParamSchema }), getMachine)
  .put(validate({ params: idParamSchema, body: updateMachineSchema }), updateMachine)
  .delete(validate({ params: idParamSchema }), deleteMachine);

export default router;
