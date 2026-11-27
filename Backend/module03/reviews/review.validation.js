// module 03 - Review Validations
const mongoose = require('mongoose');

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

/**
 * Validate review access token parameter
 */
const validateTokenParam = (token) => {
  if (!token || typeof token !== 'string' || token.trim().length < 16) {
    return {
      isValid: false,
      error: 'Invalid or missing review access token'
    };
  }
  return { isValid: true };
};

/**
 * Validate document verification input
 */
const validateDocumentVerification = (data = {}) => {
  const errors = [];
  const allowedStatuses = ['VERIFIED', 'REJECTED', 'PENDING'];

  if (!data.status) {
    errors.push('Verification status is required (VERIFIED or REJECTED)');
  } else if (!allowedStatuses.includes(data.status)) {
    errors.push(`Status must be one of: ${allowedStatuses.join(', ')}`);
  }

  if (data.status === 'REJECTED' && (!data.remarks || !String(data.remarks).trim())) {
    errors.push('Remarks/reason is required when rejecting a document');
  }

  return {
    isValid: errors.length === 0,
    errors
  };
};

/**
 * Validate GS recommendation payload
 */
const validateGSRecommendation = (data = {}) => {
  const errors = [];

  if (data.incomeVerification) {
    const iv = data.incomeVerification;
    if (iv.fatherAnnualIncomeVerified !== undefined && Number(iv.fatherAnnualIncomeVerified) < 0) {
      errors.push('Father verified annual income cannot be negative');
    }
    if (iv.motherAnnualIncomeVerified !== undefined && Number(iv.motherAnnualIncomeVerified) < 0) {
      errors.push('Mother verified annual income cannot be negative');
    }
    if (iv.totalAnnualIncomeVerified !== undefined && Number(iv.totalAnnualIncomeVerified) < 0) {
      errors.push('Total verified annual income cannot be negative');
    }
  }

  if (data.documentChecks && !Array.isArray(data.documentChecks)) {
    errors.push('documentChecks must be an array of document verification objects');
  }

  return {
    isValid: errors.length === 0,
    errors
  };
};

/**
 * Validate GS return for correction payload
 */
const validateGSReturn = (data = {}) => {
  const errors = [];
  const reason = data.returnReason || (Array.isArray(data.reasonsForReturn) && data.reasonsForReturn[0]);

  if (!reason || !String(reason).trim()) {
    errors.push('Return reason is required to explain what corrections are needed');
  }

  if (data.rejectedDocumentIds && !Array.isArray(data.rejectedDocumentIds)) {
    errors.push('rejectedDocumentIds must be an array of document IDs');
  }

  return {
    isValid: errors.length === 0,
    errors
  };
};

/**
 * Validate DS recommendation payload
 */
const validateDSRecommendation = (data = {}) => {
  const errors = [];

  if (data.govDocumentRef && typeof data.govDocumentRef !== 'string') {
    errors.push('govDocumentRef must be a string reference number');
  }

  return {
    isValid: errors.length === 0,
    errors
  };
};

/**
 * Validate Rejection payload (for GS or DS)
 */
const validateRejection = (data = {}) => {
  const errors = [];
  const reason = data.rejectionReason || data.reason;

  if (!reason || !String(reason).trim()) {
    errors.push('Rejection reason is required');
  }

  return {
    isValid: errors.length === 0,
    errors
  };
};

module.exports = {
  isValidObjectId,
  validateTokenParam,
  validateDocumentVerification,
  validateGSRecommendation,
  validateGSReturn,
  validateDSRecommendation,
  validateRejection
};
