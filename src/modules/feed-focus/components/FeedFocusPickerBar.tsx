import { Check, X } from "lucide-react"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { useFeedFocusPicker } from "src/modules/feed-focus/hooks/useFeedFocusPicker"
import type { FeedFocusListKey } from "src/modules/feed-focus/types/feed-focus.types"
import { Button } from "src/modules/shared/ui"

/**
 * Bottom bar while picking entries on a Facebook list page. Saving closes the
 * tab the sidebar opened. *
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
export default function FeedFocusPickerBar({
  list,
  onDone
}: {
  list: FeedFocusListKey
  onDone: () => void
}) {
  const { t } = useTranslation()
  const { count, ready, clearAll, save, cancel } = useFeedFocusPicker(list)
  const [saving, setSaving] = useState(false)

  const finish = () => {
    onDone()
    window.close() // only works for the tab Feed Focus opened; otherwise the bar just disappears
  }

  return (
    <div className="bm-pointer-events-auto bm-fixed bm-inset-x-0 bm-bottom-0 bm-border-t-2 bm-border-brand bm-bg-surface bm-shadow-pop">
      <div className="bm-mx-auto bm-flex bm-max-w-4xl bm-flex-wrap bm-items-center bm-justify-between bm-gap-3 bm-px-5 bm-py-3">
        <div className="bm-flex bm-items-center bm-gap-3">
          <span className="bm-inline-flex bm-h-10 bm-w-10 bm-items-center bm-justify-center bm-rounded-full bm-bg-brand bm-text-[16px] bm-font-bold bm-text-brand-fg">
            {count}
          </span>
          <div>
            <div className="bm-text-[13.5px] bm-font-semibold bm-text-fg">
              {t("feed_focus_pick_title", {
                list: t(`feed_focus_tab_${list}`),
                count
              })}
            </div>
            <div className="bm-text-[12px] bm-text-fg-muted">
              {t("feed_focus_pick_hint")}
            </div>
          </div>
        </div>
        <div className="bm-flex bm-items-center bm-gap-2">
          {count > 0 && (
            <Button size="md" variant="outline" onClick={clearAll}>
              {t("feed_focus_pick_clear")}
            </Button>
          )}
          <Button
            size="md"
            variant="outline"
            icon={<X size={14} />}
            onClick={() => {
              cancel()
              finish()
            }}>
            {t("shared_cancel")}
          </Button>
          <Button
            size="md"
            variant="primary"
            icon={<Check size={14} />}
            disabled={!ready}
            loading={saving}
            onClick={async () => {
              setSaving(true)
              await save()
              setSaving(false)
              finish()
            }}>
            {t("feed_focus_pick_save", { count })}
          </Button>
        </div>
      </div>
    </div>
  )
}
