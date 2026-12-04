# Vayuthon Bug Tracking - GitHub Issues Template
**Generated:** 2026-11-19  
**Total Issues:** 67

---

## 🔴 CRITICAL Issues (P0)

### Issue #1: Number Validation Missing Before Arithmetic Operations
**Labels:** `critical`, `security`, `bug`, `backend`  
**Priority:** P0  
**Assignee:** Backend Team  
**Sprint:** Week 1 (Nov 19-25)

**Description:**
Multiple `Number()` conversions throughout the codebase lack NaN/Infinity validation, potentially corrupting payment calculations and database records.

**Affected Files:**
- `backend/src/routes/registrations.ts:141, 203, 247`
- `backend/src/routes/admin.ts:116, 141, 144, 225, 487, 558`

**Current Code:**
```typescript
totalFee = Number(couponReservation.finalAmount);
if (!Number.isFinite(totalFee) || totalFee < 0) // validation AFTER assignment
```

**Expected Fix:**
```typescript
function safeNumber(value: any, defaultValue: number = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : defaultValue;
}

totalFee = safeNumber(couponReservation.finalAmount, 0);
if (totalFee < 0) throw new Error('Invalid amount');
```

**Acceptance Criteria:**
- [ ] Create `safeNumber()` utility in `backend/src/utils/safe-number.ts`
- [ ] Replace all 15+ instances of unsafe `Number()` calls
- [ ] Add unit tests for edge cases (NaN, Infinity, null, undefined)
- [ ] Verify payment calculations work correctly

**Related Issues:** #7 (Payment Integer Overflow)

---

### Issue #2: Payment Verification Race Condition
**Labels:** `critical`, `bug`, `backend`, `payments`, `race-condition`  
**Priority:** P0  
**Assignee:** Backend Team  
**Sprint:** Week 1 (Nov 19-25)

**Description:**
Payment verification endpoint lacks database transaction wrapping. Multiple simultaneous webhook/client verifications could create duplicate confirmations and send multiple emails.

**Affected Files:**
- `backend/src/routes/payments.ts:62-117`
- `backend/src/services/database.ts` (markPaymentSuccess)

**Reproduction:**
1. Create payment order
2. Send 2+ simultaneous POST requests to `/api/payments/verify`
3. Observe potential duplicate email sends

**Expected Fix:**
Wrap payment verification in database transaction with row-level locking.

**Acceptance Criteria:**
- [ ] Implement database transaction wrapper
- [ ] Use `SELECT FOR UPDATE` for payment row locking
- [ ] Add integration test with concurrent requests (10 simultaneous)
- [ ] Verify only one confirmation email sent
- [ ] Test with Razorpay and Cashfree webhooks

**Testing Notes:**
Use concurrent load testing tool (k6 or Apache Bench) with 100 concurrent requests.

---

### Issue #3: Coupon Reservation Not Atomic with Payment Order
**Labels:** `critical`, `bug`, `backend`, `payments`, `race-condition`  
**Priority:** P0  
**Assignee:** Backend Team  
**Sprint:** Week 1 (Nov 19-25)

**Description:**
Coupon reservation and payment order creation happen in separate operations. If order creation fails, coupon release happens in catch block but inconsistencies possible.

**Affected Files:**
- `backend/src/routes/registrations.ts:135-145`

**Impact:**
- Coupons locked without valid orders
- Double-redemption possible under race conditions
- User sees "coupon applied" but payment fails

**Expected Fix:**
Wrap coupon reservation + order creation in database transaction.

**Acceptance Criteria:**
- [ ] Create transaction wrapper for registration flow
- [ ] Ensure coupon release on any failure
- [ ] Add test for payment gateway timeout scenario
- [ ] Add test for concurrent coupon redemption (same code, 2 teams)
- [ ] Verify coupon count accuracy after failures

---

### Issue #4: Weak Admin Token Validation
**Labels:** `critical`, `security`, `authentication`, `backend`  
**Priority:** P0  
**Assignee:** Backend Team  
**Sprint:** Week 1 (Nov 19-25)

**Description:**
Admin token validation only checks length ≥32 and obvious placeholders. Tokens like "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" pass validation.

**Affected Files:**
- `backend/src/middleware/auth.ts:86-99`

**Security Risk:**
Low-entropy tokens vulnerable to brute force or dictionary attacks.

**Expected Fix:**
Add entropy validation requiring:
- At least 3 character classes (uppercase, lowercase, digits, special)
- No repetitive patterns (same char >5 times)
- Reject common test strings

**Acceptance Criteria:**
- [ ] Implement `validateAdminToken()` function with entropy checks
- [ ] Add unit tests with weak/strong token examples
- [ ] Document token generation requirements in README
- [ ] Generate strong token example: `openssl rand -base64 48`
- [ ] Add startup warning if weak token detected

