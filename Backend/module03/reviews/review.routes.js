// module 03 - GS/DS Review Routes
const express = require('express');
const router = express.Router();
const reviewController = require('./review.controller');
const { authenticate } = require('../../middlewares/auth.middleware');
const { authorizeRoles } = require('../../middlewares/role.middleware');
const { ROLES } = require('../../config/constants');

// =========================================================================
// ======================== TOKEN VERIFICATION (PUBLIC LINK) ===============
// =========================================================================

// Resolve and verify secure, expiring single-use review token from email link
router.get('/verify-token', reviewController.verifyReviewToken);

// All subsequent operations require valid authentication
router.use(authenticate);

// =========================================================================
// ======================== GS REVIEW ROUTES ===============================
// =========================================================================

// List applications for GS review
router
  .route('/gs/applications')
  .get(
    authorizeRoles(ROLES.GN_OFFICER, 'GS_OFFICER', ROLES.ADMIN),
    reviewController.getGSApplications
  );

// View specific application, documents & review record
router
  .route('/gs/applications/:id')
  .get(
    authorizeRoles(ROLES.GN_OFFICER, 'GS_OFFICER', ROLES.ADMIN),
    reviewController.getApplicationForGSReview
  );

// Check & verify individual document
router
  .route('/gs/documents/:documentId/verify')
  .patch(
    authorizeRoles(ROLES.GN_OFFICER, 'GS_OFFICER', ROLES.ADMIN),
    reviewController.verifyDocument
  );

// Direct shortcut for document verification
router
  .route('/documents/:documentId/verify')
  .patch(
    authorizeRoles(ROLES.GN_OFFICER, 'GS_OFFICER', ROLES.ADMIN),
    reviewController.verifyDocument
  );

// GS Recommends application -> moves to DS_REVIEW and routes secure token email link to DS
router
  .route('/gs/applications/:id/recommend')
  .post(
    authorizeRoles(ROLES.GN_OFFICER, 'GS_OFFICER', ROLES.ADMIN),
    reviewController.gsRecommendApplication
  );

// GS Returns application to student for corrections -> moves to CORRECTION_REQUIRED & emails student
router
  .route('/gs/applications/:id/return')
  .post(
    authorizeRoles(ROLES.GN_OFFICER, 'GS_OFFICER', ROLES.ADMIN),
    reviewController.gsReturnApplication
  );

// GS Rejects application
router
  .route('/gs/applications/:id/reject')
  .post(
    authorizeRoles(ROLES.GN_OFFICER, 'GS_OFFICER', ROLES.ADMIN),
    reviewController.gsRejectApplication
  );

// Trigger / re-send GS review link email
router
  .route('/notify-gs/:id')
  .post(reviewController.notifyGsOnSubmission);

// =========================================================================
// ======================== DS REVIEW ROUTES ===============================
// =========================================================================

// List applications for DS review (recommended by GS)
router
  .route('/ds/applications')
  .get(
    authorizeRoles(ROLES.DS_OFFICER, ROLES.ADMIN),
    reviewController.getDSApplications
  );

// View specific application for DS review
router
  .route('/ds/applications/:id')
  .get(
    authorizeRoles(ROLES.DS_OFFICER, ROLES.ADMIN),
    reviewController.getApplicationForDSReview
  );

// DS Recommends / Endorses application -> sets govVerified = true, forwards to Welfare Review
router
  .route('/ds/applications/:id/recommend')
  .post(
    authorizeRoles(ROLES.DS_OFFICER, ROLES.ADMIN),
    reviewController.dsRecommendApplication
  );

// DS Rejects application
router
  .route('/ds/applications/:id/reject')
  .post(
    authorizeRoles(ROLES.DS_OFFICER, ROLES.ADMIN),
    reviewController.dsRejectApplication
  );

// =========================================================================
// ======================== REVIEW HISTORY / AUDIT =========================
// =========================================================================

router
  .route('/history/:applicationId')
  .get(reviewController.getApplicationReviewHistory);

module.exports = router;
