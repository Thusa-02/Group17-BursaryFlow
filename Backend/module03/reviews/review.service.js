// module 03 - GS/DS Review Service
const {
  GsReview,
  DsReview,
  StageTracking,
  GSDivision,
  EmailLog,
  REVIEW_DECISION,
  REVIEW_STATUS,
  STAGE_NAMES
} = require('./review.model');
const {
  BursaryApplication,
  APPLICATION_STATUS
} = require('../../module02/applications/application.model');
const {
  ApplicationDocument,
  DOCUMENT_VERIFICATION_STATUS
} = require('../../module02/documents/document.model');
const {
  OfficialStaff,
  DSDivision
} = require('../../module1/gsds/gsds.model');
const { ROLES, normalizeRole } = require('../../config/constants');
const reviewEmailService = require('./review.email.service');

class ReviewService {
  /**
   * Helper to retrieve official staff profile and division for the logged-in user
   */
  async getStaffProfile(userId, expectedDivisionType = null) {
    const filter = { userId, isActive: true };
    if (expectedDivisionType) {
      if (expectedDivisionType === 'GS' || expectedDivisionType === 'GN') {
        filter.divisionType = { $in: ['GS', 'GN'] };
      } else {
        filter.divisionType = expectedDivisionType;
      }
    }
    return await OfficialStaff.findOne(filter);
  }

  /**
   * Verify secure, single-use, expiring review access token
   * Validates token authenticity, expiration, and ensures it hasn't been used yet
   */
  async verifyReviewToken(token) {
    if (!token || typeof token !== 'string') {
      const error = new Error('Invalid or missing review access token');
      error.statusCode = 400;
      throw error;
    }

    // Check GsReview records first
    let stage = 'GS_REVIEW';
    let reviewRecord = await GsReview.findOne({ reviewToken: token });

    // If not found in GsReview, check DsReview records
    if (!reviewRecord) {
      reviewRecord = await DsReview.findOne({ reviewToken: token });
      if (reviewRecord) {
        stage = 'DS_REVIEW';
      }
    }

    if (!reviewRecord) {
      const error = new Error('Access denied: Invalid or unrecognized review access token');
      error.statusCode = 404;
      throw error;
    }

    // Check if token has already been consumed
    if (reviewRecord.tokenUsed) {
      const error = new Error(
        'This single-use review link has already been used and is no longer valid. The action was already submitted.'
      );
      error.statusCode = 410;
      throw error;
    }

    // Check if token has expired
    if (reviewRecord.tokenExpiresAt && new Date() > new Date(reviewRecord.tokenExpiresAt)) {
      const error = new Error(
        'This review link has expired (validity period exceeded). Please request a new review link.'
      );
      error.statusCode = 410;
      throw error;
    }

    // Verify application existence and current workflow status
    const application = await BursaryApplication.findById(reviewRecord.appId)
      .populate('studentId', 'admissionNumber registrationNo nameWithInitials fullName faculty degreeProgram currentYear nic contactNumber email')
      .populate('gsDivisionId', 'divisionName officialEmail phoneNumber address')
      .populate('dsDivisionId', 'divisionName officialEmail phoneNumber address');

    if (!application) {
      const error = new Error('Bursary application associated with this token was not found');
      error.statusCode = 404;
      throw error;
    }

    // Validate workflow stage eligibility
    if (stage === 'GS_REVIEW') {
      const eligibleStatuses = [APPLICATION_STATUS.SUBMITTED, APPLICATION_STATUS.GS_REVIEW];
      if (!eligibleStatuses.includes(application.status)) {
        const error = new Error(
          `Application is currently in status '${application.status}' and is not available for Grama Sevaka review.`
        );
        error.statusCode = 400;
        throw error;
      }
    } else if (stage === 'DS_REVIEW') {
      if (application.status !== APPLICATION_STATUS.DS_REVIEW) {
        const error = new Error(
          `Application is currently in status '${application.status}' and is not available for Divisional Secretariat endorsement.`
        );
        error.statusCode = 400;
        throw error;
      }
    }

    const [documents, stages] = await Promise.all([
      ApplicationDocument.find({
        $or: [{ applicationId: application._id }, { appId: application._id }]
      }).sort({ uploadedAt: 1 }),
      StageTracking.find({ appId: application._id }).sort({ timestamp: -1 })
    ]);

    return {
      valid: true,
      stage,
      token,
      tokenExpiresAt: reviewRecord.tokenExpiresAt,
      applicationId: application._id,
      application,
      documents,
      reviewRecord,
      stageHistory: stages
    };
  }

