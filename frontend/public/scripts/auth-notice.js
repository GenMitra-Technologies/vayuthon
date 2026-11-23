// Supabase Auth Hash & Verification Notice Handler
(function () {
  try {
    const rawHash = window.location.hash.startsWith('#') ? window.location.hash.substring(1) : window.location.hash;
    const hashParams = new URLSearchParams(rawHash);
    const searchParams = new URLSearchParams(window.location.search);

    const accessToken = hashParams.get('access_token');
    const refreshToken = hashParams.get('refresh_token');
    const errorCode = hashParams.get('error') || hashParams.get('error_code') || searchParams.get('error') || searchParams.get('error_code');
    const errorDesc = hashParams.get('error_description') || searchParams.get('error_description');
    const authType = hashParams.get('type') || searchParams.get('type') || '';

    if (errorCode || accessToken) {
      const modal = document.createElement('div');
      modal.id = 'authNoticeBackdrop';
      modal.className = 'auth-notice-backdrop';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-labelledby', 'authNoticeTitle');
      modal.style.display = 'none';
      document.body.appendChild(modal);
      modal.innerHTML = `
        <div class="auth-notice-card" id="authNoticeCard">
          <div class="auth-notice-icon-box" id="authNoticeIcon">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
          </div>
          <div style="flex: 1;">
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 4px;">
              <h3 id="authNoticeTitle" style="font-family: var(--font-display); font-size: 17px; font-weight: 800; margin: 0; color: #0B0F19;"></h3>
              <span id="authNoticePill" style="font-size: 10px; font-family: var(--font-mono); font-weight: 700; padding: 2px 8px; border-radius: 4px;"></span>
            </div>
            <p id="authNoticeBody" style="font-size: 13px; color: #475569; margin: 0 0 12px; line-height: 1.5;"></p>

            <div id="authRecoveryForm" style="display: none; margin: 12px 0 16px;">
              <div style="margin-bottom: 10px;">
                <label style="display: block; font-size: 11px; font-weight: 700; color: #0B0F19; font-family: 'JetBrains Mono', monospace; margin-bottom: 4px;">NEW PASSWORD</label>
                <input type="password" id="authRecoveryNewPass" placeholder="Min 8 characters" style="width: 100%; padding: 8px 12px; border: 1px solid #CBD5E1; border-radius: 6px; font-size: 13px; font-family: 'Inter', sans-serif; box-sizing: border-box;" />
              </div>
              <div style="margin-bottom: 10px;">
                <label style="display: block; font-size: 11px; font-weight: 700; color: #0B0F19; font-family: 'JetBrains Mono', monospace; margin-bottom: 4px;">CONFIRM NEW PASSWORD</label>
                <input type="password" id="authRecoveryConfirmPass" placeholder="Repeat new password" style="width: 100%; padding: 8px 12px; border: 1px solid #CBD5E1; border-radius: 6px; font-size: 13px; font-family: 'Inter', sans-serif; box-sizing: border-box;" />
              </div>
              <div id="authRecoveryMsg" style="display: none; font-size: 12px; margin-bottom: 10px; padding: 6px 10px; border-radius: 4px;"></div>
              <button type="button" id="authRecoverySubmitBtn" class="btn-builder-orange" style="width: 100%; justify-content: center; padding: 9px 16px; font-size: 13px; font-weight: 700; cursor: pointer; border: none; border-radius: 6px;">
                Update Password & Continue →
              </button>
            </div>

            <div id="authNoticeActions" style="display: flex; align-items: center; gap: 12px;">
              <a href="/dashboard" id="authNoticeBtn" class="btn-builder-orange" style="padding: 8px 18px; font-size: 12px; text-decoration: none; border-radius: 6px; font-weight: 700;">
                Go to Dashboard Now →
              </a>
              <span id="authNoticeCountdown" style="font-size: 12px; color: #64748B; font-family: var(--font-mono);">Redirecting in 3s...</span>
            </div>
          </div>
          <button id="authNoticeClose" type="button" aria-label="Close notification" style="background: transparent; border: none; cursor: pointer; color: #94A3B8; padding: 4px; line-height: 1;">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          </button>
        </div>
      `;

      const titleEl = document.getElementById('authNoticeTitle');
      const bodyEl = document.getElementById('authNoticeBody');
      const pillEl = document.getElementById('authNoticePill');
      const iconEl = document.getElementById('authNoticeIcon');
      const btnEl = document.getElementById('authNoticeBtn');
      const countdownEl = document.getElementById('authNoticeCountdown');
      const closeEl = document.getElementById('authNoticeClose');

      closeEl?.addEventListener('click', () => {
        if (modal) modal.style.display = 'none';
      });

      if (errorCode && titleEl && bodyEl && pillEl && iconEl && btnEl) {
        modal.style.display = 'flex';
        pillEl.textContent = 'LINK ERROR';
        pillEl.style.background = 'rgba(239, 68, 68, 0.15)';
        pillEl.style.color = '#DC2626';
        pillEl.style.borderColor = 'rgba(239, 68, 68, 0.3)';
        iconEl.style.background = '#FEE2E2';
        iconEl.style.color = '#DC2626';
        iconEl.style.borderColor = '#DC2626';
        iconEl.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>';
        titleEl.textContent = 'Verification Link Expired or Invalid';
        bodyEl.textContent = decodeURIComponent(errorDesc || 'The email confirmation link has expired or has already been used. Please log in or request a new verification link.');
        btnEl.textContent = 'Go to Sign In →';
        btnEl.setAttribute('href', '/login');
        if (countdownEl) countdownEl.style.display = 'none';

        window.history.replaceState(null, '', window.location.pathname);
      } else if (accessToken && modal && titleEl && bodyEl && pillEl && btnEl) {
        localStorage.setItem('vayuthon_token', accessToken);
        if (refreshToken) {
          localStorage.setItem('vayuthon_refresh_token', refreshToken);
        }

        modal.style.display = 'flex';
        if (authType === 'recovery') {
          titleEl.textContent = '🔑 Reset Your Password';
          pillEl.textContent = 'RECOVERY';
          pillEl.style.background = '#FFF1EB';
          pillEl.style.color = '#FF5500';
          pillEl.style.borderColor = '#FFD6C4';
          bodyEl.textContent = 'Your password recovery link is verified. Enter your new password below:';
        } else if (authType === 'invite') {
          titleEl.textContent = '🎉 Invitation Confirmed!';
          pillEl.textContent = 'INVITE ACTIVE';
          pillEl.style.background = '#FFF1EB';
          pillEl.style.color = '#FF5500';
          pillEl.style.borderColor = '#FFD6C4';
          bodyEl.textContent = 'Your invitation has been accepted and your builder account is active. Connecting your profile...';
        } else if (authType === 'magiclink') {
          titleEl.textContent = '⚡ Signed In via Magic Link!';
          pillEl.textContent = 'MAGIC ACCESS';
          pillEl.style.background = '#EEF2FF';
          pillEl.style.color = '#4F46E5';
          pillEl.style.borderColor = '#C7D2FE';
          bodyEl.textContent = 'Your passwordless sign-in is verified. Connecting to your dashboard...';
        } else if (authType === 'email_change') {
          titleEl.textContent = '📧 Email Change Confirmed!';
          pillEl.textContent = 'EMAIL UPDATED';
          pillEl.style.background = '#ECFDF5';
          pillEl.style.color = '#059669';
          pillEl.style.borderColor = '#A7F3D0';
          bodyEl.textContent = 'Your new email address has been verified and bound to your account. Connecting your profile...';
        } else if (authType === 'signup') {
          titleEl.textContent = '🎉 Confirmation Successful!';
          pillEl.textContent = 'ACTIVE';
          pillEl.style.background = 'rgba(16, 185, 129, 0.15)';
          pillEl.style.color = '#059669';
          pillEl.style.borderColor = 'rgba(16, 185, 129, 0.3)';
          bodyEl.textContent = 'Your email address has been confirmed and your builder account is active. Connecting your profile...';
        } else {
          titleEl.textContent = 'Signed In Successfully';
          pillEl.textContent = 'SIGNED IN';
          pillEl.style.background = '#ECFDF5';
          pillEl.style.color = '#059669';
          bodyEl.textContent = 'Your sign-in session is ready. Connecting to your dashboard...';
        }

        window.history.replaceState(null, '', window.location.pathname);

        const apiBase = (window).PUBLIC_API_URL || 'https://vayuthonapi.genmitra.com';
        fetch(`${apiBase}/api/auth/me`, {
          headers: { Authorization: `Bearer ${accessToken}` }
        })
        .then(res => res.json())
        .then(data => {
          if (data.success && data.user) {
            localStorage.setItem('vayuthon_user', JSON.stringify(data.user));
            const roleUpper = (data.user.role || 'BUILDER').toUpperCase();
            if (authType !== 'recovery') {
              bodyEl.textContent = `Welcome, ${data.user.fullName}! Your ${roleUpper} account is active. Redirecting to your dashboard...`;
            }

            document.documentElement.classList.add('user-logged-in');
          }
        })
        .catch(() => {});

        const recoveryForm = document.getElementById('authRecoveryForm');
        const recoveryActions = document.getElementById('authNoticeActions');
        const recoveryNewPass = document.getElementById('authRecoveryNewPass');
        const recoveryConfirmPass = document.getElementById('authRecoveryConfirmPass');
        const recoveryMsg = document.getElementById('authRecoveryMsg');
        const recoverySubmitBtn = document.getElementById('authRecoverySubmitBtn');

        if (authType === 'recovery' && recoveryForm && recoveryActions && recoverySubmitBtn) {
          recoveryForm.style.display = 'block';
          recoveryActions.style.display = 'none';

          recoverySubmitBtn.addEventListener('click', async () => {
            const newPassword = (recoveryNewPass?.value || '').trim();
            const confirmPassword = (recoveryConfirmPass?.value || '').trim();

            if (recoveryMsg) {
              recoveryMsg.style.display = 'none';
              recoveryMsg.style.background = '#FEE2E2';
              recoveryMsg.style.color = '#DC2626';
              recoveryMsg.style.border = '1px solid #FCA5A5';
            }

            if (newPassword.length < 8) {
              if (recoveryMsg) {
                recoveryMsg.textContent = 'Password must be at least 8 characters long.';
                recoveryMsg.style.display = 'block';
              }
              return;
            }

            if (newPassword !== confirmPassword) {
              if (recoveryMsg) {
                recoveryMsg.textContent = 'Passwords do not match.';
                recoveryMsg.style.display = 'block';
              }
              return;
            }

            recoverySubmitBtn.textContent = 'Updating Password...';
            recoverySubmitBtn.disabled = true;

            try {
              const res = await fetch(`${apiBase}/api/auth/reset-password`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${accessToken}`,
                },
                body: JSON.stringify({ password: newPassword }),
              });

              const resData = await res.json();
              if (!res.ok || !resData.success) {
                throw new Error(resData.error || 'Failed to update password');
              }

              if (recoveryMsg) {
                recoveryMsg.textContent = '✓ Password updated successfully! Redirecting...';
                recoveryMsg.style.background = '#DCFCE7';
                recoveryMsg.style.color = '#15803D';
                recoveryMsg.style.border = '1px solid #86EFAC';
                recoveryMsg.style.display = 'block';
              }

              setTimeout(() => {
                window.location.href = '/dashboard#squad';
              }, 1200);
            } catch (err) {
              if (recoveryMsg) {
                recoveryMsg.textContent = err.message || 'Error updating password';
                recoveryMsg.style.display = 'block';
              }
              recoverySubmitBtn.textContent = 'Update Password & Continue →';
              recoverySubmitBtn.disabled = false;
            }
          });
        } else {
          let secondsLeft = 3;
          const timer = setInterval(() => {
            secondsLeft -= 1;
            if (countdownEl) {
              countdownEl.textContent = `Redirecting in ${secondsLeft}s...`;
            }
            if (secondsLeft <= 0) {
              clearInterval(timer);
              const storedUser = localStorage.getItem('vayuthon_user');
              const userRole = storedUser ? JSON.parse(storedUser)?.role : 'participant';
              const roleDestinations = {
                admin: '/dashboard#admin',
                judge: '/dashboard#judgeQueue',
                mentor: '/dashboard#mentorTickets',
                volunteer: '/dashboard#volunteer',
                onboarder: '/dashboard#onboarderOverview',
                coordinator: '/dashboard#coordinator',
                captain: '/dashboard#squad',
                participant: '/dashboard#squad',
              };
              window.location.href = roleDestinations[userRole] || '/dashboard#squad';
            }
          }, 1000);
        }
      }
    }
  } catch (e) {}
})();
