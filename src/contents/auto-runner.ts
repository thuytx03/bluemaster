/**
 * Isolated world content script — reads settings from chrome.storage and:
 * 1. Dispatches bluemaster:init-features → MAIN world activates XHR/fetch-dependent features.
 * 2. Directly activates isolated-world-safe DOM features.
 */
import type { PlasmoCSConfig } from 'plasmo'

export const config: PlasmoCSConfig = {
    matches: ['https://www.facebook.com/*', 'https://www.messenger.com/*'],
    run_at: 'document_start',
}

import { EStorageKey } from 'src/constants/enum'
import { chromeUtils } from 'src/utils/chrome.util'
import { ALL_FEATURE_IDS } from 'src/modules/auto-run/registry'
import type { AutoRunFeatureId } from 'src/modules/auto-run/auto-run.types'

// Isolated-world features (DOM only, or need chrome.*)
import { activate as fbAddDownloadVideoBtn } from 'src/modules/auto-run/features/facebook/add-download-video-btn.feature'
import { activate as fbAddVideoControlBtn } from 'src/modules/auto-run/features/facebook/add-video-control-btn.feature'
import { activate as fbFeedFocus } from 'src/modules/auto-run/features/facebook/feed-focus.feature'
import { PAGE_INVITE_CAPTURED_EVENT } from 'src/modules/auto-run/features/facebook/page-invite-capture.feature'
import { saveTemplate } from 'src/modules/automation/services/page-inviter-storage.service'
import { sanitizeTemplate } from 'src/modules/automation/utils/page-invite-template.util'

const isolatedActivators: Partial<Record<AutoRunFeatureId, () => (() => void)>> = {
    fb_addDownloadVideoBtn: fbAddDownloadVideoBtn,
    fb_addVideoControlBtn: fbAddVideoControlBtn,
}

async function init() {
    // Read which features are disabled (empty array = all enabled by default)
    const disabled = (await chromeUtils.getStorage<AutoRunFeatureId[]>(EStorageKey.AUTO_RUN_FEATURES_DISABLED)) ?? []
    const enabled = ALL_FEATURE_IDS.filter(id => !disabled.includes(id))

    // 1. Notify MAIN world which features to activate
    window.dispatchEvent(new CustomEvent('bluemaster:init-features', { detail: { features: enabled } }))

    // 2. Activate isolated-world features directly
    for (const id of enabled) {
        const fn = isolatedActivators[id]
        if (!fn) continue
        try {
            fn()
            console.log(`[Bluemaster] isolated activated: ${id}`)
        } catch (e) {
            console.warn(`[Bluemaster] isolated failed to activate ${id}:`, e)
        }
    }
}

init()

// Feed Focus is switched on/off from its own tool (off by default), so it is
// not part of the auto-run toggles: it always loads and checks its own flag.
if (location.hostname === 'www.facebook.com') {
    try {
        fbFeedFocus()
    } catch (e) {
        console.warn('[Bluemaster] feed focus failed to start:', e)
    }
}

// Page Inviter: store the invite mutations the MAIN world captured
if (location.hostname === 'www.facebook.com') {
    window.addEventListener(PAGE_INVITE_CAPTURED_EVENT, (e) => {
        try {
            // any page script can fire this event: only a well-formed, successful Page-invite request is kept
            const template = sanitizeTemplate(JSON.parse(String((e as CustomEvent).detail)))
            if (template) {
                saveTemplate(template)
                console.log(`[Bluemaster] page invite request learnt: ${template.friendlyName}`)
            }
        } catch {
            /* ignore malformed events */
        }
    })
}
