/**
 * Locating the home feed, its posts, a post's header links and the stories tray.
 *
 * Facebook layout notes:
 * - feed posts are the direct children of a block that is a sibling of the
 *   screen-reader `<h3>` "Feed posts" heading inside `div[role="main"]`
 * - a post header is `div[data-ad-rendering-role="profile_name"]`; its action
 *   row holds `div[data-ad-rendering-role="like_button"]`
 * - the stories tray is a `div[role="region"]` containing `div[role="row"]`,
 *   one `div[data-type="hscroll-child"]` per story card *
 * Portions of this file are adapted from work licensed under the MIT License:
 *
 * Copyright (c) 2026 Percy Pham
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

let cachedFeedParent: Element | undefined

/** Parent element whose direct children are the feed posts, or undefined while it is not rendered. */
export function findFeedParent(): Element | undefined {
  if (cachedFeedParent && document.body.contains(cachedFeedParent))
    return cachedFeedParent
  cachedFeedParent = findByFeedHeading() ?? findByLikeButtons()
  return cachedFeedParent
}

function findByFeedHeading(): Element | undefined {
  const main = document.querySelector('div[role="main"]')
  if (!main) return undefined
  const heading = Array.from(main.querySelectorAll("h3")).find((h3) =>
    h3.textContent?.toLowerCase().includes("feed")
  )
  const wrapper = heading?.parentElement
  if (!wrapper) return undefined
  return Array.from(wrapper.children).find(
    (div) =>
      div.children.length >= 2 &&
      Array.from(div.children).every((c) => c.tagName === "DIV")
  )
}

/** Fallback: the nearest common ancestor of the first two posts' like buttons. */
function findByLikeButtons(): Element | undefined {
  const likes = document.body.querySelectorAll(
    'div[data-ad-rendering-role="like_button"]'
  )
  if (likes.length < 2) return undefined
  const ancestors = new Set<Element>()
  for (let el: Element | null = likes[0]; el; el = el.parentElement)
    ancestors.add(el)
  for (let el: Element | null = likes[1]; el; el = el.parentElement)
    if (ancestors.has(el)) return el
  return undefined
}

export function findFeedPosts(): Element[] {
  const parent = findFeedParent()
  return parent ? Array.from(parent.children) : []
}

/**
 * Links in a post's header: the branch holding the profile name, below the
 * element it shares with the like button. Undefined while the post has not
 * rendered its header / actions yet.
 */
export function findHeaderLinks(
  post: Element
): HTMLAnchorElement[] | undefined {
  const profileName = post.querySelector(
    'div[data-ad-rendering-role="profile_name"]'
  )
  const like = post.querySelector('div[data-ad-rendering-role="like_button"]')
  if (!profileName || !like) return undefined

  // child-on-path for every ancestor of the profile name, up to the post
  const childOnPath = new Map<Element, Element>()
  for (
    let el: Element = profileName;
    el.parentElement && el !== post;
    el = el.parentElement
  ) {
    childOnPath.set(el.parentElement, el)
  }
  for (
    let el: Element | null = like;
    el && el !== post;
    el = el.parentElement
  ) {
    const parent = el.parentElement
    if (parent && childOnPath.has(parent)) {
      return Array.from(
        childOnPath.get(parent)!.querySelectorAll<HTMLAnchorElement>("a[href]")
      )
    }
  }
  return undefined
}

/** "On this day" memories are your own content and always kept. */
export const isMemoryPost = (post: Element) =>
  !!post.querySelector('a[href^="/onthisday"]')

/** Story cards of the tray at the top of the home feed. */
export function findStoryCards(): Element[] {
  const main = document.querySelector('div[role="main"]')
  if (!main) return []
  const tray = Array.from(main.querySelectorAll('div[role="region"]')).find(
    (r) => r.querySelector('div[role="row"]')
  )
  return tray
    ? Array.from(tray.querySelectorAll('div[data-type="hscroll-child"]'))
    : []
}

export const isCreateStoryCard = (card: Element) =>
  !!card.querySelector('a[href*="/stories/create"]')

/** Names printed on a story card (its owner is one of them). */
export const storyCardNames = (card: Element) =>
  Array.from(card.querySelectorAll("span"))
    .map((s) => s.textContent?.trim() ?? "")
    .filter(Boolean)