  /**
   * Send / Re-send review link to the proper GS officer for a submitted application
   */
  async notifyGsOnSubmission(applicationId) {
    return await reviewEmailService.sendGsReviewLink(applicationId);
  }

  // =========================================================================
  // ======================== GS REVIEW METHODS ==============================
  // =========================================================================

  /**
   * List applications assigned to GS Officer's GS division
   */
  async getGSApplications(user, query = {}) {
    const userRole = normalizeRole(user.role);
    const filter = {};

    if (userRole !== ROLES.ADMIN) {
      const staff = await this.getStaffProfile(user.userId, 'GS');
      if (!staff || !staff.divisionId) {
        const error = new Error('No active Grama Sevaka division assignment found for this account');
        error.statusCode = 403;
        throw error;
      }
      filter.gsDivisionId = staff.divisionId;
    } else if (query.gsDivisionId) {
      filter.gsDivisionId = query.gsDivisionId;
    }

    if (query.status) {
      filter.status = query.status;
    } else {
      filter.status = {
        $in: [APPLICATION_STATUS.GS_REVIEW, APPLICATION_STATUS.SUBMITTED]
      };
    }

    if (query.academicYear) {
      filter.academicYear = query.academicYear;
    }

    const page = Math.max(1, parseInt(query.page) || 1);
    const limit = Math.max(1, Math.min(100, parseInt(query.limit) || 20));
    const skip = (page - 1) * limit;

    const [applications, total] = await Promise.all([
      BursaryApplication.find(filter)
        .populate('studentId', 'admissionNumber registrationNo nameWithInitials fullName faculty degreeProgram currentYear nic contactNumber')
        .populate('gsDivisionId', 'divisionName officialEmail phoneNumber')
        .populate('dsDivisionId', 'divisionName officialEmail phoneNumber')
        .sort({ submittedAt: 1, applicationDate: 1 })
        .skip(skip)
        .limit(limit),
      BursaryApplication.countDocuments(filter)
    ]);

    const applicationIds = applications.map(app => app._id);

    const [docs, gsReviews] = await Promise.all([
      ApplicationDocument.find({
        $or: [
          { applicationId: { $in: applicationIds } },
          { appId: { $in: applicationIds } }
        ]
      }),
      GsReview.find({ appId: { $in: applicationIds } })
    ]);

    const enriched = applications.map(app => {
      const appIdStr = app._id.toString();
      const appDocs = docs.filter(
        d => (d.applicationId && d.applicationId.toString() === appIdStr) ||
             (d.appId && d.appId.toString() === appIdStr)
      );
      const verifiedCount = appDocs.filter(d => d.verificationStatus === DOCUMENT_VERIFICATION_STATUS.VERIFIED).length;
      const rejectedCount = appDocs.filter(d => d.verificationStatus === DOCUMENT_VERIFICATION_STATUS.REJECTED).length;
      const pendingCount = appDocs.filter(d => d.verificationStatus === DOCUMENT_VERIFICATION_STATUS.PENDING).length;

      const reviewRecord = gsReviews.find(r => r.appId.toString() === appIdStr);

      return {
        ...app.toObject(),
        gsReview: reviewRecord || null,
        documentsSummary: {
          total: appDocs.length,
          verified: verifiedCount,
          rejected: rejectedCount,
          pending: pendingCount
        }
      };
    });

    return {
      applications: enriched,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    };
  }

