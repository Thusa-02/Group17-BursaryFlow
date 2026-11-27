const express = require('express');
const router = express.Router();
const studentController = require('./student.controller');
const { authenticate } = require('../../middlewares/auth.middleware');
const { authorizeRoles } = require('../../middlewares/role.middleware');
const { ROLES } = require('../../config/constants');

// All student routes require authentication
router.use(authenticate);

// Student self-service profile endpoints
router
  .route('/profile')
  .get(authorizeRoles(ROLES.STUDENT), studentController.getMyProfile)
  .put(authorizeRoles(ROLES.STUDENT), studentController.updateMyProfile);

// Administrative student management endpoints
router
  .route('/')
  .get(
    authorizeRoles(
      ROLES.ADMIN,
      ROLES.WELFARE_OFFICER,
      ROLES.COUNSELLOR,
      ROLES.REGISTRAR,
      ROLES.BURSAR
    ),
    studentController.getAllStudents
  )
  .post(
    authorizeRoles(ROLES.ADMIN, ROLES.WELFARE_OFFICER),
    studentController.createStudent
  );

router
  .route('/:id')
  .get(
    authorizeRoles(
      ROLES.ADMIN,
      ROLES.WELFARE_OFFICER,
      ROLES.COUNSELLOR,
      ROLES.REGISTRAR,
      ROLES.BURSAR,
      ROLES.GN_OFFICER,
      ROLES.DS_OFFICER
    ),
    studentController.getStudentById
  )
  .put(
    authorizeRoles(ROLES.ADMIN, ROLES.WELFARE_OFFICER),
    studentController.updateStudent
  );

module.exports = router;
