// module 03 - Secure Email Routing & Token Link Service
const crypto = require('crypto');
const { EmailLog, Notification, GSDivision, GsReview, DsReview } = require('./review.model');
const { BursaryApplication } = require('../../module02/applications/application.model');
const { ApplicationDocument } = require('../../module02/documents/document.model');
const { OfficialStaff, DSDivision, GNDivision } = require('../../module1/gsds/gsds.model');
const User = require('../../module1/users/user.model');

const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';
const BACKEND_URL = process.env.BACKEND_URL || `http://localhost:${process.env.PORT || 5000}`;
const TOKEN_EXPIRY_HOURS = 72; // Tokens valid for 72 hours

class ReviewEmailService {
  /**
   * Generates a cryptographically secure random single-use token
   */
  generateReviewToken() {
    return crypto.randomBytes(32).toString('hex');
  }

  /**
   * Helper to format secure review URLs using single-use tokens instead of raw IDs
   */
  getReviewLinks(stage, token) {
    return {
      frontendUrl: `${FRONTEND_URL}/reviews/access?token=${token}`,
      apiUrl: `${BACKEND_URL}/api/reviews/verify-token?token=${token}`
    };
  }

  /**
   * 1. Send secure, single-use, expiring review link to the proper GS Officer
   */
  async sendGsReviewLink(applicationId) {
    const application = await BursaryApplication.findById(applicationId)
      .populate('studentId')
      .populate('gsDivisionId');

    if (!application) {
      throw new Error(`Application ${applicationId} not found`);
    }

    // Identify GS Division and Officer official email
    let gsOfficialEmail = 'gs.officer01@gov.lk';
    let gsDivisionName = 'Assigned GS Division';

    if (application.gsDivisionId) {
      const gsDiv = await GSDivision.findById(application.gsDivisionId) ||
                    await GNDivision.findById(application.gsDivisionId);
      if (gsDiv) {
        gsDivisionName = gsDiv.divisionName;
        if (gsDiv.officialEmail) gsOfficialEmail = gsDiv.officialEmail;
      }
    }

    const staff = await OfficialStaff.findOne({
      divisionId: application.gsDivisionId,
      divisionType: { $in: ['GS', 'GN'] },
      isActive: true
    });
    if (staff && staff.officialEmail) {
      gsOfficialEmail = staff.officialEmail;
    }

    // Generate secure single-use token and expiration
    const token = this.generateReviewToken();
    const tokenExpiresAt = new Date(Date.now() + TOKEN_EXPIRY_HOURS * 60 * 60 * 1000);

    // Save token to gs_reviews collection
    await GsReview.findOneAndUpdate(
      { appId: application._id },
      {
        $set: {
          appId: application._id,
          gsDivisionId: application.gsDivisionId,
          reviewToken: token,
          tokenExpiresAt,
          tokenUsed: false,
          tokenUsedAt: null,
          decision: 'PENDING',
          status: 'PENDING'
        }
      },
      { upsert: true, new: true }
    );

    const documents = await ApplicationDocument.find({
      $or: [{ applicationId: application._id }, { appId: application._id }]
    });

    const links = this.getReviewLinks('GS', token);
    const subject = `[BursaryFlow] Action Required: Bursary Application ${application.applicationNo} Submitted for GS Review`;

    const docListText = documents.length > 0
      ? documents.map((d, i) => `  ${i + 1}. [${d.documentType}] ${d.originalName || d.fileName}`).join('\n')
      : '  (No documents attached yet)';

    const studentName = application.studentId?.fullName ||
                        application.studentId?.nameWithInitials ||
                        application.personalInformation?.fullName ||
                        'Undergraduate Applicant';

    const emailBody = `
Dear Grama Sevaka Officer (${gsDivisionName}),

A bursary application has been submitted by student ${studentName} (${application.applicationNo}) and requires your official document check, income verification, and recommendation.

--- APPLICATION SUMMARY ---
• Application No: ${application.applicationNo}
• Student Name: ${studentName}
• Academic Year: ${application.academicYear}
• GS Division: ${gsDivisionName}
• Submitted At: ${application.submittedAt ? new Date(application.submittedAt).toLocaleString() : new Date().toLocaleString()}

--- ATTACHED DOCUMENTS (${documents.length}) ---
${docListText}

--- SECURE SYSTEM ACCESS ---
Click your secure, single-use review link below to access the application and inspect all attached documents:
${links.frontendUrl}

[Security Notice]: This link contains a secure, time-bound token valid for ${TOKEN_EXPIRY_HOURS} hours. It grants one-time review access and will expire automatically once your recommendation or return is submitted.

--- INSTRUCTIONS ---
1. Click the secure link above to open the application in BursaryFlow.
2. Check and verify each uploaded supporting document.
3. Review parental income claims and add your official remarks.
4. Click "Recommend" to forward the application directly to the Divisional Secretariat (DS), OR click "Return for Correction" if documents/details require correction by the student.

Sincerely,
University Welfare & Bursary Management Division
BursaryFlow Digital System
    `.trim();

    // Log the dispatched email in 'email_logs' collection
    const emailLog = await EmailLog.create({
      appId: application._id,
      recipientEmail: gsOfficialEmail,
      emailType: 'GS_REVIEW_REQUEST',
      subject,
      reviewLink: links.frontendUrl,
      sentAt: new Date(),
      status: 'SENT'
    });

    // Create in-app notification for the GS officer
    await Notification.create({
      userId: staff ? staff.userId : null,
      appId: application._id,
      title: 'New Bursary Application for Review',
      message: `Application ${application.applicationNo} from ${studentName} has been assigned to your division for review.`,
      type: 'GS_REVIEW',
      link: links.frontendUrl,
      createdAt: new Date()
    });

    console.log('\n=============================================================');
    console.log(`[EMAIL ROUTING] GS Secure Review Link Dispatched to: ${gsOfficialEmail}`);
    console.log(`Subject: ${subject}`);
    console.log(`Token Link: ${links.frontendUrl}`);
    console.log(`Expires At: ${tokenExpiresAt.toISOString()}`);
    console.log('=============================================================\n');

    return {
      success: true,
      recipientEmail: gsOfficialEmail,
      reviewLink: links.frontendUrl,
      token,
      reviewToken: token,
      emailLog
    };
  }