  /**
   * Get application details, all attached documents, and previous review history for GS
   */
  async getApplicationForGSReview(user, applicationId) {
    const application = await BursaryApplication.findById(applicationId)
      .populate('studentId', 'admissionNumber registrationNo nameWithInitials fullName faculty degreeProgram currentYear nic contactNumber email')
      .populate('gsDivisionId', 'divisionName officialEmail phoneNumber address')
      .populate('dsDivisionId', 'divisionName officialEmail phoneNumber address');

    if (!application) {
      const error = new Error('Bursary application not found');
      error.statusCode = 404;
      throw error;
    }

    const userRole = normalizeRole(user.role);
    if (userRole !== ROLES.ADMIN) {
      const staff = await this.getStaffProfile(user.userId, 'GS');
      if (!staff || !staff.divisionId) {
        const error = new Error('Access denied: No active GS division assignment found');
        error.statusCode = 403;
        throw error;
      }

      if (
        application.gsDivisionId &&
        application.gsDivisionId._id.toString() !== staff.divisionId.toString()
      ) {
        const error = new Error('Access denied: Application is not under your assigned GS division');
        error.statusCode = 403;
        throw error;
      }
    }

    const [documents, gsReview, stages] = await Promise.all([
      ApplicationDocument.find({
        $or: [{ applicationId: application._id }, { appId: application._id }]
      }).sort({ uploadedAt: 1 }),
      GsReview.findOne({ appId: application._id }).populate('staffId', 'officialEmail role contactNo'),
      StageTracking.find({ appId: application._id }).sort({ timestamp: -1 })
    ]);

    return {
      application,
      documents,
      gsReview: gsReview || null,
      stageHistory: stages
    };
  }

  /**
   * GS checks/verifies an individual uploaded document
   */
  async verifyDocument(user, documentId, verificationData) {
    const document = await ApplicationDocument.findById(documentId);
    if (!document) {
      const error = new Error('Document not found');
      error.statusCode = 404;
      throw error;
    }

    const appId = document.applicationId || document.appId;
    const application = await BursaryApplication.findById(appId);
    if (!application) {
      const error = new Error('Associated bursary application not found');
      error.statusCode = 404;
      throw error;
    }

    // Check status: document verification is only permitted while in submission or GS review
    const allowedStatuses = [APPLICATION_STATUS.SUBMITTED, APPLICATION_STATUS.GS_REVIEW];
    if (!allowedStatuses.includes(application.status)) {
      const error = new Error(`Cannot verify documents while application is in '${application.status}' status`);
      error.statusCode = 400;
      throw error;
    }

    const userRole = normalizeRole(user.role);
    if (userRole !== ROLES.ADMIN) {
      const staff = await this.getStaffProfile(user.userId, 'GS');
      if (
        !staff ||
        !staff.divisionId ||
        (application.gsDivisionId && application.gsDivisionId.toString() !== staff.divisionId.toString())
      ) {
        const error = new Error('Access denied: You can only verify documents within your assigned GS division');
        error.statusCode = 403;
        throw error;
      }
    }

    document.verificationStatus = verificationData.status;
    if (verificationData.remarks) {
      document.otherDescription = verificationData.remarks;
    }
    await document.save();

    return {
      document,
      applicationId: application._id
    };
  }

