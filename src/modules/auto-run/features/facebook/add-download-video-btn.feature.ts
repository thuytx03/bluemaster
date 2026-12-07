import { onElementsAdded, closest } from 'src/modules/auto-run/utils/dom.util'

const VIDEO_ID_RES = [/\/videos\/(?:[^/?#]+\/)?(\d+)/, /\/reel\/(\d+)/, /[?&]v=(\d+)/]

const videoIdFromUrl = (href: string | null | undefined): string | null => {
    if (!href) return null
    for (const re of VIDEO_ID_RES) {
        const m = href.match(re)
        if (m) return m[1]
    }
    return null
}

/**
 * Video id from the DOM / URL. This runs in the isolated world, where React's
 * `__reactProps` are not visible, so: a `data-video-id` ancestor, then a video
 * link inside the same post, then the page URL (watch / reel / video pages).
 */
function getVideoId(videoEl: HTMLVideoElement): string | null {
    const tagged = videoEl.closest('[data-video-id]')?.getAttribute('data-video-id')
    if (tagged && /^\d+$/.test(tagged)) return tagged
    const scope = videoEl.closest('[role="article"]') ?? videoEl.closest('[role="main"]')
    if (scope) {
        for (const a of Array.from(scope.querySelectorAll<HTMLAnchorElement>('a[href*="/videos/"], a[href*="/reel/"], a[href*="watch/?v="]'))) {
            const id = videoIdFromUrl(a.href)
            if (id) return id
        }
    }
    return videoIdFromUrl(location.href)
}

export function activate() {
    return onElementsAdded('video', nodes => {
        const className = 'bluemaster-fb-video-download-btn'
        for (const video of Array.from(nodes) as HTMLVideoElement[]) {
            const container =
                closest(video, '[data-video-id]') ||
                closest(video, '[data-visualcompletion="ignore"]') ||
                video.parentElement
            if (!container || container.querySelector(`.${className}`)) continue

            const btn = document.createElement('button')
            btn.className = className
            btn.textContent = '⬇️'
            btn.title = 'Bluemaster: Download video'
            btn.style.cssText = `position:absolute;top:60px;right:10px;width:40px;height:40px;background:#333;color:#fff;border-radius:5px;border:none;opacity:0.3;cursor:pointer;z-index:2147483647`
            btn.addEventListener('mouseenter', () => { btn.style.opacity = '1' })
            btn.addEventListener('mouseleave', () => { btn.style.opacity = '0.5' })
            btn.onclick = e => {
                const id = getVideoId(video)
                if (id) window.open(`https://www.facebook.com/videos/${id}`, '_blank')
                e.stopPropagation()
            }
            container.appendChild(btn)
        }
    })
}