  /**
   * 2. Send secure, single-use, expiring review link to the proper DS Officer
   */
  async sendDsReviewLink(applicationId, gsComment = '') {
    const application = await BursaryApplication.findById(applicationId)
      .populate('studentId')
      .populate('dsDivisionId');

    if (!application) {
      throw new Error(`Application ${applicationId} not found`);
    }

    let dsOfficialEmail = 'colombo.ds@gov.lk';
    let dsDivisionName = 'Divisional Secretariat';

    if (application.dsDivisionId) {
      const dsDiv = await DSDivision.findById(application.dsDivisionId);
      if (dsDiv) {
        dsDivisionName = dsDiv.divisionName;
        if (dsDiv.officialEmail) dsOfficialEmail = dsDiv.officialEmail;
      }
    }

    const staff = await OfficialStaff.findOne({
      divisionId: application.dsDivisionId,
      divisionType: 'DS',
      isActive: true
    });
    if (staff && staff.officialEmail) {
      dsOfficialEmail = staff.officialEmail;
    }

    // Generate secure single-use token and expiration for DS
    const token = this.generateReviewToken();
    const tokenExpiresAt = new Date(Date.now() + TOKEN_EXPIRY_HOURS * 60 * 60 * 1000);

    // Save token to ds_reviews collection
    await DsReview.findOneAndUpdate(
      { appId: application._id },
      {
        $set: {
          appId: application._id,
          dsDivisionId: application.dsDivisionId,
          reviewToken: token,
          tokenExpiresAt,
          tokenUsed: false,
          tokenUsedAt: null,
          decision: 'PENDING',
          status: 'PENDING'
        }
      },
      { upsert: true, new: true }
    );

    const links = this.getReviewLinks('DS', token);
    const subject = `[BursaryFlow] Action Required: Bursary Application ${application.applicationNo} Recommended by GS — Awaiting DS Endorsement`;

    const studentName = application.studentId?.fullName ||
                        application.studentId?.nameWithInitials ||
                        'Undergraduate Applicant';

    const emailBody = `
Dear Divisional Secretary (${dsDivisionName}),

Bursary application ${application.applicationNo} for ${studentName} has been checked and RECOMMENDED by the Grama Sevaka officer and is now routed to your office for Divisional Secretariat endorsement.

--- GS RECOMMENDATION DETAILS ---
• GS Officer Remark: "${gsComment || 'Recommended after document and income verification'}"
• Recommendation Date: ${new Date().toLocaleString()}
• Application Status: DS_REVIEW

--- SECURE SYSTEM ACCESS ---
Click your secure, single-use link below to view the application, verified documents, and the GS review notes:
${links.frontendUrl}

[Security Notice]: This link contains a secure, time-bound token valid for ${TOKEN_EXPIRY_HOURS} hours. It grants one-time review access and will expire automatically once your recommendation is submitted.

--- INSTRUCTIONS ---
1. Click the secure link above to open the application in BursaryFlow.
2. Review the verified claims and GS recommendation.
3. Add your official remark and click "Recommend" to endorse the application (advances to Welfare Division Review).

Sincerely,
University Welfare & Bursary Management Division
BursaryFlow Digital System
    `.trim();

    const emailLog = await EmailLog.create({
      appId: application._id,
      recipientEmail: dsOfficialEmail,
      emailType: 'DS_REVIEW_REQUEST',
      subject,
      reviewLink: links.frontendUrl,
      sentAt: new Date(),
      status: 'SENT'
    });

    await Notification.create({
      userId: staff ? staff.userId : null,
      appId: application._id,
      title: 'Bursary Application Recommended by GS',
      message: `Application ${application.applicationNo} has been recommended by GS and is awaiting your endorsement.`,
      type: 'DS_REVIEW',
      link: links.frontendUrl,
      createdAt: new Date()
    });

    console.log('\n=============================================================');
    console.log(`[EMAIL ROUTING] DS Secure Review Link Dispatched to: ${dsOfficialEmail}`);
    console.log(`Subject: ${subject}`);
    console.log(`Token Link: ${links.frontendUrl}`);
    console.log(`Expires At: ${tokenExpiresAt.toISOString()}`);
    console.log('=============================================================\n');

    return {
      success: true,
      recipientEmail: dsOfficialEmail,
      reviewLink: links.frontendUrl,
      token,
      emailLog
    };
  }