  /**
   * GS recommends an application:
   * - Validates all documents
   * - Sets status to DS_REVIEW
   * - Marks GS review token as used
   * - Updates gs_reviews & stage_tracking
   * - Generates secure token & routes email to proper DS officer
   */
  async gsRecommendApplication(user, applicationId, reviewData = {}) {
    const application = await BursaryApplication.findById(applicationId);
    if (!application) {
      const error = new Error('Bursary application not found');
      error.statusCode = 404;
      throw error;
    }

    const eligibleStatuses = [APPLICATION_STATUS.GS_REVIEW, APPLICATION_STATUS.SUBMITTED];
    if (!eligibleStatuses.includes(application.status)) {
      const error = new Error(
        `Application cannot be recommended in status '${application.status}'. Eligible statuses: ${eligibleStatuses.join(', ')}`
      );
      error.statusCode = 400;
      throw error;
    }

    const userRole = normalizeRole(user.role);
    let staff = null;

    if (userRole !== ROLES.ADMIN) {
      staff = await this.getStaffProfile(user.userId, 'GS');
      if (!staff || !staff.divisionId) {
        const error = new Error('Access denied: No active GS division assignment found');
        error.statusCode = 403;
        throw error;
      }
      if (application.gsDivisionId && application.gsDivisionId.toString() !== staff.divisionId.toString()) {
        const error = new Error('Access denied: Application is not under your assigned GS division');
        error.statusCode = 403;
        throw error;
      }
    }

    // Check document verification status: cannot recommend if any document is REJECTED
    const documents = await ApplicationDocument.find({
      $or: [{ applicationId: application._id }, { appId: application._id }]
    });
    const rejectedDocs = documents.filter(d => d.verificationStatus === DOCUMENT_VERIFICATION_STATUS.REJECTED);
    if (rejectedDocs.length > 0) {
      const error = new Error(
        `Cannot recommend application: ${rejectedDocs.length} document(s) are marked REJECTED. Please return the application for correction or verify the documents.`
      );
      error.statusCode = 400;
      throw error;
    }

    // Auto-verify all pending documents upon recommendation
    if (reviewData.autoVerifyPending !== false) {
      await ApplicationDocument.updateMany(
        {
          $or: [{ applicationId: application._id }, { appId: application._id }],
          verificationStatus: DOCUMENT_VERIFICATION_STATUS.PENDING
        },
        {
          $set: { verificationStatus: DOCUMENT_VERIFICATION_STATUS.VERIFIED }
        }
      );
    }

    // Advance Application Status to DS_REVIEW
    application.status = APPLICATION_STATUS.DS_REVIEW;
    const comment = reviewData.comment || reviewData.remarks || 'Recommended after document and income verification';
    const prefix = `[GS Recommendation (${new Date().toLocaleDateString()})]: `;
    application.officerNotes = application.officerNotes
      ? `${application.officerNotes}\n${prefix}${comment}`
      : `${prefix}${comment}`;
    await application.save();

    // 1. Update GsReview record and mark single-use token as consumed
    const gsReview = await GsReview.findOneAndUpdate(
      { appId: application._id },
      {
        $set: {
          appId: application._id,
          gsDivisionId: staff ? staff.divisionId : application.gsDivisionId,
          staffId: staff ? staff._id : null,
          decision: REVIEW_DECISION.RECOMMENDED,
          comment,
          decisionDate: new Date(),
          status: REVIEW_STATUS.COMPLETED,
          reviewedAt: new Date(),
          tokenUsed: true,
          tokenUsedAt: new Date()
        }
      },
      { upsert: true, new: true }
    );

    // 2. Update stage tracking
    await StageTracking.updateMany(
      { appId: application._id, stageName: 'GS_REVIEW' },
      { $set: { status: REVIEW_STATUS.COMPLETED, remark: 'Recommended by GS officer' } }
    );

    await StageTracking.create({
      appId: application._id,
      stageName: 'DS_REVIEW',
      status: REVIEW_STATUS.PENDING,
      remark: 'Waiting for DS review and recommendation',
      timestamp: new Date()
    });

    // 3. ROUTE SECURE TOKEN LINK VIA EMAIL TO PROPER DS OFFICER
    let dsEmailResult = null;
    try {
      dsEmailResult = await reviewEmailService.sendDsReviewLink(application._id, comment);
    } catch (emailErr) {
      console.error('[Module 03] Notice: Error routing review email link to DS:', emailErr.message);
    }

    return {
      application,
      gsReview,
      dsReviewToken: dsEmailResult ? dsEmailResult.token : null,
      routedToDsEmail: dsEmailResult ? {
        recipientEmail: dsEmailResult.recipientEmail,
        reviewLink: dsEmailResult.reviewLink,
        token: dsEmailResult.token
      } : null
    };
  }

