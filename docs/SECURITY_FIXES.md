# Vayuthon Security Fixes & Implementation Plan
**Generated:** 2026-11-19  
**Total Issues Found:** 67 (Critical: 8, High: 19, Medium: 23, Low: 12, Info: 5)

---

## ✅ Already Fixed Issues

### 1. XSS Prevention in Content Sync
- **File:** `frontend/src/utils/content-sync.ts`
- **Status:** ✅ FIXED - All innerHTML assignments use `escapeHtml()`
- **Verified:** Lines 141, 152, 159, 206, 207, 210, 215, 226, 272, 275, 276, 335, 342

---

## 🔴 CRITICAL: Immediate Action Required (Within 24-48 Hours)

### 1. Number Validation Missing Before Arithmetic
**Severity:** Critical  
**Files:** 
- `backend/src/routes/registrations.ts:141`
- `backend/src/routes/admin.ts:116, 141, 144, 225, 487, 558`

**Issue:**
```typescript
totalFee = Number(couponReservation.finalAmount);
if (!Number.isFinite(totalFee) || totalFee < 0) // validation comes AFTER
```

**Fix Required:**
```typescript
// Add safeNumber() utility
function safeNumber(value: any, defaultValue: number = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : defaultValue;
}

// Apply immediately after conversion
totalFee = safeNumber(couponReservation.finalAmount, 0);
if (totalFee < 0) throw new Error('Invalid amount');
```

**Impact:** NaN or Infinity could corrupt payment calculations and database records.

---

### 2. Payment Verification Race Condition
**Severity:** Critical  
**File:** `backend/src/routes/payments.ts:62-117`

**Issue:** Payment verification lacks database transaction wrapping. Multiple webhook/client calls could create duplicate confirmations.

**Fix Required:**
```typescript
// Wrap in transaction
const result = await db.transaction(async (tx) => {
  const payment = await tx.getPaymentForUpdate(orderId); // SELECT FOR UPDATE
  if (payment.status === 'success') {
    return { duplicate: true, ...payment };
  }
  
  const verification = await paymentService.verifyCheckout(...);
  if (!verification.valid) throw new Error('Verification failed');
  
  return await tx.markPaymentSuccess({...});
});
```

**Impact:** Race conditions during high-traffic checkout could cause duplicate emails and inconsistent state.

---

### 3. Coupon Reservation Race Condition
**Severity:** Critical  
**File:** `backend/src/routes/registrations.ts:135-145`

**Issue:** Coupon reservation and payment order creation are not atomic.

**Fix Required:**
```typescript
let transaction;
try {
  transaction = await db.beginTransaction();
  
  if (input.couponCode && totalFee > 0) {
    couponReservation = await transaction.reserveDiscountCoupon({...});
    totalFee = safeNumber(couponReservation.finalAmount, 0);
    if (totalFee < 0) throw new Error('Invalid discount');
  }
  
  if (totalFee > 0) {
    orderResult = await paymentService.createOrder(...);
    await transaction.linkCouponToOrder(orderResult.orderId);
  }
  
  await transaction.commit();
} catch (err) {
  await transaction?.rollback();
  throw err;
}
```

**Impact:** Coupons locked without valid orders; double-redemption possible.

---

### 4. Weak Admin Token Validation
**Severity:** Critical  
**File:** `backend/src/middleware/auth.ts:86-99`

**Issue:** Only validates length ≥32 and checks for "placeholder"/"changeme". Weak tokens like "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" pass.

**Fix Required:**
```typescript
function validateAdminToken(token: string): boolean {
  if (!token || token.trim().length < 32) return false;
  
  const lower = token.toLowerCase();
  if (lower.includes('placeholder') || lower.includes('changeme') || 
      lower.includes('example') || lower.includes('test')) {
    return false;
  }
  
  // Check entropy: require at least 3 character classes
  const hasLower = /[a-z]/.test(token);
  const hasUpper = /[A-Z]/.test(token);
  const hasDigit = /[0-9]/.test(token);
  const hasSpecial = /[^a-zA-Z0-9]/.test(token);
  
  const charClasses = [hasLower, hasUpper, hasDigit, hasSpecial].filter(Boolean).length;
  if (charClasses < 3) return false;
  
  // Check for repetitive patterns (same char repeated >5 times)
  if (/(.)\1{5,}/.test(token)) return false;
  
  return true;
}

// Use in middleware:
if (!validateAdminToken(expectedAdminToken)) {
  console.error('CRITICAL: ADMIN_API_TOKEN lacks sufficient entropy');
  return c.json({ success: false, error: 'Server misconfiguration' }, 500);
}
```

**Impact:** Weak admin tokens could be brute-forced or guessed.

---

### 5. Webhook Timestamp Validation Too Permissive
**Severity:** Critical  
**File:** `backend/src/services/providers/cashfree.ts:287`

