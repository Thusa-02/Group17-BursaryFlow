# Module 3 — GS/DS Review & Recommendation Management

Module 3 handles the Grama Sevaka (GS) and Divisional Secretariat (DS) review, document verification, secure tokenized email routing, stage tracking, and administrative recommendation lifecycle for bursary applications.

---

## End-to-End Workflow & Secure Token Routing

```
[Student Submits Application & Documents]
              ↓
  (Automated email dispatched to assigned GS Officer with secure, expiring token link)
  (Token stored in gs_reviews: reviewToken, tokenExpiresAt, tokenUsed: false)
  (Logged in email_logs: GS_REVIEW_REQUEST)
  (stage_tracking: GS_REVIEW, IN_PROGRESS)
              ↓
  [GS clicks secure link: /reviews/access?token=<secure_token>]
  [System validates token authenticity, expiry (72h), and ensures tokenUsed === false]
  [GS checks application, verifies uploaded documents, enters remarks]
         /                               \
 [GS clicks Recommend button]     [GS clicks Return for Correction]
       ↓                                         ↓
 (Status: DS_REVIEW)                   (Status: CORRECTION_REQUIRED)
 (gs_reviews: RECOMMENDED,             (gs_reviews: RETURNED,
  tokenUsed: true, tokenUsedAt)         tokenUsed: true, tokenUsedAt)
 (Fresh secure token generated &       (Email dispatched to Student with
  email routed to proper DS Officer)    rectification link & return remarks)
 (email_logs: DS_REVIEW_REQUEST)       (email_logs: APPLICATION_RETURNED_FOR_CORRECTION)
 (stage_tracking: DS_REVIEW)           (stage_tracking: CORRECTION_REQUIRED)
       ↓
  [DS clicks secure link: /reviews/access?token=<secure_token>]
  [System validates DS token authenticity, expiry, and single-use status]
  [DS reviews application, documents & GS recommendation notes]
  [DS adds remark and clicks Recommend button]
       ↓
 (Status: WELFARE_REVIEW)
 (govVerified = true, govVerifiedDate = timestamp)
 (ds_reviews: RECOMMENDED, tokenUsed: true, tokenUsedAt)
 (stage_tracking: WELFARE_REVIEW, IN_PROGRESS)
 (Endorsement confirmation notification to Student)
```

> [!IMPORTANT]
> **Key Business Rules**:
> 1. **Grama Sevaka (GS)** officers can either **Recommend** an application (forwarding to DS) or **Return** it for correction (notifying the student).
> 2. **Divisional Secretariat (DS)** officers **only Review and Recommend**. DS officers do not return applications to students.
> 3. **Single-Use Expiring Tokens**: Review links do not expose raw Application IDs. Each link contains a 32-byte cryptographic token valid for 72 hours that is invalidated immediately upon submission (`tokenUsed: true`).
> 4. **Division & Status Isolation**: Officers can only access applications assigned to their specific Grama Sevaka or Divisional Secretariat division in the eligible status (`SUBMITTED`/`GS_REVIEW` for GS, `DS_REVIEW` for DS).

---

## Database Collections & Schema Setup

Aligned with the database dump setup (`bursary_management`):

### 1. `gs_reviews` Collection (Model: `GsReview`)
Represents the GS Review stage and recommendation for a bursary application:
- `_id`: ObjectId
- `appId`: ObjectId (ref: `BursaryApplication`)
- `gsDivisionId`: ObjectId (ref: `GSDivision`)
- `staffId`: ObjectId (ref: `OfficialStaff`)
- `decision`: `'PENDING'` | `'RECOMMENDED'` | `'RETURNED'` | `'REJECTED'`
- `comment`: String (review notes, income verification feedback)
- `decisionDate`: Date
- `status`: `'PENDING'` | `'IN_PROGRESS'` | `'COMPLETED'`
- `reviewedAt`: Date
- `reviewToken`: String (secure, 32-byte single-use token)
- `tokenExpiresAt`: Date (72 hours from generation)
- `tokenUsed`: Boolean (marks single-use consumption)
- `tokenUsedAt`: Date