  /**
   * GS returns an application for student correction:
   * - Sets status to CORRECTION_REQUIRED
   * - Marks rejected documents
   * - Marks GS review token as used
   * - SENDS RETURN EMAIL TO STUDENT WITH RECTIFICATION LINK & REMARKS
   */
  async gsReturnApplication(user, applicationId, returnData = {}) {
    const application = await BursaryApplication.findById(applicationId);
    if (!application) {
      const error = new Error('Bursary application not found');
      error.statusCode = 404;
      throw error;
    }

    const eligibleStatuses = [APPLICATION_STATUS.GS_REVIEW, APPLICATION_STATUS.SUBMITTED];
    if (!eligibleStatuses.includes(application.status)) {
      const error = new Error(`Application cannot be returned in status '${application.status}'`);
      error.statusCode = 400;
      throw error;
    }

    const userRole = normalizeRole(user.role);
    let staff = null;

    if (userRole !== ROLES.ADMIN) {
      staff = await this.getStaffProfile(user.userId, 'GS');
      if (!staff || !staff.divisionId) {
        const error = new Error('Access denied: No active GS division assignment found');
        error.statusCode = 403;
        throw error;
      }
      if (application.gsDivisionId && application.gsDivisionId.toString() !== staff.divisionId.toString()) {
        const error = new Error('Access denied: Application is not under your assigned GS division');
        error.statusCode = 403;
        throw error;
      }
    }

    const returnReason = returnData.returnReason || returnData.comment || returnData.remarks;

    // Mark specified documents as REJECTED if provided
    if (Array.isArray(returnData.rejectedDocumentIds) && returnData.rejectedDocumentIds.length > 0) {
      await ApplicationDocument.updateMany(
        {
          _id: { $in: returnData.rejectedDocumentIds },
          $or: [{ applicationId: application._id }, { appId: application._id }]
        },
        {
          $set: {
            verificationStatus: DOCUMENT_VERIFICATION_STATUS.REJECTED,
            otherDescription: returnReason
          }
        }
      );
    }

    // Transition status to CORRECTION_REQUIRED
    application.status = APPLICATION_STATUS.CORRECTION_REQUIRED;
    const noteEntry = `[GS Returned for Correction (${new Date().toLocaleDateString()})]: ${returnReason}`;
    application.officerNotes = application.officerNotes
      ? `${application.officerNotes}\n${noteEntry}`
      : noteEntry;
    await application.save();

    // Update GsReview in 'gs_reviews' and mark single-use token as consumed
    const gsReview = await GsReview.findOneAndUpdate(
      { appId: application._id },
      {
        $set: {
          appId: application._id,
          gsDivisionId: staff ? staff.divisionId : application.gsDivisionId,
          staffId: staff ? staff._id : null,
          decision: REVIEW_DECISION.RETURNED,
          comment: returnReason,
          decisionDate: new Date(),
          status: REVIEW_STATUS.COMPLETED,
          reviewedAt: new Date(),
          tokenUsed: true,
          tokenUsedAt: new Date()
        }
      },
      { upsert: true, new: true }
    );

    // Update stage tracking
    await StageTracking.create({
      appId: application._id,
      stageName: 'CORRECTION_REQUIRED',
      status: REVIEW_STATUS.IN_PROGRESS,
      remark: returnReason,
      timestamp: new Date()
    });

    // Send return email with direct rectification link to student
    let studentEmailResult = null;
    try {
      studentEmailResult = await reviewEmailService.sendStudentReturnEmail(
        application._id,
        returnReason,
        'GS_REVIEW'
      );
    } catch (emailErr) {
      console.error('[Module 03] Notice: Error sending return email to student:', emailErr.message);
    }

    return {
      application,
      gsReview,
      notifiedStudent: studentEmailResult ? {
        recipientEmail: studentEmailResult.recipientEmail,
        editLink: studentEmailResult.editLink
      } : null
    };
  }

