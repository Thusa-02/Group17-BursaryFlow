// module 03 - Review Models aligned with bursary_management database setup
const mongoose = require('mongoose');

const REVIEW_DECISION = {
  PENDING: 'PENDING',
  RECOMMENDED: 'RECOMMENDED',
  RETURNED: 'RETURNED',
  REJECTED: 'REJECTED'
};

const REVIEW_STATUS = {
  PENDING: 'PENDING',
  IN_PROGRESS: 'IN_PROGRESS',
  COMPLETED: 'COMPLETED'
};

const STAGE_NAMES = {
  SUBMITTED: 'SUBMITTED',
  GS_REVIEW: 'GS_REVIEW',
  DS_REVIEW: 'DS_REVIEW',
  WELFARE_REVIEW: 'WELFARE_REVIEW',
  COUNSELLOR_REVIEW: 'COUNSELLOR_REVIEW',
  BURSAR_REVIEW: 'BURSAR_REVIEW',
  REGISTRAR_REVIEW: 'REGISTRAR_REVIEW',
  COMMITTEE_REVIEW: 'COMMITTEE_REVIEW',
  CORRECTION_REQUIRED: 'CORRECTION_REQUIRED',
  APPROVED: 'APPROVED',
  NOT_APPROVED: 'NOT_APPROVED'
};

// ===================== GS REVIEWS SCHEMA =====================
// Matches collection: 'gs_reviews' (formerly gn_reviews)
const gsReviewSchema = new mongoose.Schema(
  {
    appId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BursaryApplication',
      required: [true, 'Application ID (appId) is required']
    },
    gsDivisionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GSDivision'
    },
    staffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'OfficialStaff'
    },
    decision: {
      type: String,
      enum: Object.values(REVIEW_DECISION),
      default: REVIEW_DECISION.PENDING
    },
    comment: {
      type: String,
      trim: true,
      default: ''
    },
    decisionDate: {
      type: Date,
      default: null
    },
    status: {
      type: String,
      enum: Object.values(REVIEW_STATUS),
      default: REVIEW_STATUS.PENDING
    },
    reviewedAt: {
      type: Date,
      default: null
    },
    // Secure, single-use, time-bound review token
    reviewToken: {
      type: String,
      default: null
    },
    tokenExpiresAt: {
      type: Date,
      default: null
    },
    tokenUsed: {
      type: Boolean,
      default: false
    },
    tokenUsedAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true,
    collection: 'gs_reviews'
  }
);

gsReviewSchema.index({ appId: 1 });
gsReviewSchema.index({ gsDivisionId: 1 });
gsReviewSchema.index({ staffId: 1 });
gsReviewSchema.index({ reviewToken: 1 });

// ===================== DS REVIEWS SCHEMA =====================
// Matches collection: 'ds_reviews'
const dsReviewSchema = new mongoose.Schema(
  {
    appId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BursaryApplication',
      required: [true, 'Application ID (appId) is required']
    },
    dsDivisionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DSDivision'
    },
    staffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'OfficialStaff'
    },
    decision: {
      type: String,
      enum: Object.values(REVIEW_DECISION),
      default: REVIEW_DECISION.PENDING
    },
    comment: {
      type: String,
      trim: true,
      default: ''
    },
    decisionDate: {
      type: Date,
      default: null
    },
    status: {
      type: String,
      enum: Object.values(REVIEW_STATUS),
      default: REVIEW_STATUS.PENDING
    },
    reviewedAt: {
      type: Date,
      default: null
    },
    // Secure, single-use, time-bound review token
    reviewToken: {
      type: String,
      default: null
    },
    tokenExpiresAt: {
      type: Date,
      default: null
    },
    tokenUsed: {
      type: Boolean,
      default: false
    },
    tokenUsedAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true,
    collection: 'ds_reviews'
  }
);

dsReviewSchema.index({ appId: 1 });
dsReviewSchema.index({ dsDivisionId: 1 });
dsReviewSchema.index({ staffId: 1 });
dsReviewSchema.index({ reviewToken: 1 });

// ===================== STAGE TRACKING SCHEMA =====================
// Matches collection: 'stage_tracking'
const stageTrackingSchema = new mongoose.Schema(
  {
    appId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BursaryApplication',
      required: [true, 'Application ID (appId) is required']
    },
    stageName: {
      type: String,
      required: [true, 'Stage name is required'],
      trim: true
    },
    status: {
      type: String,
      enum: Object.values(REVIEW_STATUS),
      default: REVIEW_STATUS.IN_PROGRESS
    },
    remark: {
      type: String,
      trim: true,
      default: ''
    },
    timestamp: {
      type: Date,
      default: Date.now
    }
  },
  {
    timestamps: true,
    collection: 'stage_tracking'
  }
);

stageTrackingSchema.index({ appId: 1, timestamp: -1 });

// ===================== GS DIVISIONS SCHEMA =====================
// Matches collection: 'gs_divisions' (formerly gn_divisions)
const gsDivisionSchema = new mongoose.Schema(
  {
    dsDivisionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DSDivision',
      required: [true, 'DS Division ID is required']
    },
    divisionName: {
      type: String,
      required: [true, 'GS Division name is required'],
      trim: true
    },
    officialEmail: {
      type: String,
      required: [true, 'Official email is required'],
      trim: true,
      lowercase: true
    },
    phoneNumber: {
      type: String,
      trim: true,
      default: ''
    },
    address: {
      type: String,
      trim: true,
      default: ''
    },
    isActive: {
      type: Boolean,
      default: true
    }
  },
  {
    timestamps: true,
    collection: 'gs_divisions'
  }
);

// ===================== EMAIL LOGS SCHEMA =====================
// Matches collection: 'email_logs'
const emailLogSchema = new mongoose.Schema(
  {
    appId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BursaryApplication',
      required: true
    },
    recipientEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true
    },
    emailType: {
      type: String,
      required: true,
      trim: true
    },
    subject: {
      type: String,
      default: ''
    },
    reviewLink: {
      type: String,
      default: ''
    },
    sentAt: {
      type: Date,
      default: Date.now
    },
    status: {
      type: String,
      enum: ['SENT', 'FAILED', 'PENDING'],
      default: 'SENT'
    }
  },
  {
    timestamps: true,
    collection: 'email_logs'
  }
);

emailLogSchema.index({ appId: 1, sentAt: -1 });
emailLogSchema.index({ recipientEmail: 1 });

// ===================== NOTIFICATIONS SCHEMA =====================
// Matches collection: 'notifications'
const notificationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    appId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BursaryApplication',
      required: true
    },
    title: {
      type: String,
      required: true,
      trim: true
    },
    message: {
      type: String,
      required: true,
      trim: true
    },
    type: {
      type: String,
      default: 'APPLICATION'
    },
    link: {
      type: String,
      default: ''
    },
    isRead: {
      type: Boolean,
      default: false
    },
    createdAt: {
      type: Date,
      default: Date.now
    }
  },
  {
    timestamps: true,
    collection: 'notifications'
  }
);

notificationSchema.index({ userId: 1, isRead: 1 });
notificationSchema.index({ appId: 1 });

const GsReview = mongoose.model('GsReview', gsReviewSchema);
const DsReview = mongoose.model('DsReview', dsReviewSchema);
const StageTracking = mongoose.model('StageTracking', stageTrackingSchema);
const GSDivision = mongoose.model('GSDivision', gsDivisionSchema);
const EmailLog = mongoose.model('EmailLog', emailLogSchema);
const Notification = mongoose.model('Notification', notificationSchema);

// Backward compatibility alias
const Review = GsReview;

module.exports = {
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