**Issue:** 5-minute (300 second) replay window allows replay attacks.

**Fix Required:**
```typescript
// Reduce to 60 seconds (or 90 max)
if (Math.abs(nowSec - tsSec) > 60) {
  console.warn(`Webhook timestamp skew exceeded: ${Math.abs(nowSec - tsSec)}s`);
  return false;
}

// Add webhook event deduplication
const eventKey = `webhook:${signature}:${timestamp}`;
if (await redis.get(eventKey)) {
  console.warn('Duplicate webhook detected');
  return false;
}
await redis.setex(eventKey, 300, '1'); // Store for 5 min
```

**Impact:** Webhooks can be replayed within 5-minute window, triggering duplicate payment confirmations.

---

### 6. Missing CSRF Protection
**Severity:** Critical  
**File:** `backend/src/index.ts:83-119`

**Issue:** No CSRF token validation for state-changing operations.

**Fix Required:**
```typescript
import { csrf } from 'hono/csrf';

// Add CSRF middleware
app.use('/api/*', csrf({
  origin: [
    'https://vayuthon.genmitra.com',
    'https://staging.vayuthon.genmitra.com',
    process.env.PUBLIC_SITE_URL || '',
  ].filter(Boolean),
}));

// For API clients, use custom header check
app.use('/api/*', async (c, next) => {
  if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(c.req.method)) {
    const customHeader = c.req.header('X-Requested-With');
    if (customHeader !== 'XMLHttpRequest') {
      return c.json({ success: false, error: 'Invalid request origin' }, 403);
    }
  }
  await next();
});
```

**Impact:** Cross-site request forgery attacks possible on authenticated endpoints.

---

### 7. localStorage JWT Storage (XSS Risk)
**Severity:** Critical  
**Files:** Multiple frontend components  
**Example:** `frontend/src/components/ambassadors/AmbassadorLogin.tsx:63`

**Issue:** JWTs stored in localStorage are accessible to XSS attacks.

**Fix Required:**
```typescript
// Backend: Set httpOnly cookie
app.post('/api/auth/login', async (c) => {
  // ... authentication logic
  
  const token = await generateJWT(user);
  
  // Set httpOnly cookie instead of returning token
  setCookie(c, 'vayuthon_session', token, {
    httpOnly: true,
    secure: true,
    sameSite: 'Strict',
    maxAge: 7 * 24 * 60 * 60, // 7 days
    path: '/',
  });
  
  return c.json({ success: true, user: { id: user.id, email: user.email } });
});

// Frontend: Remove localStorage usage
// Delete: localStorage.setItem('vayuthon_token', ...)
// Cookies are automatically sent with requests
```

**Impact:** Token theft via XSS attacks; session hijacking.

---

### 8. Payment Amount Integer Overflow
**Severity:** Critical  
**File:** `backend/src/services/providers/cashfree.ts:151`

**Issue:** No bounds checking when converting rupees to paise.

**Fix Required:**
```typescript
// Add bounds checking
const MAX_AMOUNT_INR = 10000000; // 1 crore
const MIN_AMOUNT_INR = 0.01;

function toSubunits(amount: number, currency: string = 'INR'): number {
  const num = safeNumber(amount, 0);
  
  if (currency === 'INR') {
    if (num > MAX_AMOUNT_INR) throw new Error('Amount exceeds maximum limit');
    if (num < MIN_AMOUNT_INR && num > 0) throw new Error('Amount below minimum');
  }
  
  const subunits = Math.round(num * 100);
  if (!Number.isSafeInteger(subunits)) {
    throw new Error('Amount conversion resulted in unsafe integer');
  }
  
  return subunits;
}
```

**Impact:** Large amounts could overflow, causing payment processing errors.

---

## 🟠 HIGH PRIORITY: Fix Within 1 Week

### 9. Empty Catch Blocks (30+ occurrences)
**Files:** Multiple (registrations.ts, ambassadors.ts, RegistrationForm.tsx, etc.)

**Fix:** Replace all empty catches with proper error logging
```typescript
// Bad:
.catch(() => {})

// Good:
.catch((err) => {
  console.error('Scanner cleanup failed:', err);
  // Or use structured logging
})
```

### 10. Phone Number Masking Insufficient
**File:** `shared/consent.ts:61-71`

**Fix:** Reduce revealed digits
```typescript
// Current: 98••••••21 (40% revealed)
// Better: ••••••••21 (20% revealed) or ••••••7821 (40% but last 4 only)
const start = tenDigits.slice(0, 0); // Hide all prefix
const end = tenDigits.slice(-2);
return `${bullets}${end}`;
```

### 11. No Rate Limiting on Password Reset
**File:** `backend/src/routes/auth.ts:180-220`