  /**
   * GS rejects an application
   */
  async gsRejectApplication(user, applicationId, rejectData = {}) {
    const application = await BursaryApplication.findById(applicationId);
    if (!application) {
      const error = new Error('Bursary application not found');
      error.statusCode = 404;
      throw error;
    }

    const reason = rejectData.rejectionReason || rejectData.reason || rejectData.comment || 'Application not recommended by GS';

    application.status = APPLICATION_STATUS.NOT_APPROVED;
    const note = `[GS Rejected (${new Date().toLocaleDateString()})]: ${reason}`;
    application.officerNotes = application.officerNotes ? `${application.officerNotes}\n${note}` : note;
    await application.save();

    const gsReview = await GsReview.findOneAndUpdate(
      { appId: application._id },
      {
        $set: {
          appId: application._id,
          decision: REVIEW_DECISION.REJECTED,
          comment: reason,
          decisionDate: new Date(),
          status: REVIEW_STATUS.COMPLETED,
          reviewedAt: new Date(),
          tokenUsed: true,
          tokenUsedAt: new Date()
        }
      },
      { upsert: true, new: true }
    );

    await StageTracking.create({
      appId: application._id,
      stageName: 'NOT_APPROVED',
      status: REVIEW_STATUS.COMPLETED,
      remark: reason,
      timestamp: new Date()
    });

    return {
      application,
      gsReview
    };
  }

  // =========================================================================
  // ======================== DS REVIEW METHODS ==============================
  // =========================================================================

  /**
   * List applications assigned to DS Officer's DS division (recommended by GS)
   */
  async getDSApplications(user, query = {}) {
    const userRole = normalizeRole(user.role);
    const filter = {};

    if (userRole !== ROLES.ADMIN) {
      const staff = await this.getStaffProfile(user.userId, 'DS');
      if (!staff || !staff.divisionId) {
        const error = new Error('No active Divisional Secretariat assignment found for this account');
        error.statusCode = 403;
        throw error;
      }
      filter.dsDivisionId = staff.divisionId;
    } else if (query.dsDivisionId) {
      filter.dsDivisionId = query.dsDivisionId;
    }

    // DS can only review applications in DS_REVIEW status
    if (query.status) {
      filter.status = query.status;
    } else {
      filter.status = APPLICATION_STATUS.DS_REVIEW;
    }

    if (query.academicYear) {
      filter.academicYear = query.academicYear;
    }

    const page = Math.max(1, parseInt(query.page) || 1);
    const limit = Math.max(1, Math.min(100, parseInt(query.limit) || 20));
    const skip = (page - 1) * limit;

    const [applications, total] = await Promise.all([
      BursaryApplication.find(filter)
        .populate('studentId', 'admissionNumber registrationNo nameWithInitials fullName faculty degreeProgram currentYear nic contactNumber')
        .populate('gsDivisionId', 'divisionName officialEmail phoneNumber')
        .populate('dsDivisionId', 'divisionName officialEmail phoneNumber')
        .sort({ submittedAt: 1, applicationDate: 1 })
        .skip(skip)
        .limit(limit),
      BursaryApplication.countDocuments(filter)
    ]);

    const applicationIds = applications.map(app => app._id);

    const [gsReviews, dsReviews] = await Promise.all([
      GsReview.find({ appId: { $in: applicationIds } }),
      DsReview.find({ appId: { $in: applicationIds } })
    ]);

    const enriched = applications.map(app => {
      const appIdStr = app._id.toString();
      const gsReview = gsReviews.find(r => r.appId.toString() === appIdStr);
      const dsReview = dsReviews.find(r => r.appId.toString() === appIdStr);

      return {
        ...app.toObject(),
        gsReview: gsReview || null,
        dsReview: dsReview || null
      };
    });

    return {
      applications: enriched,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    };
  }