  /**
   * 3. Send return notification email to student with GS remarks and rectification link
   */
  async sendStudentReturnEmail(applicationId, returnReason, stageName = 'GS_REVIEW') {
    const application = await BursaryApplication.findById(applicationId).populate('studentId');
    if (!application) return;

    let studentEmail = 'student001@example.com';
    let studentUserId = null;

    if (application.studentId) {
      studentUserId = application.studentId.userId;
      if (application.studentId.email) {
        studentEmail = application.studentId.email;
      } else if (studentUserId) {
        const u = await User.findById(studentUserId);
        if (u && u.email) studentEmail = u.email;
      }
    }

    const editLink = `${FRONTEND_URL}/applications/${application._id}`;
    const subject = `[BursaryFlow] Action Required: Bursary Application ${application.applicationNo} Returned for Correction`;

    const emailLog = await EmailLog.create({
      appId: application._id,
      recipientEmail: studentEmail,
      emailType: 'APPLICATION_RETURNED_FOR_CORRECTION',
      subject,
      reviewLink: editLink,
      sentAt: new Date(),
      status: 'SENT'
    });

    await Notification.create({
      userId: studentUserId,
      appId: application._id,
      title: 'Application Returned for Correction',
      message: `Your bursary application was returned by the Grama Sevaka (GS) Officer. Reason: ${returnReason}`,
      type: 'CORRECTION_REQUIRED',
      link: editLink,
      createdAt: new Date()
    });

    console.log('\n=============================================================');
    console.log(`[EMAIL ROUTING] Return Email Dispatched to Student: ${studentEmail}`);
    console.log(`Reviewer: Grama Sevaka (GS) Officer`);
    console.log(`Reason: ${returnReason}`);
    console.log(`Edit Link: ${editLink}`);
    console.log('=============================================================\n');

    return {
      success: true,
      recipientEmail: studentEmail,
      editLink,
      emailLog
    };
  }

  /**
   * 4. Send endorsement notification to student when DS recommends
   */
  async sendStudentRecommendationNotification(applicationId, dsComment = '', govDocumentRef = '') {
    const application = await BursaryApplication.findById(applicationId).populate('studentId');
    if (!application) return;

    let studentEmail = 'student001@example.com';
    let studentUserId = null;

    if (application.studentId) {
      studentUserId = application.studentId.userId;
      if (application.studentId.email) {
        studentEmail = application.studentId.email;
      } else if (studentUserId) {
        const u = await User.findById(studentUserId);
        if (u && u.email) studentEmail = u.email;
      }
    }

    const viewLink = `${FRONTEND_URL}/applications/${application._id}`;
    const subject = `[BursaryFlow] Application Recommended: Bursary Application ${application.applicationNo} Endorsed by DS`;

    const emailLog = await EmailLog.create({
      appId: application._id,
      recipientEmail: studentEmail,
      emailType: 'DS_RECOMMENDED_NOTIFICATION',
      subject,
      reviewLink: viewLink,
      sentAt: new Date(),
      status: 'SENT'
    });

    await Notification.create({
      userId: studentUserId,
      appId: application._id,
      title: 'Application Endorsed by DS',
      message: `Your application has received government endorsement and recommendation from the Divisional Secretariat (${dsComment || 'Recommended'}). Status: WELFARE_REVIEW.`,
      type: 'APPLICATION_RECOMMENDED',
      link: viewLink,
      createdAt: new Date()
    });

    return {
      success: true,
      recipientEmail: studentEmail,
      emailLog
    };
  }
}

module.exports = new ReviewEmailService();