**Fix:** Add specific rate limiter
```typescript
const passwordResetLimiter = new RateLimiter({
  windowMs: 60 * 60 * 1000, // 1 hour
  maxRequests: 3, // 3 attempts per hour per IP
  keyGenerator: (c) => c.req.header('cf-connecting-ip') || 'unknown',
});

app.post('/api/auth/forgot-password', passwordResetLimiter.middleware(), async (c) => {
  // ...
});
```

### 12. Concurrent Registration Capacity Race
**File:** `backend/src/routes/registrations.ts:48-50`

**Fix:** Use database-level capacity check with row locking
```typescript
// Check capacity atomically during team creation
const result = await db.createTeamAtomicWithCapacityCheck({
  ...teamData,
  editionSlug,
  maxCapacity: config.maxTeams,
});

// In database function:
// SELECT COUNT(*) + 1 FROM teams WHERE edition_slug = $1 FOR UPDATE;
// IF count > max_capacity THEN RAISE EXCEPTION 'capacity_full'; END IF;
```

### 13. Email Regex Too Permissive
**File:** `frontend/src/utils/validations.ts:12`

**Fix:**
```typescript
export const EMAIL_REGEX = /^[a-zA-Z0-9]([a-zA-Z0-9._-]{0,63})?[a-zA-Z0-9]@[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*\.[a-zA-Z]{2,}$/;

// Better: Use library
import { z } from 'zod';
const emailSchema = z.string().email().max(254);
```

### 14-27. [Additional High Priority Issues]
See detailed tracking in GitHub Issues below.

---

## 🟡 MEDIUM PRIORITY: Fix Within 2-4 Weeks

### 28. Console Logging in Production (130+ instances)
**Fix:** Replace with structured logging library
```typescript
// Install: pnpm add pino
import pino from 'pino';

const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  transport: process.env.NODE_ENV === 'development' 
    ? { target: 'pino-pretty' } 
    : undefined,
});

// Replace: console.log(...) 
// With: logger.info(...)
```

### 29-50. [Additional Medium Priority Issues]
See GitHub Issues for complete list.

---

## ⚪ LOW PRIORITY: Address in Maintenance Cycles

### 51-62. Code Quality & Documentation
- TODO/FIXME comments cleanup
- API documentation (OpenAPI)
- Accessibility improvements
- TypeScript strict mode enforcement

---

## 📋 Implementation Timeline

### Week 1 (Nov 19-25, 2026)
- [ ] Day 1-2: Critical fixes #1-4 (Number validation, Payment transactions, Coupon atomicity, Admin token)
- [ ] Day 3-4: Critical fixes #5-8 (Webhook timestamp, CSRF, JWT cookies, Amount overflow)
- [ ] Day 5: Testing & verification of all critical fixes

### Week 2 (Nov 26 - Dec 2, 2026)
- [ ] High priority: Empty catch blocks
- [ ] High priority: Rate limiting improvements
- [ ] High priority: Race condition fixes
- [ ] High priority: Validation improvements

### Week 3-4 (Dec 3-16, 2026)
- [ ] Medium priority: Logging infrastructure
- [ ] Medium priority: Monitoring & alerting
- [ ] Medium priority: API versioning
- [ ] Medium priority: Pagination & health checks

### Ongoing
- [ ] Low priority: Code quality improvements
- [ ] Documentation updates
- [ ] Accessibility audits

---

## 🧪 Testing Requirements

### Critical Fix Testing
Each critical fix must have:
1. Unit test covering the fix
2. Integration test for affected flow
3. Manual verification in staging
4. Load testing for race conditions (fixes #2, #3, #12)

### Security Testing
- [ ] Penetration testing for CSRF protection
- [ ] XSS testing after JWT migration
- [ ] Webhook replay attack testing
- [ ] Admin token brute-force resistance

### Performance Testing
- [ ] Concurrent registration stress test (500 simultaneous)
- [ ] Payment verification race condition test
- [ ] Coupon redemption concurrency test

---

## 🔐 Security Best Practices Moving Forward

1. **Input Validation**: Always validate and sanitize at both frontend and backend
2. **Safe Number Conversion**: Use `safeNumber()` utility everywhere
3. **Database Transactions**: Wrap related operations in transactions
4. **Rate Limiting**: Apply specific limits per endpoint type
5. **Structured Logging**: Never use console.* in production
6. **Error Handling**: Always log errors, never swallow silently
7. **Security Headers**: Add CSP, HSTS, X-Frame-Options
8. **Dependency Audits**: Run `pnpm audit` weekly

---

## 📞 Escalation & Support

**Critical Issues (P0):** Immediate fix required - blocks production
**High Issues (P1):** Fix within 1 week - security/data risk  
**Medium Issues (P2):** Fix within 1 month - quality/UX impact
**Low Issues (P3):** Fix in maintenance cycles - nice-to-have

---

*Last Updated: 2026-11-19*
*Next Review: Weekly during fix implementation*