### 2. `ds_reviews` Collection (Model: `DsReview`)
Represents the DS Review stage and endorsement:
- `_id`: ObjectId
- `appId`: ObjectId (ref: `BursaryApplication`)
- `dsDivisionId`: ObjectId (ref: `DSDivision`)
- `staffId`: ObjectId (ref: `OfficialStaff`)
- `decision`: `'PENDING'` | `'RECOMMENDED'` | `'REJECTED'`
- `comment`: String (DS official recommendation remark)
- `decisionDate`: Date
- `status`: `'PENDING'` | `'IN_PROGRESS'` | `'COMPLETED'`
- `reviewedAt`: Date
- `reviewToken`: String (secure, 32-byte single-use token)
- `tokenExpiresAt`: Date (72 hours from generation)
- `tokenUsed`: Boolean (marks single-use consumption)
- `tokenUsedAt`: Date

### 3. `stage_tracking` Collection (Model: `StageTracking`)
Tracks chronological lifecycle progress across stages:
- `_id`: ObjectId
- `appId`: ObjectId (ref: `BursaryApplication`)
- `stageName`: `'SUBMITTED'` | `'GS_REVIEW'` | `'DS_REVIEW'` | `'WELFARE_REVIEW'` | `'CORRECTION_REQUIRED'` | `'APPROVED'` | `'NOT_APPROVED'`
- `status`: `'PENDING'` | `'IN_PROGRESS'` | `'COMPLETED'`
- `remark`: String
- `timestamp`: Date

### 4. `email_logs` Collection (Model: `EmailLog`)
Audits every outbound email link and notification:
- `_id`: ObjectId
- `appId`: ObjectId (ref: `BursaryApplication`)
- `recipientEmail`: String
- `emailType`: `'GS_REVIEW_REQUEST'` | `'DS_REVIEW_REQUEST'` | `'APPLICATION_RETURNED_FOR_CORRECTION'` | `'DS_RECOMMENDED_NOTIFICATION'`
- `subject`: String
- `reviewLink`: String (contains secure token)
- `sentAt`: Date
- `status`: `'SENT'` | `'FAILED'` | `'PENDING'`

---

## API Endpoints Reference

All endpoints are mounted under `/api/reviews`.

### 1. Token Verification Endpoint (Public / Link Landing)

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/reviews/verify-token?token=...` | Verifies secure token authenticity, expiry (72h), and ensures `tokenUsed === false`. Resolves application details and stage context without exposing raw IDs. |

### 2. GS Review Endpoints (`GN_OFFICER` / `GS` or `ADMIN`)

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/reviews/gs/applications` | List applications in the GS division (`?status=...`, `?academicYear=...`, pagination) |
| `GET` | `/api/reviews/gs/applications/:id` | View application details, verified documents, and review history (enforces division match) |
| `PATCH` | `/api/reviews/gs/documents/:documentId/verify` | Verify or reject a specific uploaded document (`{ status: "VERIFIED" \| "REJECTED", remarks: "..." }`) |
| `POST` | `/api/reviews/gs/applications/:id/recommend` | **GS Recommend Action**: Validates documents, moves status to `DS_REVIEW`, marks GS token used, and **routes secure token email link to proper DS officer** |
| `POST` | `/api/reviews/gs/applications/:id/return` | **GS Return Action**: Moves status to `CORRECTION_REQUIRED`, marks GS token used, and **routes return email with rectification link to student** |
| `POST` | `/api/reviews/gs/applications/:id/reject` | GS rejects application (`{ rejectionReason: "..." }`) |
| `POST` | `/api/reviews/notify-gs/:id` | Trigger / re-send review link email with fresh secure token to the assigned GS officer |

### 3. DS Review Endpoints (`DS_OFFICER` / `DS` or `ADMIN`)

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/reviews/ds/applications` | List applications in the DS division in `DS_REVIEW` status |
| `GET` | `/api/reviews/ds/applications/:id` | View application, GS recommendation remark & documents (enforces division match) |
| `POST` | `/api/reviews/ds/applications/:id/recommend` | **DS Recommend Action**: Adds remark, endorses application (`govVerified = true`), marks DS token used, and advances status to `WELFARE_REVIEW` |
| `POST` | `/api/reviews/ds/applications/:id/reject` | DS rejects application (`{ rejectionReason: "..." }`) |

### 4. Review History & Audit

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/reviews/history/:applicationId` | Authenticated | Retrieve complete chronological review history, stage tracking, and email logs |