---

### Issue #5: Webhook Timestamp Window Too Permissive
**Labels:** `critical`, `security`, `backend`, `payments`  
**Priority:** P0  
**Assignee:** Backend Team  
**Sprint:** Week 1 (Nov 19-25)

**Description:**
Cashfree webhook timestamp validation allows 5-minute (300s) replay window. Replay attacks possible.

**Affected Files:**
- `backend/src/services/providers/cashfree.ts:287`

**Security Risk:**
Attacker could replay captured webhooks within 5-minute window.

**Expected Fix:**
- Reduce window to 60-90 seconds
- Add webhook event ID deduplication (Redis/database)

**Acceptance Criteria:**
- [ ] Reduce timestamp window to 60 seconds
- [ ] Implement webhook deduplication using signature+timestamp as key
- [ ] Store processed webhook IDs for 5 minutes
- [ ] Add test for replay attack prevention
- [ ] Add monitoring for timestamp skew warnings

---

### Issue #6: Missing CSRF Protection
**Labels:** `critical`, `security`, `backend`  
**Priority:** P0  
**Assignee:** Backend Team  
**Sprint:** Week 1 (Nov 19-25)

**Description:**
No CSRF token validation on state-changing operations. Relies only on CORS and bearer tokens.

**Affected Files:**
- `backend/src/index.ts:83-119`

**Attack Scenario:**
Authenticated user visits malicious site → site makes request to vayuthon API → request succeeds with user's cookies/tokens.

**Expected Fix:**
Add CSRF middleware using Hono's built-in csrf or custom header validation.

**Acceptance Criteria:**
- [ ] Add CSRF middleware for POST/PUT/DELETE/PATCH
- [ ] Whitelist allowed origins
- [ ] Add `X-Requested-With: XMLHttpRequest` header check
- [ ] Update frontend to include required headers
- [ ] Test CSRF attack scenario
- [ ] Ensure webhook endpoints excluded from CSRF checks

---

### Issue #7: JWT Storage in localStorage (XSS Risk)
**Labels:** `critical`, `security`, `frontend`, `authentication`  
**Priority:** P0  
**Assignee:** Full-stack Team  
**Sprint:** Week 1 (Nov 19-25)

**Description:**
JWTs stored in localStorage accessible to XSS attacks. Should use httpOnly cookies instead.

**Affected Files:**
- `frontend/src/components/ambassadors/AmbassadorLogin.tsx:63`
- 15+ other components using `localStorage.getItem('vayuthon_token')`

**Security Risk:**
If XSS vulnerability exists, attacker can steal tokens and hijack sessions.

**Expected Fix:**
Migrate to httpOnly cookies for session management.

**Acceptance Criteria:**
- [ ] Update backend auth endpoints to set httpOnly cookies
- [ ] Remove all localStorage token storage from frontend
- [ ] Update API client to rely on cookies (automatic)
- [ ] Add secure, sameSite=Strict cookie attributes
- [ ] Test session persistence across page refreshes
- [ ] Test logout (cookie clearing)
- [ ] Update documentation

**Migration Notes:**
This is breaking change requiring coordinated backend + frontend deployment.

---

### Issue #8: Payment Amount Integer Overflow Risk
**Labels:** `critical`, `bug`, `backend`, `payments`  
**Priority:** P0  
**Assignee:** Backend Team  
**Sprint:** Week 1 (Nov 19-25)

**Description:**
No bounds checking when converting payment amounts to subunits (paise). Large amounts could overflow.

**Affected Files:**
- `backend/src/services/providers/cashfree.ts:151, 269`
- `backend/src/services/providers/razorpay.ts` (similar)

**Example:**
```typescript
const amountSubunits = Math.round(Number(orderAmount) * 100);
// If orderAmount = 10^15, subunits = 10^17 (exceeds Number.MAX_SAFE_INTEGER)
```

**Expected Fix:**
Add bounds validation and use `Number.isSafeInteger()` check.

**Acceptance Criteria:**
- [ ] Define MAX_AMOUNT_INR constant (e.g., 10,000,000 = 1 crore)
- [ ] Add bounds checking before conversion
- [ ] Use `Number.isSafeInteger()` after calculation
- [ ] Add unit tests with edge values
- [ ] Return clear error message if amount exceeds limit

---

## 🟠 HIGH PRIORITY Issues (P1)

### Issue #9: Empty Catch Blocks Suppress Errors (30+ occurrences)
**Labels:** `high`, `bug`, `code-quality`, `backend`, `frontend`  
**Priority:** P1  
**Sprint:** Week 2 (Nov 26 - Dec 2)

**Description:**
130+ console.log statements and 30+ empty catch blocks throughout codebase. Errors silently swallowed, making debugging impossible.