  /**
   * Get application details for DS review, including GS recommendation and documents
   */
  async getApplicationForDSReview(user, applicationId) {
    const application = await BursaryApplication.findById(applicationId)
      .populate('studentId', 'admissionNumber registrationNo nameWithInitials fullName faculty degreeProgram currentYear nic contactNumber email')
      .populate('gsDivisionId', 'divisionName officialEmail phoneNumber address')
      .populate('dsDivisionId', 'divisionName officialEmail phoneNumber address');

    if (!application) {
      const error = new Error('Bursary application not found');
      error.statusCode = 404;
      throw error;
    }

    // Enforce workflow status
    if (application.status !== APPLICATION_STATUS.DS_REVIEW) {
      const error = new Error(
        `Application is in status '${application.status}' and is not available for DS review. Expected: '${APPLICATION_STATUS.DS_REVIEW}'`
      );
      error.statusCode = 400;
      throw error;
    }

    const userRole = normalizeRole(user.role);
    if (userRole !== ROLES.ADMIN) {
      const staff = await this.getStaffProfile(user.userId, 'DS');
      if (!staff || !staff.divisionId) {
        const error = new Error('Access denied: No active DS division assignment found');
        error.statusCode = 403;
        throw error;
      }
      if (
        application.dsDivisionId &&
        application.dsDivisionId._id.toString() !== staff.divisionId.toString()
      ) {
        const error = new Error('Access denied: Application is not under your assigned DS division');
        error.statusCode = 403;
        throw error;
      }
    }

    const [documents, gsReview, dsReview, stages] = await Promise.all([
      ApplicationDocument.find({
        $or: [{ applicationId: application._id }, { appId: application._id }]
      }).sort({ uploadedAt: 1 }),
      GsReview.findOne({ appId: application._id }),
      DsReview.findOne({ appId: application._id }),
      StageTracking.find({ appId: application._id }).sort({ timestamp: -1 })
    ]);

    return {
      application,
      documents,
      gsReview: gsReview || null,
      dsReview: dsReview || null,
      stageHistory: stages
    };
  }

  /**
   * DS endorses and recommends an application:
   * - Adds remarks and submits recommendation
   * - Advances status to WELFARE_REVIEW
   * - Marks DS single-use token as used
   * - Sets govVerified = true, govVerifiedDate, govDocumentRef
   * - Note: DS does not return applications to students
   */
  async dsRecommendApplication(user, applicationId, reviewData = {}) {
    const application = await BursaryApplication.findById(applicationId);
    if (!application) {
      const error = new Error('Bursary application not found');
      error.statusCode = 404;
      throw error;
    }

    if (application.status !== APPLICATION_STATUS.DS_REVIEW) {
      const error = new Error(
        `Application cannot be recommended by DS in status '${application.status}'. Application must be in '${APPLICATION_STATUS.DS_REVIEW}'`
      );
      error.statusCode = 400;
      throw error;
    }

    const userRole = normalizeRole(user.role);
    let staff = null;

    if (userRole !== ROLES.ADMIN) {
      staff = await this.getStaffProfile(user.userId, 'DS');
      if (!staff || !staff.divisionId) {
        const error = new Error('Access denied: No active DS division assignment found');
        error.statusCode = 403;
        throw error;
      }
      if (application.dsDivisionId && application.dsDivisionId.toString() !== staff.divisionId.toString()) {
        const error = new Error('Access denied: Application is not under your assigned DS division');
        error.statusCode = 403;
        throw error;
      }
    }

    const comment = reviewData.comment || reviewData.remarks || 'Endorsed and recommended by Divisional Secretariat';

    application.status = APPLICATION_STATUS.WELFARE_REVIEW;
    application.govVerified = true;
    application.govVerifiedDate = new Date();
    if (reviewData.govDocumentRef) {
      application.govDocumentRef = String(reviewData.govDocumentRef).trim();
    }

    const prefix = `[DS Recommendation (${new Date().toLocaleDateString()})]: `;
    application.officerNotes = application.officerNotes
      ? `${application.officerNotes}\n${prefix}${comment}`
      : `${prefix}${comment}`;

    await application.save();

    // Update / Create DsReview in 'ds_reviews' and mark single-use token as consumed
    const dsReview = await DsReview.findOneAndUpdate(
      { appId: application._id },
      {
        $set: {
          appId: application._id,
          dsDivisionId: staff ? staff.divisionId : application.dsDivisionId,
          staffId: staff ? staff._id : null,
          decision: REVIEW_DECISION.RECOMMENDED,
          comment,
          decisionDate: new Date(),
          status: REVIEW_STATUS.COMPLETED,
          reviewedAt: new Date(),
          tokenUsed: true,
          tokenUsedAt: new Date()
        }
      },
      { upsert: true, new: true }
    );

    // Update Stage Tracking
    await StageTracking.updateMany(
      { appId: application._id, stageName: 'DS_REVIEW' },
      { $set: { status: REVIEW_STATUS.COMPLETED, remark: 'Recommended and endorsed by DS officer' } }
    );

    await StageTracking.create({
      appId: application._id,
      stageName: 'WELFARE_REVIEW',
      status: REVIEW_STATUS.IN_PROGRESS,
      remark: 'Waiting for Welfare review',
      timestamp: new Date()
    });

    // Notify student and welfare division of completed DS endorsement
    try {
      await reviewEmailService.sendStudentRecommendationNotification(
        application._id,
        comment,
        application.govDocumentRef
      );
    } catch (emailErr) {
      console.error('[Module 03] Notice: Error sending DS endorsement notification:', emailErr.message);
    }

    // Automatic Preliminary Eligibility Evaluation per UGC Circular No. 04/2026
    let eligibilityEvaluation = null;
    try {
      const eligibilityService = require('../../module04/eligibility/eligibility.service');
      const evalOutcome = await eligibilityService.evaluateApplication(application._id, user, {
        notes: 'Automatic preliminary eligibility evaluation upon DS endorsement'
      });
      eligibilityEvaluation = evalOutcome.evaluation;
    } catch (evalErr) {
      console.error('[Module 04] Notice: Error running automatic eligibility evaluation:', evalErr.message);
    }

    return {
      application,
      dsReview,
      eligibilityEvaluation
    };
  }

