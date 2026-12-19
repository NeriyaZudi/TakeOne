const SILENT_AUTH_ERRORS = new Set([
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
])

/** Popup closed or superseded — nothing to tell the user. */
export function isSilentAuthError(error) {
  return SILENT_AUTH_ERRORS.has(error?.code)
}

/** Map Firebase Auth / app error codes to readable UI messages. */
export function getAuthErrorMessage(error) {
  switch (error?.code) {
    case 'auth/email-already-in-use':
      return 'An account with this email already exists.'
    case 'auth/invalid-email':
    case 'auth/missing-email':
      return 'Please enter a valid email address.'
    case 'auth/user-disabled':
      return 'This account has been disabled.'
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Invalid email or password.'
    case 'auth/weak-password':
      return 'Password should be at least 6 characters.'
    case 'auth/too-many-requests':
      return 'Too many attempts. Please try again later.'
    case 'auth/network-request-failed':
      return 'Network error. Check your connection and try again.'
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled yet.'
    case 'auth/popup-blocked':
      return 'The sign-in window was blocked. Allow popups and try again.'
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Google sign-in was cancelled.'
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email. Sign in with email and password instead.'
    case 'auth/unauthorized-domain':
      return 'Google sign-in is not allowed from this site yet.'
    case 'app/missing-name':
      return 'Please enter your full name.'
    case 'app/invalid-role':
      return 'Please choose a role.'
    case 'app/missing-email':
      return 'This Google account has no email address.'
    case 'app/profile-missing':
      return 'We couldn’t find a profile for this account. Please register again.'
    case 'app/profile-create-failed':
      return 'We couldn’t finish setting up your account. Please try again.'
    case 'permission-denied':
      return 'You don’t have permission to do that.'
    case 'unavailable':
      return 'We couldn’t reach the server. Check your connection and try again.'
    default:
      return 'Something went wrong. Please try again.'
  }
}