**Examples:**
- `backend/src/routes/ambassadors.ts:69-72`
- `backend/src/routes/registrations.ts:161, 254`
- `frontend/src/components/RegistrationForm.tsx:116, 337, 343`

**Expected Fix:**
1. Replace empty catches with proper error logging
2. Implement structured logging library (pino or winston)
3. Remove all console.* statements

**Acceptance Criteria:**
- [ ] Install logging library (pino)
- [ ] Create logger utility with proper config
- [ ] Replace all console.log/warn/error calls
- [ ] Replace all empty catch blocks with logger.error()
- [ ] Add log levels (debug, info, warn, error)
- [ ] Configure log output based on NODE_ENV

**Estimated Effort:** 2-3 days  
**Files Affected:** 50+ files

---

### Issue #10: Phone Number Masking Reveals 40% of Digits
**Labels:** `high`, `privacy`, `security`, `shared`  
**Priority:** P1  
**Sprint:** Week 2

**Description:**
Phone masking shows first 2 and last 2 digits (e.g., "98••••••21"). For 10-digit numbers, reveals 40%, insufficient for privacy compliance.

**Affected Files:**
- `shared/consent.ts:61-71`

**Expected Fix:**
Reduce to last 2 digits only: "••••••••21" (20% revealed)

**Acceptance Criteria:**
- [ ] Update maskPhone() to show only last 2 digits
- [ ] Verify display in all UI components using this utility
- [ ] Update tests
- [ ] Review GDPR/privacy compliance

---

### Issue #11: No Rate Limiting on Password Reset
**Labels:** `high`, `security`, `backend`, `authentication`  
**Priority:** P1  
**Sprint:** Week 2

**Description:**
Forgot password endpoint uses global rate limiter (30 req/min). Allows email enumeration and spam attacks.

**Affected Files:**
- `backend/src/routes/auth.ts:180-220`

**Expected Fix:**
Add specific rate limiter: 3 attempts per hour per IP.

**Acceptance Criteria:**
- [ ] Implement stricter rate limiter for password reset
- [ ] Return same response for existing/non-existing emails (prevent enumeration)
- [ ] Add test for rate limit enforcement
- [ ] Log excessive attempts for monitoring

---

### Issue #12: Registration Capacity Race Condition
**Labels:** `high`, `bug`, `backend`, `race-condition`  
**Priority:** P1  
**Sprint:** Week 2

**Description:**
Capacity check is not atomic with registration. Multiple simultaneous requests near capacity limit could cause over-subscription.

**Affected Files:**
- `backend/src/routes/registrations.ts:48-50`

**Expected Fix:**
Move capacity check into atomic database function with row locking.

**Acceptance Criteria:**
- [ ] Update `createTeamAtomic()` to include capacity check
- [ ] Use `SELECT COUNT(*) FOR UPDATE` in database function
- [ ] Add concurrent registration test (50 simultaneous at capacity-1)
- [ ] Verify max capacity never exceeded

---

### Issue #13: Email Regex Too Permissive
**Labels:** `high`, `bug`, `validation`, `frontend`  
**Priority:** P1  
**Sprint:** Week 2

**Description:**
Email regex allows invalid formats like "a..b@c..d.ee" (consecutive dots).

**Affected Files:**
- `frontend/src/utils/validations.ts:12`

**Expected Fix:**
Use stricter regex or Zod email validation.

**Acceptance Criteria:**
- [ ] Replace with RFC-compliant email regex or use Zod
- [ ] Add max length validation (254 chars per RFC)
- [ ] Add unit tests with invalid email examples
- [ ] Ensure backend validation matches frontend

---

### Issues #14-27: Additional High Priority
**See detailed descriptions in docs/SECURITY_FIXES.md**

- #14: Input length validation on parseInt
- #15: Graduation year validation mismatch
- #16: Referral code validation race condition
- #17: Payment provider simulation in production
- #18: Unsafe number coercion in admin routes
- #19: Missing webhook signature validation fallback
- #20: Duplicate email detection timing
- #21: Validation bypass in participant update
- #22: Missing Content-Type validation
- #23: Hardcoded production URLs as fallbacks
- #24: Consent modal legal review pending
- #25: No session expiry validation on frontend
- #26: No defense-in-depth for SQL injection
- #27: Missing monitoring/alerting for failed webhooks

---

## 🟡 MEDIUM PRIORITY Issues (P2)

### Issue #28: Console Logging in Production (130+ instances)
**Labels:** `medium`, `code-quality`, `performance`  
**Priority:** P2  
**Sprint:** Week 3-4

**Description:**
130+ console statements across codebase cause performance overhead and potential information leakage.

**Expected Fix:**
Migrate to structured logging library (pino).

**Acceptance Criteria:**
- [ ] Install pino with pino-pretty for dev
- [ ] Create logger utility wrapper
- [ ] Replace all console.log → logger.info
- [ ] Replace all console.error → logger.error
- [ ] Add log rotation for production
- [ ] Configure different log levels per environment

