// Module 03: GS/DS Review & Recommendation Management
const reviewRoutes = require('./reviews/review.routes');
const reviewController = require('./reviews/review.controller');
const reviewService = require('./reviews/review.service');
const reviewEmailService = require('./reviews/review.email.service');
const {
  GsReview,
  DsReview,
  StageTracking,
  GSDivision,
  EmailLog,
  Notification,
  Review,
  REVIEW_DECISION,
  REVIEW_STATUS,
  STAGE_NAMES
} = require('./reviews/review.model');

module.exports = {
  reviewRoutes,
  reviewController,
  reviewService,
  reviewEmailService,
  GsReview,
  DsReview,
  StageTracking,
  GSDivision,
  EmailLog,
  Notification,
  Review,
  REVIEW_DECISION,
  REVIEW_STATUS,
  STAGE_NAMES
};