  /**
   * DS rejects an application
   */
  async dsRejectApplication(user, applicationId, rejectData = {}) {
    const application = await BursaryApplication.findById(applicationId);
    if (!application) {
      const error = new Error('Bursary application not found');
      error.statusCode = 404;
      throw error;
    }

    if (application.status !== APPLICATION_STATUS.DS_REVIEW) {
      const error = new Error(`Application cannot be rejected by DS in status '${application.status}'`);
      error.statusCode = 400;
      throw error;
    }

    const reason = rejectData.rejectionReason || rejectData.reason || rejectData.comment || 'Application not recommended by DS';

    application.status = APPLICATION_STATUS.NOT_APPROVED;
    const note = `[DS Rejected (${new Date().toLocaleDateString()})]: ${reason}`;
    application.officerNotes = application.officerNotes ? `${application.officerNotes}\n${note}` : note;
    await application.save();

    const dsReview = await DsReview.findOneAndUpdate(
      { appId: application._id },
      {
        $set: {
          appId: application._id,
          decision: REVIEW_DECISION.REJECTED,
          comment: reason,
          decisionDate: new Date(),
          status: REVIEW_STATUS.COMPLETED,
          reviewedAt: new Date(),
          tokenUsed: true,
          tokenUsedAt: new Date()
        }
      },
      { upsert: true, new: true }
    );

    await StageTracking.create({
      appId: application._id,
      stageName: 'NOT_APPROVED',
      status: REVIEW_STATUS.COMPLETED,
      remark: reason,
      timestamp: new Date()
    });

    return {
      application,
      dsReview
    };
  }

  // =========================================================================
  // ======================== AUDIT / HISTORY ================================
  // =========================================================================

  /**
   * Get complete review, stage tracking, and email audit history for an application
   */
  async getApplicationReviewHistory(user, applicationId) {
    const application = await BursaryApplication.findById(applicationId);
    if (!application) {
      const error = new Error('Bursary application not found');
      error.statusCode = 404;
      throw error;
    }

    const [gsReview, dsReview, stages, emailLogs] = await Promise.all([
      GsReview.findOne({ appId: application._id }).populate('staffId', 'officialEmail role contactNo'),
      DsReview.findOne({ appId: application._id }).populate('staffId', 'officialEmail role contactNo'),
      StageTracking.find({ appId: application._id }).sort({ timestamp: -1 }),
      EmailLog.find({ appId: application._id }).sort({ sentAt: -1 })
    ]);

    return {
      applicationId: application._id,
      applicationNo: application.applicationNo,
      currentStatus: application.status,
      govVerified: application.govVerified,
      govVerifiedDate: application.govVerifiedDate,
      govDocumentRef: application.govDocumentRef,
      officerNotes: application.officerNotes,
      gsReview: gsReview || null,
      dsReview: dsReview || null,
      stageHistory: stages,
      emailLogs
    };
  }
}

module.exports = new ReviewService();
