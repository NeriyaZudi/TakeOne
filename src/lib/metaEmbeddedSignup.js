const SDK_URL = 'https://connect.facebook.net/en_US/sdk.js'
const FINISH_EVENTS = ['FINISH', 'FINISH_ONLY_WABA', 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING']

let sdkPromise

function loadSdk({ appId, graphVersion }) {
  sdkPromise ??= new Promise((resolve, reject) => {
    window.fbAsyncInit = () => {
      window.FB.init({ appId, autoLogAppEvents: true, xfbml: false, version: graphVersion })
      resolve(window.FB)
    }
    const script = document.createElement('script')
    script.src = SDK_URL
    script.async = true
    script.defer = true
    script.crossOrigin = 'anonymous'
    script.onerror = () => {
      sdkPromise = undefined
      reject(new Error('Could not load Facebook. Check your connection or ad blocker.'))
    }
    document.body.appendChild(script)
  })
  return sdkPromise
}

export class EmbeddedSignupCancelled extends Error {}

/**
 * Opens Meta's WhatsApp Embedded Signup popup. Resolves once both the
 * authorization code (from FB.login) and the selected WABA / number (from the
 * popup's postMessage) have arrived; they come in either order.
 */
export async function launchEmbeddedSignup({ appId, configId, graphVersion, coexistence }) {
  const FB = await loadSdk({ appId, graphVersion })

  return new Promise((resolve, reject) => {
    let code
    let session

    function finish() {
      if (!code || !session) return
      window.removeEventListener('message', onMessage)
      resolve({ code, ...session, coexistence })
    }

    function fail(error) {
      window.removeEventListener('message', onMessage)
      reject(error)
    }

    function onMessage(event) {
      let origin
      try {
        origin = new URL(event.origin).hostname
      } catch {
        return
      }
      if (origin !== 'facebook.com' && !origin.endsWith('.facebook.com')) return
      let payload
      try {
        payload = typeof event.data === 'string' ? JSON.parse(event.data) : event.data
      } catch {
        return
      }
      if (payload?.type !== 'WA_EMBEDDED_SIGNUP') return
      if (FINISH_EVENTS.includes(payload.event)) {
        session = { wabaId: payload.data?.waba_id, phoneNumberId: payload.data?.phone_number_id }
        if (!session.phoneNumberId) {
          fail(new Error('Meta did not return a phone number. Add a number and try again.'))
          return
        }
        finish()
      } else if (payload.event === 'CANCEL') {
        fail(new EmbeddedSignupCancelled('Connection was cancelled.'))
      } else if (payload.event === 'ERROR') {
        fail(new Error(payload.data?.error_message || 'Meta reported an error during signup.'))
      }
    }

    window.addEventListener('message', onMessage)
    FB.login(
      (response) => {
        if (!response?.authResponse?.code) {
          fail(new EmbeddedSignupCancelled('Connection was cancelled.'))
          return
        }
        code = response.authResponse.code
        finish()
      },
      {
        config_id: configId,
        response_type: 'code',
        override_default_response_type: true,
        extras: {
          setup: {},
          sessionInfoVersion: '3',
          ...(coexistence ? { featureType: 'whatsapp_business_app_onboarding' } : {}),
        },
      },
    )
  })
}