**Estimated Effort:** 3-4 days

---

### Issue #29-50: Additional Medium Priority

- #29: Missing error messages in validation
- #30: No maximum array length validation
- #31: Weak password policy (length only)
- #32: Missing request ID for debugging
- #33: Timezone handling inconsistency
- #34: QR code generation without error handling
- #35: No pagination on list endpoints
- #36: Missing CORS preflight cache
- #37: Coupon code case sensitivity unclear
- #38: No file upload validation
- #39: Payment retry logic complexity
- #40: Missing database connection pooling config
- #41: No webhook deduplication
- #42: Referral code format not enforced consistently
- #43: Missing health check for dependencies
- #44: No monitoring for rate limit exhaustion
- #45: JSON parse error handling inconsistent
- #46: Missing API versioning
- #47: No request timeout configuration
- #48: College ID type inconsistency
- #49: Participant phone validation India-only
- #50: Missing bulk operation limits

---

## ⚪ LOW PRIORITY Issues (P3)

### Issue #51-62: Code Quality & Maintenance

- #51: TODO/FIXME comments (12 occurrences)
- #52: Inconsistent naming conventions
- #53: Magic numbers throughout code
- #54: No API documentation (OpenAPI/Swagger)
- #55: Missing TypeScript strict null checks
- #56: Dev dependencies in production bundle
- #57: Environment variable documentation incomplete
- #58: Inconsistent error response format
- #59: No security headers (CSP, X-Frame-Options)
- #60: Missing accessibility attributes
- #61: No loading state cancellation
- #62: Console.error usage in production

---

## 📊 INFORMATIONAL Issues

### Issue #63-67: Project Improvements

- #63: Mock storage in production code (move to tests)
- #64: Commented code cleanup
- #65: Duplicate validation logic (frontend vs backend)
- #66: No metrics/analytics integration
- #67: Missing CHANGELOG.md

---

## 📈 Progress Tracking

### Sprint 1 (Week 1: Nov 19-25)
**Goal:** Fix all 8 critical issues

- [ ] Issue #1: Number validation ✅ Ready for Dev
- [ ] Issue #2: Payment race condition ✅ Ready for Dev
- [ ] Issue #3: Coupon atomicity ✅ Ready for Dev
- [ ] Issue #4: Admin token validation ✅ Ready for Dev
- [ ] Issue #5: Webhook timestamp ✅ Ready for Dev
- [ ] Issue #6: CSRF protection ✅ Ready for Dev
- [ ] Issue #7: JWT cookies migration ✅ Ready for Dev
- [ ] Issue #8: Payment overflow ✅ Ready for Dev

### Sprint 2 (Week 2: Nov 26 - Dec 2)
**Goal:** Fix 10 high priority issues

- [ ] Issues #9-13: Security improvements
- [ ] Issues #14-18: Validation fixes

### Sprint 3-4 (Weeks 3-4)
**Goal:** Address medium priority issues

- [ ] Logging infrastructure
- [ ] Monitoring & alerting
- [ ] API improvements

### Backlog
**Goal:** Low priority & informational

- [ ] Code quality improvements
- [ ] Documentation updates

---

## 🔧 Developer Notes

### Before Starting Any Fix:
1. Create feature branch: `fix/issue-{number}-{short-description}`
2. Read full issue description and acceptance criteria
3. Write tests first (TDD approach for critical issues)
4. Implement fix
5. Run full test suite
6. Test manually in local environment
7. Deploy to staging
8. QA verification
9. Create PR with issue reference

### Testing Requirements by Priority:
- **P0 (Critical):** Unit tests + Integration tests + Manual QA + Load tests
- **P1 (High):** Unit tests + Integration tests + Manual QA
- **P2 (Medium):** Unit tests + Manual QA
- **P3 (Low):** Unit tests

### Code Review Requirements:
- **P0/P1:** 2 reviewers required, security review
- **P2:** 1 reviewer required
- **P3:** 1 reviewer optional

---

## 📞 Issue Management

**Create GitHub Issues:**
```bash
# Use GitHub CLI to create all issues at once
gh issue create --title "Critical: Number Validation Missing" \
  --body-file docs/GITHUB_ISSUES.md \
  --label "critical,security,bug,backend" \
  --assignee @me
```

**Issue States:**
- **Backlog:** Not started
- **Ready for Dev:** Acceptance criteria defined, assigned
- **In Progress:** Actively being worked on
- **In Review:** PR created, awaiting review
- **QA:** On staging, being tested
- **Done:** Merged to main, deployed to production

---

*Last Updated: 2026-11-19T04:22:00Z*  
*Next Review: Daily during Sprint 1, Weekly thereafter*
