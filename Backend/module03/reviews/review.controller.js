// module 03 - GS/DS Review Controller
const reviewService = require('./review.service');
const {
  validateTokenParam,
  validateDocumentVerification,
  validateGSRecommendation,
  validateGSReturn,
  validateDSRecommendation,
  validateRejection
} = require('./review.validation');

// =========================================================================
// ======================== TOKEN VERIFICATION =============================
// =========================================================================

/**
 * Verify secure, expiring, single-use token when clicking review links
 */
const verifyReviewToken = async (req, res, next) => {
  try {
    const token = req.query.token || req.params.token || req.body.token;
    const validation = validateTokenParam(token);
    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        message: validation.error
      });
    }

    const result = await reviewService.verifyReviewToken(token);
    res.status(200).json({
      success: true,
      message: 'Review access token verified successfully',
      data: result
    });
  } catch (error) {
    next(error);
  }
};

// =========================================================================
// ======================== GS CONTROLLERS =================================
// =========================================================================

const getGSApplications = async (req, res, next) => {
  try {
    const result = await reviewService.getGSApplications(req.user, req.query);
    res.status(200).json({
      success: true,
      data: result.applications,
      pagination: result.pagination
    });
  } catch (error) {
    next(error);
  }
};

const getApplicationForGSReview = async (req, res, next) => {
  try {
    const result = await reviewService.getApplicationForGSReview(req.user, req.params.id);
    res.status(200).json({
      success: true,
      data: result
    });
  } catch (error) {
    next(error);
  }
};

const verifyDocument = async (req, res, next) => {
  try {
    const validation = validateDocumentVerification(req.body);
    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: validation.errors
      });
    }

    const result = await reviewService.verifyDocument(
      req.user,
      req.params.documentId,
      req.body
    );

    res.status(200).json({
      success: true,
      message: `Document marked as ${req.body.status}`,
      data: result
    });
  } catch (error) {
    next(error);
  }
};

const gsRecommendApplication = async (req, res, next) => {
  try {
    const validation = validateGSRecommendation(req.body);
    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: validation.errors
      });
    }

    const result = await reviewService.gsRecommendApplication(
      req.user,
      req.params.id,
      req.body
    );

    res.status(200).json({
      success: true,
      message: 'Application recommended by GS and routed to proper DS officer with secure review link',
      data: result
    });
  } catch (error) {
    next(error);
  }
};

const gsReturnApplication = async (req, res, next) => {
  try {
    const validation = validateGSReturn(req.body);
    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: validation.errors
      });
    }

    const result = await reviewService.gsReturnApplication(
      req.user,
      req.params.id,
      req.body
    );

    res.status(200).json({
      success: true,
      message: 'Application returned to student for correction with email notification and rectification link',
      data: result
    });
  } catch (error) {
    next(error);
  }
};

const gsRejectApplication = async (req, res, next) => {
  try {
    const validation = validateRejection(req.body);
    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: validation.errors
      });
    }

    const result = await reviewService.gsRejectApplication(
      req.user,
      req.params.id,
      req.body
    );

    res.status(200).json({
      success: true,
      message: 'Application rejected at GS stage',
      data: result
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Trigger / re-send GS review link email for an application
 */
const notifyGsOnSubmission = async (req, res, next) => {
  try {
    const result = await reviewService.notifyGsOnSubmission(req.params.id);
    res.status(200).json({
      success: true,
      message: `Review link email successfully dispatched to GS officer (${result.recipientEmail})`,
      data: result
    });
  } catch (error) {
    next(error);
  }
};

// =========================================================================
// ======================== DS CONTROLLERS =================================
// =========================================================================

const getDSApplications = async (req, res, next) => {
  try {
    const result = await reviewService.getDSApplications(req.user, req.query);
    res.status(200).json({
      success: true,
      data: result.applications,
      pagination: result.pagination
    });
  } catch (error) {
    next(error);
  }
};

const getApplicationForDSReview = async (req, res, next) => {
  try {
    const result = await reviewService.getApplicationForDSReview(req.user, req.params.id);
    res.status(200).json({
      success: true,
      data: result
    });
  } catch (error) {
    next(error);
  }
};

const dsRecommendApplication = async (req, res, next) => {
  try {
    const validation = validateDSRecommendation(req.body);
    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: validation.errors
      });
    }

    const result = await reviewService.dsRecommendApplication(
      req.user,
      req.params.id,
      req.body
    );

    res.status(200).json({
      success: true,
      message: 'Application endorsed and recommended by DS. Forwarded to Welfare Review.',
      data: result
    });
  } catch (error) {
    next(error);
  }
};

const dsRejectApplication = async (req, res, next) => {
  try {
    const validation = validateRejection(req.body);
    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: validation.errors
      });
    }

    const result = await reviewService.dsRejectApplication(
      req.user,
      req.params.id,
      req.body
    );

    res.status(200).json({
      success: true,
      message: 'Application rejected by DS',
      data: result
    });
  } catch (error) {
    next(error);
  }
};

// =========================================================================
// ======================== AUDIT / HISTORY ================================
// =========================================================================

const getApplicationReviewHistory = async (req, res, next) => {
  try {
    const result = await reviewService.getApplicationReviewHistory(
      req.user,
      req.params.applicationId || req.params.id
    );
    res.status(200).json({
      success: true,
      data: result
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  verifyReviewToken,
  getGSApplications,
  getApplicationForGSReview,
  verifyDocument,
  gsRecommendApplication,
  gsReturnApplication,
  gsRejectApplication,
  notifyGsOnSubmission,
  getDSApplications,
  getApplicationForDSReview,
  dsRecommendApplication,
  dsRejectApplication,
  getApplicationReviewHistory
};
